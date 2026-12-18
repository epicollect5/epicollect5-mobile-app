// noinspection DuplicatedCode

/**
 * IMP: WHY DYNAMIC IMPORTS INSIDE EACH TEST?
 *
 * This test suite uses `vi.resetModules()` in beforeEach, which completely
 * clears Vite's module registry between tests. This is necessary because
 * main.js is an IIFE — its boot logic only runs once per module lifetime.
 * Resetting modules allows us to re-run that boot sequence in each test
 * with different conditions (platform, URL, mock return values, etc.).
 *
 * As a consequence, ALL imports that depend on fresh module state must be
 * done dynamically inside each test using `await import(...)`, including:
 *
 * - Services (initService, webService, etc.): so each test gets a clean
 *   mock instance unaffected by previous tests.
 *
 * - useRootStore: Pinia stores are singletons. A new Pinia is created in
 *   beforeEach via setActivePinia(createPinia()), but a globally imported
 *   useRootStore would remain bound to the first Pinia instance. Importing
 *   it after main.js runs ensures we read the store that was actually
 *   populated during that test's boot sequence.
 *
 * - main.js itself: must be dynamically imported last in each test, after
 *   mocks are configured, so the IIFE runs with the correct conditions.
 *
 * TL;DR: resetModules() + dynamic import = fresh module execution per test.
 *        Global imports would cache stale state and break test isolation.
 */

import {vi, describe, it, expect, beforeEach, afterEach} from 'vitest';
import {setActivePinia, createPinia} from 'pinia';
import {PARAMETERS} from '@/config';
/**
 * 1. MANDATORY MOCKS (Hoisted)
 * These must be explicit to avoid Parse failures in Vite's SSR transform.
 */
vi.mock('@/router', () => ({
    default: {
        install: vi.fn(),
        isReady: vi.fn(() => Promise.resolve())
    }
}));

vi.mock('pinia-logger', () => ({
    PiniaLogger: vi.fn(() => () => {
    })
}));

vi.mock('@/config', () => ({
    PARAMETERS: {
        PWA: 'web',
        PWA_ADD_ENTRY: 'add-entry',
        PWA_EDIT_ENTRY: 'edit-entry',
        PWA_BRANCH_LOCAL: 'branch-local',
        PWA_BRANCH_REMOTE: 'branch-remote',
        PWA_ERROR_REPORTING_CONSENT: {
            STORAGE_KEY: 'epicollect5-rollbar-consent',
            GRANTED: 'granted',
            DECLINED: 'declined'
        },
        DEFAULT_LANGUAGE: 'en',
        DEBUG: 0,
        DELAY_EXTRA_LONG: 1,
        DELAY_LONG: 100,
        DEFAULT_SERVER_URL: '',
        PRODUCTION_SERVER_URL: 'https://prod.server.com',
        DEFAULT_THEME: 'light',
        PROJECT_REGEX_DOCS_URL: 'https://docs.epicollect.net/formbuilder/add-inputs#regex',
        THEMES: {
            LIGHT: 'light',
            DARK: 'dark',
            SYSTEM: 'system'
        }
    },
    STRINGS: {
        en: {
            labels: {
                unknown_error: 'Error',
                bookmarks_loading_error: 'Bookmark Error',
                temp_deletion_error: 'Temp Error'
            },
            status_codes: {ec5_103: '103'}
        }
        // Add other languages here if your tests use them
    }
}));

// Mocking Ionic specifically to handle global component registration
vi.mock('@ionic/vue', () => ({
    IonicVue: {install: vi.fn()},
    IonContent: {render: () => null},
    IonPage: {render: () => null}
    // Add any other specific Ion components used in main.js if needed
}));

