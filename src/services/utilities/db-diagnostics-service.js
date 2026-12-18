import { PARAMETERS } from '@/config';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { useRootStore } from '@/stores/root-store';
import { useDBStore } from '@/stores/db-store';
import { rollbarService } from '@/services/utilities/rollbar-service';

//iOS-only diagnostics for the database-open/handle failure family seen on
//Rollbar ("unable to open database file", "database not open", "Could not open
//database"): every report states which boot stage failed, which database and
//location were requested and which files existed, so an occurrence is
//triageable from Rollbar alone. Diagnostics only — nothing here changes db
//open, migration, fallback or retry behaviour.
//
//Payloads are anonymous technical data: error stages, file presence/size and
//capped SQL statement text. No bound values, no file contents, no user data —
//so reports are not gated on the collect-errors preference, which lives in the
//very database that failed to open. Everything is gated on the iOS platform:
//Android and PWA payloads and behaviour are untouched.

const STATEMENT_MAX_LENGTH = 200;
const LOCAL_DATABASE_FOLDER = 'LocalDatabase';

//at most one diagnostic per boot stage per launch, so a boot loop cannot flood
//(itemsPerMinute is already 1)
const reportedStages = new Set();

//false once the app mounts: a report fired before that is a boot-window
//(cold start) failure — open, legacy migration, integrity check or first SQL
let appMounted = false;

function _isIos() {
    const rootStore = useRootStore();
    return Boolean(rootStore.device && rootStore.device.platform === PARAMETERS.IOS);
}

function _isReportingBuild() {
    //mirror rollbarService.init(): release native builds only; debug builds
    //and web never report
    return !Capacitor.DEBUG && Capacitor.isNativePlatform();
}

//the db-open/handle family this diagnostics layer exists for; other SQL
//failures (syntax, constraints) get the statement enrichment only and are
//reported by their own callers as before
function _isOpenOrHandleError(error) {
    let message = '';
    if (error && typeof error.message === 'string') {
        message = error.message.toLowerCase();
    } else if (typeof error === 'string') {
        message = error.toLowerCase();
    }
    return message.indexOf('unable to open database file') > -1 ||
        message.indexOf('database not open') > -1 ||
        message.indexOf('could not open database') > -1 ||
        message.indexOf('invalid database handle') > -1;
}

function _baseFields(stage) {
    const rootStore = useRootStore();
    const fields = { stage };
    if (rootStore.device) {
        fields.ios_version = rootStore.device.osVersion;
        fields.model = rootStore.device.model;
    }
    if (rootStore.app) {
        fields.app_version = rootStore.app.version;
        fields.app_build = rootStore.app.build;
    }
    fields.cold_start = !appMounted;
    fields.db_name = PARAMETERS.DB_NAME;
    return fields;
}

//presence and size of the legacy (Documents) and private
//(Library/LocalDatabase) copies plus the wal/shm sidecars at BOTH locations:
//the live database can be at either (the Documents fallback), and a stale
//sidecar next to a copied .db — at either location — is a candidate root
//cause this must confirm or rule out in the field. Best-effort: absence of
//the sidecars (and of the legacy copy) is the expected state
async function _fileFields() {
    const dbName = PARAMETERS.DB_NAME;
    const entries = [
        ['legacy_present', 'legacy_size', { path: dbName, directory: Directory.Documents }],
        ['legacy_wal_present', 'legacy_wal_size', {
            path: dbName + '-wal',
            directory: Directory.Documents
        }],
        ['legacy_shm_present', 'legacy_shm_size', {
            path: dbName + '-shm',
            directory: Directory.Documents
        }],
        ['private_copy_present', 'private_size', {
            path: LOCAL_DATABASE_FOLDER + '/' + dbName,
            directory: Directory.Library
        }],
        ['wal_present', 'wal_size', {
            path: LOCAL_DATABASE_FOLDER + '/' + dbName + '-wal',
            directory: Directory.Library
        }],
        ['shm_present', 'shm_size', {
            path: LOCAL_DATABASE_FOLDER + '/' + dbName + '-shm',
            directory: Directory.Library
        }]
    ];
    const fields = {};
    for (const entry of entries) {
        try {
            const stat = await Filesystem.stat(entry[2]);
            fields[entry[0]] = true;
            fields[entry[1]] = stat.size;
        } catch (error) {
            fields[entry[0]] = false;
        }
    }
    return fields;
}

