import { vi, describe, it, expect, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';

const rollbarInstance = vi.hoisted(() => ({
    critical: vi.fn(),
    configure: vi.fn()
}));

vi.mock('rollbar', () => ({
    default: vi.fn(function () {
        return rollbarInstance;
    })
}));

vi.mock('@capacitor/core', () => ({
    Capacitor: {
        DEBUG: false,
        isNativePlatform: vi.fn(() => true)
    }
}));

vi.mock('@capacitor/filesystem', () => ({
    Filesystem: {
        stat: vi.fn()
    },
    Directory: {
        Documents: 'DOCUMENTS',
        Library: 'LIBRARY'
    }
}));

vi.mock('@/config', () => ({
    PARAMETERS: {
        DB_NAME: 'epicollect5.db',
        IOS: 'ios',
        ANDROID: 'android'
    }
}));

describe('dbDiagnosticsService', () => {
    beforeEach(async () => {
        vi.clearAllMocks();
        vi.resetModules();
        setActivePinia(createPinia());
        const { Capacitor } = await import('@capacitor/core');
        Capacitor.DEBUG = false;
        Capacitor.isNativePlatform.mockReturnValue(true);
        const { useRootStore } = await import('@/stores/root-store');
        const rootStore = useRootStore();
        rootStore.device = {
            platform: 'ios',
            operatingSystem: 'ios',
            osVersion: '18.0',
            model: 'iphone14,5',
            webViewVersion: '18.0'
        };
        rootStore.app = { name: 'Epicollect5', version: '98.6.2', build: '123' };
    });

    async function loadService() {
        const module = await import('@/services/utilities/db-diagnostics-service');
        return module.dbDiagnosticsService;
    }

    function reportedCustom() {
        return rollbarInstance.critical.mock.calls[0][1];
    }

    it('reports an open failure with the stage, device, app and db fields', async () => {
        const service = await loadService();
        const error = { code: 0, message: 'unable to open database file' };

        await service.reportOpenFailure(error, 'default', true);

        expect(rollbarInstance.critical).toHaveBeenCalledTimes(1);
        const custom = reportedCustom();
        expect(custom).toMatchObject({
            context: 'boot: openDB failed',
            stage: 'ios_open',
            db_name: 'epicollect5.db',
            db_location_requested: 'default',
            migration_result: 'ok',
            ios_version: '18.0',
            model: 'iphone14,5',
            app_version: '98.6.2',
            app_build: '123',
            cold_start: true
        });
        //the report must go out even though the collect-errors preference
        //lives in the database that just failed...
        expect(rollbarInstance.configure).toHaveBeenCalledWith({ enabled: true });
        //...but reporting is restored to the policy state (off by default
        //before the preference is read) afterwards, so ordinary reporting is
        //not re-enabled on an opted-out device
        expect(rollbarInstance.configure.mock.lastCall[0]).toEqual({ enabled: false });
    });

    it('restores an enabled reporting policy after the diagnostic', async () => {
        const { rollbarService } = await import('@/services/utilities/rollbar-service');
        rollbarService.applyReportingPolicy(true);
        rollbarInstance.configure.mockClear();

        const service = await loadService();
        await service.reportSqlFailure({ message: 'database not open' }, 'SELECT * FROM entries');

        expect(rollbarInstance.configure).toHaveBeenCalledWith({ enabled: true });
        //an opted-in user's ordinary reporting keeps working
        expect(rollbarInstance.configure.mock.lastCall[0]).toEqual({ enabled: true });
        expect(rollbarInstance.critical).toHaveBeenCalledTimes(1);
    });

    it('includes the file fields from the filesystem stats', async () => {
        const { Filesystem } = await import('@capacitor/filesystem');
        Filesystem.stat.mockImplementation(({ path }) => {
            if (path === 'epicollect5.db') {
                return Promise.resolve({ size: 4096 });
            }
            if (path === 'epicollect5.db-wal') {
                return Promise.resolve({ size: 64 });
            }
            if (path === 'LocalDatabase/epicollect5.db-wal') {
                return Promise.resolve({ size: 32 });
            }
            return Promise.reject(new Error('Not found'));
        });

        const service = await loadService();
        await service.reportMigrationFailure(new Error('copy failed'), 'exception');

        const custom = reportedCustom();
        expect(custom).toMatchObject({
            stage: 'legacy_migration',
            migration_result: 'exception',
            legacy_present: true,
            legacy_size: 4096,
            legacy_wal_present: true,
            legacy_wal_size: 64,
            legacy_shm_present: false,
            private_copy_present: false,
            wal_present: true,
            wal_size: 32,
            shm_present: false
        });
    });

    it('reports an integrity check failure with the verdict', async () => {
        const service = await loadService();

        service.reportIntegrityFailure({ integrity_check: 'corrupt' });

        expect(reportedCustom()).toMatchObject({
            context: 'boot: integrity check failed',
            stage: 'integrity_check',
            integrity_result: 'failed'
        });
    });

    it('reports a boot migration failure with the requested db location', async () => {
        const { useDBStore } = await import('@/stores/db-store');
        useDBStore().dbLocationRequested = 'Documents';

        const service = await loadService();
        const error = { code: 0, message: 'unable to open database file' };
        service.reportBootMigrateFailure(error);

        expect(reportedCustom()).toMatchObject({
            context: 'boot: migrateDB failed',
            stage: 'boot_migrate',
            db_location_requested: 'Documents'
        });
    });

    it('reports the first open/handle-class sql failure with the statement', async () => {
        const service = await loadService();
        const error = { code: 0, message: 'unable to open database file' };
        const statement = 'SELECT * FROM ' + 'x'.repeat(300);

        service.reportSqlFailure(error, statement);

        const custom = reportedCustom();
        expect(custom).toMatchObject({
            context: 'ios db: sql failed',
            stage: 'sql_operation'
        });
        expect(custom.statement.length).toBe(200);
        expect(custom.statement.startsWith('SELECT * FROM xxx')).toBe(true);
    });

    it('does not report non-open sql failures (constraints, syntax)', async () => {
        const service = await loadService();

        service.reportSqlFailure(
            { code: 6, message: 'UNIQUE constraint failed: projects.project_ref' },
            'INSERT INTO projects'
        );
        service.reportSqlFailure({ code: 0, message: 'near "FROM": syntax error' }, 'SELECT FROM');

        expect(rollbarInstance.critical).not.toHaveBeenCalled();
    });

    it('emits at most one diagnostic per stage per launch', async () => {
        const service = await loadService();
        const error = { code: 0, message: 'unable to open database file' };

        await service.reportOpenFailure(error, 'default', true);
        await service.reportOpenFailure(error, 'default', true);

        expect(rollbarInstance.critical).toHaveBeenCalledTimes(1);
    });

    it('does not report on non-iOS platforms', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        useRootStore().device.platform = 'android';

        const service = await loadService();
        await service.reportOpenFailure({ code: 0, message: 'unable to open database file' }, 'default', true);
        service.reportSqlFailure({ code: 0, message: 'database not open' }, 'SELECT 1');

        expect(rollbarInstance.critical).not.toHaveBeenCalled();
        expect(rollbarInstance.configure).not.toHaveBeenCalled();
    });

    it('does not report on debug builds or web', async () => {
        const { Capacitor } = await import('@capacitor/core');
        Capacitor.DEBUG = true;

        const service = await loadService();
        await service.reportOpenFailure({ code: 0, message: 'unable to open database file' }, 'default', true);

        expect(rollbarInstance.critical).not.toHaveBeenCalled();

        Capacitor.DEBUG = false;
        Capacitor.isNativePlatform.mockReturnValue(false);
        await service.reportOpenFailure({ code: 0, message: 'unable to open database file' }, 'default', true);

        expect(rollbarInstance.critical).not.toHaveBeenCalled();
    });

    it('passes through the sqlite codes when the native plugin provides them', async () => {
        const service = await loadService();
        const error = {
            code: 0,
            message: 'unable to open database file',
            sqliteCode: 14,
            sqliteExtendedCode: 14
        };

        await service.reportOpenFailure(error, 'default', true);

        expect(reportedCustom()).toMatchObject({
            sqlite_code: 14,
            sqlite_extended_code: 14
        });
    });

    it('attachStatement caps the statement text, never overwrites and skips non-objects', async () => {
        const service = await loadService();
        const error = { code: 0, message: 'unable to open database file' };

        service.attachStatement(error, 'INSERT INTO temp_branch_entries ' + 'x'.repeat(300));
        expect(error.ec5Statement.length).toBe(200);
        expect(error.ec5Statement.startsWith('INSERT INTO temp_branch_entries')).toBe(true);

        //first statement wins: later failures in the same transaction are fallout
        service.attachStatement(error, 'SELECT 1');
        expect(error.ec5Statement.startsWith('INSERT INTO temp_branch_entries')).toBe(true);

        const notAnObject = 'a string error';
        expect(() => service.attachStatement(notAnObject, 'SELECT 1')).not.toThrow();
        expect(notAnObject).toBe('a string error');
    });

    it('flags reports fired after the mount as not cold start', async () => {
        const service = await loadService();

        service.markAppMounted();
        service.reportIntegrityFailure({ integrity_check: 'corrupt' });

        expect(reportedCustom().cold_start).toBe(false);
    });
});