// Stub UI and Assets individually to avoid "Parse failure" loop errors
vi.mock('@/App.vue', () => ({default: {name: 'App', render: () => null}}));
vi.mock('@/components/globals/BaseLayout.vue', () => ({default: {}}));
vi.mock('@/components/globals/LeftDrawer.vue', () => ({default: {}}));
vi.mock('@/components/globals/RightDrawer.vue', () => ({default: {}}));
vi.mock('@/components/lists/ListAnswers.vue', () => ({default: {}}));
vi.mock('@/components/lists/ListItemAnswer.vue', () => ({default: {}}));
vi.mock('@/theme/variables.css', () => ({}));
vi.mock('@/theme/dark.scss', () => ({}));
vi.mock('@/theme/core.scss', () => ({}));
vi.mock('@/theme/animate.min.css', () => ({}));
vi.mock('@/theme/question.scss', () => ({}));
vi.mock('@/theme/modal.scss', () => ({}));
vi.mock('@/theme/popover.scss', () => ({}));
vi.mock('@/theme/zoom.scss', () => ({}));
vi.mock('@ionic/vue/css/core.css', () => ({}));
vi.mock('@ionic/vue/css/normalize.css', () => ({}));
vi.mock('@ionic/vue/css/structure.css', () => ({}));
vi.mock('@ionic/vue/css/typography.css', () => ({}));


// 1. IMPROVED SERVICE MOCKS (Fixing the undefined)
vi.mock('@/services/init-service', () => ({
    initService: {
        getDeviceInfo: vi.fn(),
        getLanguagePWA: vi.fn(),
        getAppInfo: vi.fn(() => Promise.resolve({version: '1.0.0'})),
        getLanguage: vi.fn(),
        openDB: vi.fn(),
        getDBVersion: vi.fn(),
        migrateDB: vi.fn(() => Promise.resolve(2)), // Fixes 'Database version migrated to -> undefined'
        getServerUrl: vi.fn(() => Promise.resolve('https://api.test.com')), // Fixes Native 'Server URL -> undefined'
        tidyTempTables: vi.fn(),
        getEntriesOrder: vi.fn(() => Promise.resolve([])),
        insertDemoProject: vi.fn(),
        getSelectedTextSize: vi.fn(() => Promise.resolve('medium')),
        getCollectErrorsPreference: vi.fn(() => Promise.resolve(true)),
        getInAppCameraPreference: vi.fn(() => Promise.resolve(false)),
        getInAppCameraVideoPreference: vi.fn(() => Promise.resolve(false)),
        getKeepScreenOnDuringTransferPreference: vi.fn(() => Promise.resolve(false)),
        getThemePreference: vi.fn(() => Promise.resolve('light')),
        retrieveJwtToken: vi.fn(() => Promise.resolve({name: 'Test User'}))
    }
}));

vi.mock('@/services/theme-service', () => ({
    themeService: {applyTheme: vi.fn()}
}));



vi.mock('@/services/web-service', () => ({webService: {getProjectPWA: vi.fn()}}));
vi.mock('@/services/utilities/utils-service', () => ({
    utilsService: {
        getBasepath: vi.fn(() => '/'),
        stripTrailingSlash: vi.fn((s) => s)
    }
}));
vi.mock('@/services/utilities/rollbar-service', () => ({
    rollbarService: {
        init: vi.fn(),
        criticalWithContext: vi.fn(),
        configure: vi.fn(),
        applyReportingPolicy: vi.fn(),
        configureNativePayloadContext: vi.fn()
    }
}));
vi.mock('@/services/utilities/db-diagnostics-service', () => ({
    dbDiagnosticsService: {
        markAppMounted: vi.fn(),
        attachStatement: vi.fn(),
        reportOpenFailure: vi.fn(),
        reportMigrationFailure: vi.fn(),
        reportIntegrityFailure: vi.fn(),
        reportBootMigrateFailure: vi.fn(),
        reportSqlFailure: vi.fn()
    }
}));
vi.mock('@/services/notification-service', () => ({
    notificationService: {showAlert: vi.fn(), showDismissAlert: vi.fn()}
}));
vi.mock('@/services/database/database-create-service', () => ({createDatabaseService: {execute: vi.fn()}}));
vi.mock('@capacitor/splash-screen', () => ({SplashScreen: {hide: vi.fn()}}));
vi.mock('@/services/utilities/bookmarks-service', () => ({bookmarksService: {getBookmarks: vi.fn()}}));
vi.mock('@/services/filesystem/media-dirs-service', () => ({mediaDirsService: {createDirsLegacy: vi.fn()}}));
vi.mock('@/services/filesystem/temp-dirs-service', () => ({
    tempDirsService: {createTemporaryDir: vi.fn(), clearTemporaryDir: vi.fn()}
}));
vi.mock('@/services/filesystem/persistent-dirs-service', () => ({persistentDirsService: {execute: vi.fn()}}));
vi.mock('@/models/project-model.js', () => ({
    projectModel: {
        initialisePWA: vi.fn(),
        getSlug: vi.fn(() => 'my-project'),
        getProjectRef: vi.fn(() => 'project-ref')
    }
}));
vi.mock('@/use/entry/setup-pwa-entry', () => ({setupPWAEntry: vi.fn()}));
//the PWA boot routes project load failures through the shared web error handler
vi.mock('@/services/errors-service', () => ({errorsService: {handleWebError: vi.fn()}}));