//sqliteCode/sqliteExtendedCode exist only when the native plugin is compiled
//with INCLUDE_SQLITE_ERROR_INFO; absent today, included when obtainable
function _sqliteCodeFields(error) {
    const fields = {};
    if (error && typeof error === 'object') {
        if (error.sqliteCode !== undefined) {
            fields.sqlite_code = error.sqliteCode;
        }
        if (error.sqliteExtendedCode !== undefined) {
            fields.sqlite_extended_code = error.sqliteExtendedCode;
        }
    }
    return fields;
}

function _emit(context, error, fields) {
    if (!_isIos() || !_isReportingBuild()) {
        return;
    }
    if (reportedStages.has(fields.stage)) {
        return;
    }
    reportedStages.add(fields.stage);
    //these payloads are anonymous technical data: report even though the
    //collect-errors preference cannot be read yet (it lives in the database
    //that just failed). reportDiagnostic restores the reporting policy state
    //afterwards, so an opted-out user's ordinary reporting is untouched
    rollbarService.reportDiagnostic(context, error, fields);
}

export const dbDiagnosticsService = {

    //called once the app has mounted: later reports are not boot failures
    markAppMounted() {
        appMounted = true;
    },

    //attaches the failing statement text (never bound values, capped) to a db
    //error so whatever reporter catches it carries the failing operation. iOS
    //only; the first statement wins — later failures inside the same
    //transaction are fallout of the first one
    attachStatement(error, statement) {
        if (!_isIos() || !error || typeof error !== 'object') {
            return;
        }
        if (error.ec5Statement !== undefined) {
            return;
        }
        try {
            error.ec5Statement = String(statement).substring(0, STATEMENT_MAX_LENGTH);
        } catch (ignored) {
            //reporting must never break the error path
        }
    },

    //ios_open: sqlitePlugin.openDatabase failed, or the plugin is missing
    //entirely (window.sqlitePlugin undefined). dbLocationRequested comes from
    //the caller ('default' or the 'Documents' fallback); migrationSucceeded
    //tells whether the legacy migration ran clean before the open
    async reportOpenFailure(error, dbLocationRequested, migrationSucceeded) {
        const fields = _baseFields('ios_open');
        if (dbLocationRequested) {
            fields.db_location_requested = dbLocationRequested;
        }
        if (migrationSucceeded !== undefined) {
            fields.migration_result = migrationSucceeded ? 'ok' : 'failed';
        }
        Object.assign(fields, _sqliteCodeFields(error));
        Object.assign(fields, await _fileFields());
        _emit('boot: openDB failed', error, fields);
    },

    //legacy_migration: the Documents → Library/LocalDatabase move failed
    //(copy, verification or the post-copy delete). The file fields show which
    //copies/sidecars exist at the moment of failure
    async reportMigrationFailure(error, failurePoint) {
        const fields = _baseFields('legacy_migration');
        fields.migration_result = failurePoint;
        Object.assign(fields, await _fileFields());
        Object.assign(fields, _sqliteCodeFields(error));
        _emit('boot: legacy migration failed', error, fields);
    },

    //integrity_check: the post-copy PRAGMA integrity_check failed. error may
    //be the plugin error (sql/transaction failure) or a plain status object
    //(integrity_check returned a non-'ok' verdict)
    reportIntegrityFailure(error) {
        const fields = _baseFields('integrity_check');
        fields.integrity_result = 'failed';
        Object.assign(fields, _sqliteCodeFields(error));
        _emit('boot: integrity check failed', error, fields);
    },

    //boot_migrate: a schema-migration statement failed on a handle that
    //opened successfully — the "open OK, first SQL CANTOPEN" signature
    reportBootMigrateFailure(error) {
        const dbStore = useDBStore();
        const fields = _baseFields('boot_migrate');
        if (dbStore.dbLocationRequested) {
            fields.db_location_requested = dbStore.dbLocationRequested;
        }
        Object.assign(fields, _sqliteCodeFields(error));
        _emit('boot: migrateDB failed', error, fields);
    },

    //sql_operation: first open/handle-class failure on any later statement.
    //The attached statement text is what tells project vs entries vs branch
    //apart in the digest. Non-open/handle SQL errors are not reported here
    reportSqlFailure(error, statement) {
        if (!_isOpenOrHandleError(error)) {
            return;
        }
        const dbStore = useDBStore();
        const fields = _baseFields('sql_operation');
        if (statement !== undefined) {
            fields.statement = String(statement).substring(0, STATEMENT_MAX_LENGTH);
        }
        if (dbStore.dbLocationRequested) {
            fields.db_location_requested = dbStore.dbLocationRequested;
        }
        Object.assign(fields, _sqliteCodeFields(error));
        _emit('ios db: sql failed', error, fields);
    }
};
