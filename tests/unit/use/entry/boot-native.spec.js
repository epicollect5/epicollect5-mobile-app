import { vi, describe, it, expect, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';

vi.mock('@/config', () => ({
    PARAMETERS: {
        DEBUG: false,
        IOS: 'ios',
        ANDROID: 'android',
        DEFAULT_SERVER_URL: 'https://default',
        PRODUCTION_SERVER_URL: 'https://production',
        DEFAULT_THEME: 'light',
        DEFAULT_TEXT_SIZE: '1',
        DEFAULT_ORDERING_COLUMN: 'created_at',
        DEFAULT_ORDERING: 'desc'
    }
}));

vi.mock('@capacitor/core', () => ({
    Capacitor: {
        DEBUG: false,
        isNativePlatform: vi.fn(() => false)
    }
}));

const initServiceMock = vi.hoisted(() => ({
    getAppInfo: vi.fn(),
    getLanguage: vi.fn(),
    openDB: vi.fn(),
    getDBVersion: vi.fn(),
    migrateDB: vi.fn(),
    getServerUrl: vi.fn(),
    tidyTempTables: vi.fn(),
    getEntriesOrder: vi.fn(),
    insertDemoProject: vi.fn(),
    getSelectedTextSize: vi.fn(),
    getCollectErrorsPreference: vi.fn(),
    getInAppCameraPreference: vi.fn(),
    getInAppCameraVideoPreference: vi.fn(),
    getKeepScreenOnDuringTransferPreference: vi.fn(),
    getThemePreference: vi.fn(),
    retrieveJwtToken: vi.fn()
}));

vi.mock('@/services/init-service', () => ({ initService: initServiceMock }));

vi.mock('@/services/utilities/utils-service', () => ({
    utilsService: { validateLanguageFiles: vi.fn() }
}));

vi.mock('@/services/utilities/bookmarks-service', () => ({
    bookmarksService: { getBookmarks: vi.fn() }
}));

vi.mock('@/services/theme-service', () => ({
    themeService: { applyTheme: vi.fn() }
}));

vi.mock('@/services/filesystem/media-dirs-service', () => ({
    mediaDirsService: { createDirsLegacy: vi.fn() }
}));

vi.mock('@/services/filesystem/temp-dirs-service', () => ({
    tempDirsService: { createTemporaryDir: vi.fn(), clearTemporaryDir: vi.fn() }
}));

vi.mock('@/services/filesystem/persistent-dirs-service', () => ({
    persistentDirsService: { execute: vi.fn() }
}));

vi.mock('@/services/database/database-create-service', () => ({
    createDatabaseService: { execute: vi.fn() }
}));

vi.mock('@/services/notification-service', () => ({
    notificationService: { showAlert: vi.fn(), showProgressDialog: vi.fn(), hideProgressDialog: vi.fn() }
}));

const rollbarMock = vi.hoisted(() => ({
    configure: vi.fn(),
    criticalWithContext: vi.fn(),
    configureNativePayloadContext: vi.fn(),
    applyReportingPolicy: vi.fn(),
    critical: vi.fn()
}));

vi.mock('@/services/utilities/rollbar-service', () => ({ rollbarService: rollbarMock }));

const dbDiagnosticsMock = vi.hoisted(() => ({
    markAppMounted: vi.fn(),
    attachStatement: vi.fn(),
    reportOpenFailure: vi.fn(),
    reportMigrationFailure: vi.fn(),
    reportIntegrityFailure: vi.fn(),
    reportBootMigrateFailure: vi.fn(),
    reportSqlFailure: vi.fn()
}));

vi.mock('@/services/utilities/db-diagnostics-service', () => ({
    dbDiagnosticsService: dbDiagnosticsMock
}));

import { bootNative } from '@/use/entry/boot-native';
import { useRootStore } from '@/stores/root-store';
import { useDBStore } from '@/stores/db-store';

//stub the happy path up to (not including) migrateDB
function stubBootUpToMigration() {
    initServiceMock.getAppInfo.mockResolvedValue({ name: 'ec5', version: '98.6.2', build: '123' });
    initServiceMock.getLanguage.mockResolvedValue('en');
    initServiceMock.openDB.mockResolvedValue({ id: 'db' });
    initServiceMock.getDBVersion.mockResolvedValue(5);
    initServiceMock.getServerUrl.mockResolvedValue('https://production');
    initServiceMock.tidyTempTables.mockResolvedValue();
    initServiceMock.getEntriesOrder.mockResolvedValue(null);
    initServiceMock.insertDemoProject.mockResolvedValue();
    initServiceMock.getSelectedTextSize.mockResolvedValue('1');
    initServiceMock.getCollectErrorsPreference.mockResolvedValue(true);
    initServiceMock.getInAppCameraPreference.mockResolvedValue(false);
    initServiceMock.getInAppCameraVideoPreference.mockResolvedValue(false);
    initServiceMock.getKeepScreenOnDuringTransferPreference.mockResolvedValue(false);
    initServiceMock.getThemePreference.mockResolvedValue('light');
    initServiceMock.retrieveJwtToken.mockResolvedValue({ jwt: '', name: '', email: '' });
}

describe('bootNative db diagnostics', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        setActivePinia(createPinia());
        useRootStore().device = { platform: 'ios' };
        useRootStore().language = 'en';
    });

    it('reports an iOS openDB failure directly instead of holding it (the boot aborts)', async () => {
        stubBootUpToMigration();
        const openError = { code: 0, message: 'unable to open database file' };
        initServiceMock.openDB.mockRejectedValue(openError);
        useDBStore().dbLocationRequested = 'default';

        const result = await bootNative();

        expect(result).toBe(false);
        expect(dbDiagnosticsMock.reportOpenFailure).toHaveBeenCalledWith(openError, 'default');
        //the held-report flush would never run on an aborted boot: no held report
        expect(rollbarMock.criticalWithContext).not.toHaveBeenCalled();
        expect(rollbarMock.applyReportingPolicy).not.toHaveBeenCalled();
        expect(initServiceMock.getAppInfo).toHaveBeenCalled();
    });

    it('reports an iOS migrateDB failure directly and continues the boot', async () => {
        stubBootUpToMigration();
        const migrateError = { code: 0, message: 'unable to open database file' };
        initServiceMock.migrateDB.mockRejectedValue(migrateError);

        const result = await bootNative();

        expect(result).not.toBe(false);
        expect(dbDiagnosticsMock.reportBootMigrateFailure).toHaveBeenCalledWith(migrateError);
        //iOS does not use the held-report path
        expect(rollbarMock.criticalWithContext).not.toHaveBeenCalled();
        //the preference is still applied at the flush point
        expect(rollbarMock.applyReportingPolicy).toHaveBeenCalledWith(true);
        expect(rollbarMock.configureNativePayloadContext).toHaveBeenCalled();
    });

    it('keeps the held-report path for Android migrateDB failures', async () => {
        useRootStore().device.platform = 'android';
        stubBootUpToMigration();
        const migrateError = { code: 1, message: 'duplicate column name: form_ref' };
        initServiceMock.migrateDB.mockRejectedValue(migrateError);

        await bootNative();

        expect(dbDiagnosticsMock.reportBootMigrateFailure).not.toHaveBeenCalled();
        expect(rollbarMock.criticalWithContext).toHaveBeenCalledWith('boot: migrateDB failed', migrateError);
    });
});