describe('Main.js Architecture', () => {

    let originalLocation;

    beforeEach(async () => {

        vi.resetModules();
        vi.clearAllMocks();
        setActivePinia(createPinia());
        originalLocation = window.location;

        // 1. Fix: Mount Target
        document.body.innerHTML = '<div id="app"></div>';

        // 2. Fix: Ensure ENV variables are set BEFORE import
        vi.stubEnv('PROD', false);

        delete window.location;
        window.location = {
            pathname: '/',
            search: '',
            href: 'https://test.com/project-slug/add-entry',
            origin: 'https://test.com'
        };

        // Reset any PARAMETERS that tests might mutate
        const { PARAMETERS } = await import('@/config');
        PARAMETERS.DEBUG = 0;
        PARAMETERS.DEFAULT_SERVER_URL = '';
        PARAMETERS.PRODUCTION_SERVER_URL = 'https://prod.server.com';

        // Default setupPWAEntry mock implementation
        const { setupPWAEntry } = await import('@/use/entry/setup-pwa-entry');
        setupPWAEntry.mockImplementation(async (action, isBranch) => {
            const { useRootStore } = await import('@/stores/root-store');
            const { PARAMETERS } = await import('@/config');
            const rootStore = useRootStore();

            if (isBranch) {
                rootStore.branchEditType = PARAMETERS.PWA_BRANCH_REMOTE;
                return 'form-ref-branch';
            } else {
                rootStore.branchEditType = PARAMETERS.PWA_BRANCH_LOCAL;
                return 'form-ref-123';
            }


        });
    });

    afterEach(() => {
        //a failing expectation must not leave console.warn or a platform spy mocked
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
        delete window.location;
        window.location = originalLocation;
    });

    const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));

    it('boots as PWA when platform is web to ADD ENTRY', async () => {
        const {initService} = await import('@/services/init-service');
        const {webService} = await import('@/services/web-service');

        initService.getDeviceInfo.mockResolvedValue({platform: 'web'});
        webService.getProjectPWA.mockResolvedValue({data: {}});

        window.location.pathname = '/my-project/add-entry';

        await import('@/main');
        await flushPromises();

        const {useRootStore} = await import('@/stores/root-store');
        const rootStore = useRootStore();

        expect(rootStore.isPWA).toBe(true);
        expect(initService.getLanguagePWA).toHaveBeenCalled();
        expect(rootStore.providedSegment).toBe(PARAMETERS.PWA_ADD_ENTRY);
        expect(rootStore.branchEditType).toBe(PARAMETERS.PWA_BRANCH_LOCAL);

    });

    it('boots as PWA when platform is web to EDIT ENTRY', async () => {
        const {initService} = await import('@/services/init-service');
        const {webService} = await import('@/services/web-service');

        initService.getDeviceInfo.mockResolvedValue({platform: 'web'});
        webService.getProjectPWA.mockResolvedValue({data: {}});

        window.location.pathname = '/my-project/edit-entry';

        await import('@/main');
        await flushPromises();

        const {useRootStore} = await import('@/stores/root-store');
        const rootStore = useRootStore();

        expect(rootStore.isPWA).toBe(true);
        expect(initService.getLanguagePWA).toHaveBeenCalled();
        expect(rootStore.providedSegment).toBe(PARAMETERS.PWA_EDIT_ENTRY);
        expect(rootStore.branchEditType).toBe(PARAMETERS.PWA_BRANCH_LOCAL);
    });

    it('boots as Native when platform is android', async () => {
        const {initService} = await import('@/services/init-service');
        const {bookmarksService} = await import('@/services/utilities/bookmarks-service');

        initService.getDeviceInfo.mockResolvedValue({platform: 'android'});
        initService.openDB.mockResolvedValue({executeSql: vi.fn()});
        initService.getAppInfo.mockResolvedValue({});
        initService.getLanguage.mockResolvedValue('en');
        initService.getDBVersion.mockResolvedValue(1);
        bookmarksService.getBookmarks.mockResolvedValue([]);

        await import('@/main');
        await flushPromises();

        const {useRootStore} = await import('@/stores/root-store');
        const rootStore = useRootStore();

        expect(rootStore.isPWA).toBe(false);
        expect(initService.openDB).toHaveBeenCalled();
        expect(initService.insertDemoProject).toHaveBeenCalled();
    });

    it('Native: hides the splash screen only after DELAY_LONG once mounted', async () => {
        vi.useFakeTimers();
        try {
            const {PARAMETERS} = await import('@/config');
            const {initService} = await import('@/services/init-service');
            const {bookmarksService} = await import('@/services/utilities/bookmarks-service');
            const {SplashScreen} = await import('@capacitor/splash-screen');

            initService.getDeviceInfo.mockResolvedValue({platform: 'android'});
            initService.openDB.mockResolvedValue({executeSql: vi.fn()});
            initService.getAppInfo.mockResolvedValue({});
            initService.getLanguage.mockResolvedValue('en');
            initService.getDBVersion.mockResolvedValue(1);
            bookmarksService.getBookmarks.mockResolvedValue([]);

            await import('@/main');
            //let the mocked boot chain run through to mount
            await vi.advanceTimersByTimeAsync(0);

            //splash stays up while mounting...
            expect(SplashScreen.hide).not.toHaveBeenCalled();

            //...and stays up right until the delay elapses...
            await vi.advanceTimersByTimeAsync(PARAMETERS.DELAY_LONG - 1);
            expect(SplashScreen.hide).not.toHaveBeenCalled();

            //...then hides exactly once
            await vi.advanceTimersByTimeAsync(1);
            expect(SplashScreen.hide).toHaveBeenCalledTimes(1);
        } finally {
            vi.useRealTimers();
        }
    });

    it('Native: enables both in-app camera flags when preferences resolve true', async () => {
        const {initService} = await import('@/services/init-service');
        const {bookmarksService} = await import('@/services/utilities/bookmarks-service');

        initService.getDeviceInfo.mockResolvedValue({platform: 'android'});
        initService.openDB.mockResolvedValue({executeSql: vi.fn()});
        initService.getAppInfo.mockResolvedValue({});
        initService.getLanguage.mockResolvedValue('en');
        initService.getDBVersion.mockResolvedValue(1);
        bookmarksService.getBookmarks.mockResolvedValue([]);
        initService.getInAppCameraPreference.mockResolvedValue(true);
        initService.getInAppCameraVideoPreference.mockResolvedValue(true);

        await import('@/main');
        await flushPromises();

        const {useRootStore} = await import('@/stores/root-store');
        const rootStore = useRootStore();

        expect(initService.getInAppCameraPreference).toHaveBeenCalled();
        expect(initService.getInAppCameraVideoPreference).toHaveBeenCalled();
        expect(rootStore.inAppCamera).toBe(true);
        expect(rootStore.inAppCameraVideo).toBe(true);
    });

    it('Native: falls back to disabled cameras and still boots when preference reads reject', async () => {
        const {initService} = await import('@/services/init-service');
        const {bookmarksService} = await import('@/services/utilities/bookmarks-service');

        initService.getDeviceInfo.mockResolvedValue({platform: 'android'});
        initService.openDB.mockResolvedValue({executeSql: vi.fn()});
        initService.getAppInfo.mockResolvedValue({});
        initService.getLanguage.mockResolvedValue('en');
        initService.getDBVersion.mockResolvedValue(1);
        bookmarksService.getBookmarks.mockResolvedValue([]);
        initService.getInAppCameraPreference.mockRejectedValue(new Error('db locked'));
        initService.getInAppCameraVideoPreference.mockRejectedValue(new Error('db locked'));

        await import('@/main');
        await flushPromises();

        const {useRootStore} = await import('@/stores/root-store');
        const rootStore = useRootStore();

        //a rejected getter is replaced with false and never blocks the rest of boot
        expect(rootStore.inAppCamera).toBe(false);
        expect(rootStore.inAppCameraVideo).toBe(false);
        expect(initService.retrieveJwtToken).toHaveBeenCalled();
        expect(rootStore.user).toEqual({name: 'Test User'});
    });

    it('Native: enables keep-screen-on during transfers when the preference resolves true', async () => {
        const {initService} = await import('@/services/init-service');
        const {bookmarksService} = await import('@/services/utilities/bookmarks-service');

        initService.getDeviceInfo.mockResolvedValue({platform: 'android'});
        initService.openDB.mockResolvedValue({executeSql: vi.fn()});
        initService.getAppInfo.mockResolvedValue({});
        initService.getLanguage.mockResolvedValue('en');
        initService.getDBVersion.mockResolvedValue(1);
        bookmarksService.getBookmarks.mockResolvedValue([]);
        initService.getKeepScreenOnDuringTransferPreference.mockResolvedValue(true);

        await import('@/main');
        await flushPromises();

        const {useRootStore} = await import('@/stores/root-store');
        const rootStore = useRootStore();

        expect(initService.getKeepScreenOnDuringTransferPreference).toHaveBeenCalled();
        expect(rootStore.keepScreenOnDuringTransfer).toBe(true);
    });

    it('Native: falls back to disabled keep-screen-on when the preference read rejects', async () => {
        const {initService} = await import('@/services/init-service');
        const {bookmarksService} = await import('@/services/utilities/bookmarks-service');

        initService.getDeviceInfo.mockResolvedValue({platform: 'android'});
        initService.openDB.mockResolvedValue({executeSql: vi.fn()});
        initService.getAppInfo.mockResolvedValue({});
        initService.getLanguage.mockResolvedValue('en');
        initService.getDBVersion.mockResolvedValue(1);
        bookmarksService.getBookmarks.mockResolvedValue([]);
        initService.getKeepScreenOnDuringTransferPreference.mockRejectedValue(new Error('db locked'));

        await import('@/main');
        await flushPromises();

        const {useRootStore} = await import('@/stores/root-store');
        const rootStore = useRootStore();

        //a rejected getter is replaced with false and never blocks the rest of boot
        expect(rootStore.keepScreenOnDuringTransfer).toBe(false);
        expect(initService.retrieveJwtToken).toHaveBeenCalled();
    });

    it('Native: reads the theme preference and applies it before mount', async () => {
        const {initService} = await import('@/services/init-service');
        const {themeService} = await import('@/services/theme-service');
        const {rollbarService} = await import('@/services/utilities/rollbar-service');
        const {bookmarksService} = await import('@/services/utilities/bookmarks-service');

        initService.getDeviceInfo.mockResolvedValue({platform: 'android'});
        initService.openDB.mockResolvedValue({executeSql: vi.fn()});
        initService.getAppInfo.mockResolvedValue({});
        initService.getLanguage.mockResolvedValue('en');
        initService.getDBVersion.mockResolvedValue(1);
        bookmarksService.getBookmarks.mockResolvedValue([]);
        initService.getThemePreference.mockResolvedValue('system');

        await import('@/main');
        await flushPromises();

        const {useRootStore} = await import('@/stores/root-store');
        const rootStore = useRootStore();

        expect(initService.getThemePreference).toHaveBeenCalled();
        expect(rootStore.theme).toBe('system');
        expect(themeService.applyTheme).toHaveBeenCalledWith('system');
        //applied during boot, before the mount sequence (rollbar init runs just before mount)
        expect(themeService.applyTheme.mock.invocationCallOrder[0])
            .toBeLessThan(rollbarService.init.mock.invocationCallOrder[0]);
    });

    it('Native: applies the default theme when the preference read rejects', async () => {
        const {initService} = await import('@/services/init-service');
        const {themeService} = await import('@/services/theme-service');
        const {bookmarksService} = await import('@/services/utilities/bookmarks-service');

        initService.getDeviceInfo.mockResolvedValue({platform: 'android'});
        initService.openDB.mockResolvedValue({executeSql: vi.fn()});
        initService.getAppInfo.mockResolvedValue({});
        initService.getLanguage.mockResolvedValue('en');
        initService.getDBVersion.mockResolvedValue(1);
        bookmarksService.getBookmarks.mockResolvedValue([]);
        initService.getThemePreference.mockRejectedValue(new Error('db locked'));

        await import('@/main');
        await flushPromises();

        const {useRootStore} = await import('@/stores/root-store');
        const rootStore = useRootStore();

        expect(rootStore.theme).toBe(PARAMETERS.DEFAULT_THEME);
        expect(themeService.applyTheme).toHaveBeenCalledWith('light');
        expect(initService.retrieveJwtToken).toHaveBeenCalled();
    });

    it('handles Branch ADD entry logic when branch params are present', async () => {
        const {initService} = await import('@/services/init-service');
        const {webService} = await import('@/services/web-service');

        initService.getDeviceInfo.mockResolvedValue({platform: 'web'});
        webService.getProjectPWA.mockResolvedValue({data: {}});

        // 1. Simulate Branch URL Parameters
        window.location.pathname = '/my-project/add-entry';
        window.location.search = '?branch_ref=test_ref&branch_owner_uuid=12345';

        // Trigger IIFE
        await import('@/main');
        await flushPromises();

        const {useRootStore} = await import('@/stores/root-store');
        const rootStore = useRootStore();

        // 2. Verify it detected the branch
        expect(rootStore.routeParams.isBranch).toBe(true);
        expect(rootStore.routeParams.formRef).toBe('form-ref-branch');
        expect(rootStore.branchEditType).toBe(PARAMETERS.PWA_BRANCH_REMOTE);
        console.log('Branch Flow Verified: isBranch =', rootStore.routeParams.isBranch);
    });

    it('handles Branch EDIT entry logic when branch params are present', async () => {
        const {initService} = await import('@/services/init-service');
        const {webService} = await import('@/services/web-service');

        initService.getDeviceInfo.mockResolvedValue({platform: 'web'});
        webService.getProjectPWA.mockResolvedValue({data: {}});

        // 1. Simulate Branch URL Parameters
        window.location.pathname = '/my-project/edit-entry';
        window.location.search = '?branch_ref=test_ref&branch_owner_uuid=12345';

        // Trigger IIFE
        await import('@/main');
        await flushPromises();

        const {useRootStore} = await import('@/stores/root-store');
        const rootStore = useRootStore();

        // 2. Verify it detected the branch
        expect(rootStore.routeParams.isBranch).toBe(true);
        expect(rootStore.routeParams.formRef).toBe('form-ref-branch');
        expect(rootStore.branchEditType).toBe(PARAMETERS.PWA_BRANCH_REMOTE);
        console.log('Branch Flow Verified: isBranch =', rootStore.routeParams.isBranch);
    });

    it('sets notFound if editing an entry without a UUID', async () => {
        const {initService} = await import('@/services/init-service');
        const {webService} = await import('@/services/web-service');

        initService.getDeviceInfo.mockResolvedValue({platform: 'web'});
        webService.getProjectPWA.mockResolvedValue({data: {}});

        // 1. Simulate Edit Entry WITHOUT the required uuid param
        window.location.pathname = '/my-project/edit-entry';
        window.location.search = '';

        await import('@/main');
        await flushPromises();

        const {useRootStore} = await import('@/stores/root-store');
        expect(useRootStore().notFound).toBe(true);
        console.log('UUID Validation Verified: notFound =', useRootStore().notFound);
    });
    it('PWA: triggers notFound for invalid UUIDs in edit-entry mode', async () => {
        const {initService} = await import('@/services/init-service');
        const {commonValidate} = await import('@/services/validation/common-validate');
        const {webService} = await import('@/services/web-service');

        webService.getProjectPWA.mockResolvedValue({data: {}});

        initService.getDeviceInfo.mockResolvedValue({platform: 'web'});
        // Simulate invalid UUID check
        vi.spyOn(commonValidate, 'isValidUuid').mockReturnValue(false);

        window.location.pathname = '/project/edit-entry';
        window.location.search = '?uuid=bad-id';

        await import('@/main');
        await flushPromises();

        const {useRootStore} = await import('@/stores/root-store');
        expect(useRootStore().notFound).toBe(true);
    });

    it('Native: executes filesystem cleanup only on native platforms', async () => {
        const {initService} = await import('@/services/init-service');
        const {mediaDirsService} = await import('@/services/filesystem/media-dirs-service');
        const {Capacitor} = await import('@capacitor/core');

        // Setup: Platform AND Language
        initService.getDeviceInfo.mockResolvedValue({platform: 'android'});
        initService.getLanguage.mockResolvedValue('en'); // This prevents the 'labels' undefined error
        initService.openDB.mockResolvedValue({executeSql: vi.fn()});

        vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);

        await import('@/main');
        await flushPromises();

        expect(mediaDirsService.createDirsLegacy).toHaveBeenCalled();
    });

    it('Native: switches to production server when DEBUG is false', async () => {
        const {PARAMETERS} = await import('@/config');
        const {initService} = await import('@/services/init-service');

        PARAMETERS.DEBUG = false;
        PARAMETERS.PRODUCTION_SERVER_URL = 'https://production.epicollect.net';
        initService.getDeviceInfo.mockResolvedValue({platform: 'android'});

        // Setup: Platform AND Language
        initService.getLanguage.mockResolvedValue('en'); // This prevents the 'labels' undefined error

        await import('@/main');
        await flushPromises();

        expect(PARAMETERS.DEFAULT_SERVER_URL).toBe('https://production.epicollect.net');
    });
    it('PWA: covers the error catch block when project fetch fails', async () => {
        const {initService} = await import('@/services/init-service');
        const {webService} = await import('@/services/web-service');
        const {notificationService} = await import('@/services/notification-service');
        const {errorsService} = await import('@/services/errors-service');

        initService.getDeviceInfo.mockResolvedValue({platform: 'web'});
        // Force the service to fail, carrying the server error shape
        const rejection = {
            statusText: 'Not Found',
            status: 404,
            data: {errors: [{code: 'ec5_11', title: 'Project does not exist.', source: 'project'}]}
        };
        webService.getProjectPWA.mockRejectedValue(rejection);

        window.location.pathname = '/project/add-entry';

        await import('@/main');
        await flushPromises();

        // The server message ("Project does not exist.") is shown through the
        // shared web error handler, never the raw http status text
        expect(errorsService.handleWebError).toHaveBeenCalledWith(rejection);
        expect(notificationService.showAlert).not.toHaveBeenCalled();

        const {useRootStore} = await import('@/stores/root-store');
        expect(useRootStore().notFound).toBe(true);
    });

    it('PWA: routes a project fetch failure without a response to the web error handler', async () => {
        // A dropped connection rejects with no response at all: the handler is
        // the one telling the user they are offline
        const {initService} = await import('@/services/init-service');
        const {webService} = await import('@/services/web-service');
        const {errorsService} = await import('@/services/errors-service');

        initService.getDeviceInfo.mockResolvedValue({platform: 'web'});
        webService.getProjectPWA.mockRejectedValue(undefined);

        window.location.pathname = '/project/add-entry';

        await import('@/main');
        await flushPromises();

        expect(errorsService.handleWebError).toHaveBeenCalledWith(undefined);

        const {useRootStore} = await import('@/stores/root-store');
        expect(useRootStore().notFound).toBe(true);
    });
    it('PWA: mounts and shows not found when entry setup fails', async () => {
        const {initService} = await import('@/services/init-service');
        const {webService} = await import('@/services/web-service');
        const {rollbarService} = await import('@/services/utilities/rollbar-service');
        const {setupPWAEntry} = await import('@/use/entry/setup-pwa-entry');

        initService.getDeviceInfo.mockResolvedValue({platform: 'web'});
        webService.getProjectPWA.mockResolvedValue({data: {}});
        //a failed entry setup must not skip the mount: the notFound flag
        //renders the NotFound view instead of leaving a blank page
        setupPWAEntry.mockRejectedValueOnce(new Error('setup boom'));

        window.location.pathname = '/project/add-entry';

        await import('@/main');
        await flushPromises();

        const {useRootStore} = await import('@/stores/root-store');
        expect(useRootStore().notFound).toBe(true);
        //rollbarService.init runs immediately before app.mount, so it
        //proves the boot reached the mount block
        expect(rollbarService.init).toHaveBeenCalled();
    });
    it('PWA: rejects a project whose question regex is malformed', async () => {
        const {initService} = await import('@/services/init-service');
        const {webService} = await import('@/services/web-service');
        const {notificationService} = await import('@/services/notification-service');
        const {rollbarService} = await import('@/services/utilities/rollbar-service');
        const {setupPWAEntry} = await import('@/use/entry/setup-pwa-entry');
        const {STRINGS} = await import('@/config/strings');

        //the status codes are normally loaded at boot from the language files
        STRINGS.en.status_codes = {ec5_392: 'The regular expression is invalid or malformed.'};
        initService.getDeviceInfo.mockResolvedValue({platform: 'web'});
        webService.getProjectPWA.mockResolvedValue({
            json_extra: {
                project: {
                    details: {slug: 'my-project', ref: 'project-ref', name: 'My Project'},
                    forms: []
                },
                forms: {},
                inputs: {
                    input_1: {
                        data: {
                            ref: 'input_1',
                            question: 'How many?',
                            //malformed in both engines
                            regex: '('
                        }
                    }
                }
            },
            mapping: {}
        });
        window.location.pathname = '/my-project/add-entry';
        const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

        await import('@/main');

        //the PCRE2 engine initialises lazily on first use
        await vi.waitFor(() => {
            expect(notificationService.showDismissAlert).toHaveBeenCalled();
        }, { timeout: 5000 });

        expect(notificationService.showDismissAlert).toHaveBeenCalledWith(
            'The regular expression is invalid or malformed.<br><br>"How many?" (()',
            STRINGS.en.labels.error,
            PARAMETERS.PROJECT_REGEX_DOCS_URL,
            STRINGS.en.labels.ok
        );
        expect(rollbarService.criticalWithContext).not.toHaveBeenCalledWith(
            'project import: invalid regex pattern',
            expect.anything()
        );
        expect(setupPWAEntry).not.toHaveBeenCalled();
        expect(notificationService.showAlert).not.toHaveBeenCalled();

        const {useRootStore} = await import('@/stores/root-store');
        expect(useRootStore().notFound).toBe(true);

        consoleWarnSpy.mockRestore();
    });
    it('Native: covers native-only filesystem logic', async () => {
        const {initService} = await import('@/services/init-service');
        const {Capacitor} = await import('@capacitor/core');
        const {mediaDirsService} = await import('@/services/filesystem/media-dirs-service');

        initService.getDeviceInfo.mockResolvedValue({platform: 'ios'});
        initService.getLanguage.mockResolvedValue('en');
        // Force native platform to true
        vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);

        await import('@/main');
        await flushPromises();

        expect(mediaDirsService.createDirsLegacy).toHaveBeenCalled();
    });
});
