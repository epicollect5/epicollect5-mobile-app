import { describe, it, expect, beforeEach, vi } from 'vitest';
import { shallowMount } from '@vue/test-utils';
import flushPromises from 'flush-promises';
import Settings from '@/pages/Settings.vue';
import { PARAMETERS } from '@/config';
import { databaseInsertService } from '@/services/database/database-insert-service';
import { notificationService } from '@/services/notification-service';
import { themeService } from '@/services/theme-service';
import { actionSheetController } from '@ionic/vue';
import { sunny, moon, contrast } from 'ionicons/icons';

const rootStoreMock = vi.hoisted(() => ({
    language: 'en',
    serverUrl: 'https://five.epicollect.net',
    selectedTextSize: '0',
    collectErrors: true,
    inAppCamera: false,
    inAppCameraVideo: false,
    keepScreenOnDuringTransfer: false,
    theme: 'light',
    device: { platform: 'android' },
    app: { name: 'Epicollect5', version: '1.0.0' },
    easterEgg: false,
    nextRoute: 'projects',
    routeParams: {}
}));

const routerReplace = vi.hoisted(() => vi.fn());

vi.mock('@/stores/root-store', () => ({
    useRootStore: () => rootStoreMock
}));

vi.mock('vue-router', () => ({
    useRouter: () => ({ replace: routerReplace })
}));

vi.mock('@ionic/vue', () => ({
    useBackButton: vi.fn(),
    actionSheetController: { create: vi.fn() }
}));

vi.mock('@/services/database/database-insert-service', () => ({
    databaseInsertService: { insertSetting: vi.fn() }
}));

vi.mock('@/services/theme-service', () => ({
    themeService: { applyTheme: vi.fn() }
}));

vi.mock('@/services/notification-service', () => ({
    notificationService: {
        showProgressDialog: vi.fn().mockResolvedValue(),
        hideProgressDialog: vi.fn(),
        showAlert: vi.fn(),
        showToast: vi.fn()
    }
}));

vi.mock('@/services/utilities/rollbar-service', () => ({
    rollbarService: { configure: vi.fn(), applyReportingPolicy: vi.fn() }
}));

vi.mock('@/config/strings', () => ({
    STRINGS: {
        en: {
            labels: {
                unknown_error: 'Unknown error',
                error: 'Error',
                theme: 'Theme',
                theme_light: 'Light',
                theme_dark: 'Dark',
                theme_system: 'System'
            },
            status_codes: { ec5_123: 'Settings saved' }
        }
    }
}));

function mountSettings() {
    return shallowMount(Settings, {
        global: {
            stubs: {
                'base-layout': { template: '<div><slot name="content" /></div>' },
                'ion-button': true,
                'ion-buttons': true,
                'ion-card': true,
                'ion-card-content': true,
                'ion-card-header': true,
                'ion-card-title': true,
                'ion-icon': true,
                'ion-item': true,
                'ion-label': true,
                'ion-menu-button': true,
                'ion-note': true,
                'ion-range': true,
                'ion-toggle': true,
                'ion-toolbar': true
            }
        }
    });
}

describe('Settings page', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        rootStoreMock.language = 'en';
        rootStoreMock.serverUrl = 'https://five.epicollect.net';
        rootStoreMock.selectedTextSize = '0';
        rootStoreMock.collectErrors = true;
        rootStoreMock.inAppCamera = false;
        rootStoreMock.inAppCameraVideo = false;
        rootStoreMock.keepScreenOnDuringTransfer = false;
        rootStoreMock.theme = 'light';
        rootStoreMock.nextRoute = 'projects';
        rootStoreMock.routeParams = {};
        databaseInsertService.insertSetting.mockResolvedValue();
    });

    it('awaits every preference write before reporting success', async () => {
        const wrapper = mountSettings();

        await wrapper.vm.saveSettings();
        await flushPromises();

        const expectedKeys = Object.values(PARAMETERS.SETTINGS_KEYS);
        expect(databaseInsertService.insertSetting).toHaveBeenCalledTimes(expectedKeys.length);
        for (const key of expectedKeys) {
            expect(databaseInsertService.insertSetting).toHaveBeenCalledWith(key, expect.anything());
        }
        //the progress dialog hides only after the last write settles
        const lastInsertOrder = Math.max(...databaseInsertService.insertSetting.mock.invocationCallOrder);
        expect(notificationService.hideProgressDialog.mock.invocationCallOrder[0]).toBeGreaterThan(lastInsertOrder);
        expect(notificationService.showToast).toHaveBeenCalled();
        expect(notificationService.showAlert).not.toHaveBeenCalled();
        //camera flags reach the shared store only via the successful save
        expect(rootStoreMock.inAppCamera).toBe(false);
        expect(rootStoreMock.inAppCameraVideo).toBe(false);
    });

    it('updates the reporting policy (not just the reporter) when collectErrors changes', async () => {
        const {rollbarService} = await import('@/services/utilities/rollbar-service');
        const wrapper = mountSettings();

        //opt-out at runtime: the policy state must track it, otherwise a
        //later db diagnostic restores the previous value and re-enables
        //ordinary reporting after the user opted out
        wrapper.vm.updateCollectErrors({ detail: { checked: false } });

        expect(rollbarService.applyReportingPolicy).toHaveBeenCalledWith(false);
        expect(rollbarService.configure).not.toHaveBeenCalledWith({enabled: false});

        wrapper.vm.updateCollectErrors({ detail: { checked: true } });

        expect(rollbarService.applyReportingPolicy).toHaveBeenCalledWith(true);
    });

    it('reports an error when a camera preference write fails', async () => {
        databaseInsertService.insertSetting.mockImplementation((key) => {
            if (key === PARAMETERS.SETTINGS_KEYS.IN_APP_CAMERA) {
                return Promise.reject(new Error('db locked'));
            }
            return Promise.resolve();
        });
        const wrapper = mountSettings();
        wrapper.vm.state.inAppCamera = true;

        await wrapper.vm.saveSettings();
        await flushPromises();

        expect(notificationService.showAlert).toHaveBeenCalled();
        expect(notificationService.showToast).not.toHaveBeenCalled();
        //the failed write never reaches the shared store
        expect(rootStoreMock.inAppCamera).toBe(false);
    });

    it('keeps camera toggles local until the save succeeds', async () => {
        const wrapper = mountSettings();

        wrapper.vm.updateInAppCamera({ detail: { checked: true } });
        wrapper.vm.updateInAppCameraVideo({ detail: { checked: true } });

        expect(wrapper.vm.state.inAppCamera).toBe(true);
        expect(wrapper.vm.state.inAppCameraVideo).toBe(true);
        expect(rootStoreMock.inAppCamera).toBe(false);
        expect(rootStoreMock.inAppCameraVideo).toBe(false);

        await wrapper.vm.saveSettings();
        await flushPromises();

        expect(rootStoreMock.inAppCamera).toBe(true);
        expect(rootStoreMock.inAppCameraVideo).toBe(true);
    });

    it('points the Learn more action at the published embedded-camera docs', async () => {
        expect(PARAMETERS.IN_APP_CAMERA_DOCS_URL).toBe(
            'https://docs.epicollect.net/mobile-application/mobile-application#embedded-camera'
        );
    });

    it('stages the picked theme in local state only', async () => {
        const present = vi.fn();
        actionSheetController.create.mockResolvedValue({ present });
        const wrapper = mountSettings();

        await wrapper.vm.openThemeSelector();

        const options = actionSheetController.create.mock.calls[0][0].buttons;
        //the current selection is marked as selected
        expect(options.find((button) => button.text === 'Light').role).toBe('selected');
        //all three themes are offered, each with its icon
        expect(options.find((button) => button.text === 'Dark')).toBeDefined();
        expect(options.find((button) => button.text === 'System')).toBeDefined();
        expect(options.find((button) => button.text === 'Light').icon).toBe(sunny);
        expect(options.find((button) => button.text === 'Dark').icon).toBe(moon);
        expect(options.find((button) => button.text === 'System').icon).toBe(contrast);
        //no cancel button: tapping the backdrop dismisses the sheet
        expect(options.find((button) => button.role === 'cancel')).toBeUndefined();

        options.find((button) => button.text === 'System').handler();

        expect(wrapper.vm.state.theme).toBe('system');
        expect(rootStoreMock.theme).toBe('light');
        expect(present).toHaveBeenCalled();
        //staging alone never applies the theme
        expect(themeService.applyTheme).not.toHaveBeenCalled();
    });

    it('persists and applies the staged theme only on save', async () => {
        const wrapper = mountSettings();
        wrapper.vm.state.theme = 'system';

        expect(rootStoreMock.theme).toBe('light');

        await wrapper.vm.saveSettings();
        await flushPromises();

        expect(databaseInsertService.insertSetting).toHaveBeenCalledWith(
            PARAMETERS.SETTINGS_KEYS.THEME,
            'system'
        );
        expect(rootStoreMock.theme).toBe('system');
        expect(themeService.applyTheme).toHaveBeenCalledWith('system');
    });

    it('reports an error and never applies the theme when the theme write fails', async () => {
        databaseInsertService.insertSetting.mockImplementation((key) => {
            if (key === PARAMETERS.SETTINGS_KEYS.THEME) {
                return Promise.reject(new Error('db locked'));
            }
            return Promise.resolve();
        });
        const wrapper = mountSettings();
        wrapper.vm.state.theme = 'system';

        await wrapper.vm.saveSettings();
        await flushPromises();

        expect(notificationService.showAlert).toHaveBeenCalled();
        expect(rootStoreMock.theme).toBe('light');
        expect(themeService.applyTheme).not.toHaveBeenCalled();
    });

    it('steps the zoom level up and down by one', () => {
        const wrapper = mountSettings();

        wrapper.vm.increaseTextSize();
        expect(wrapper.vm.state.selectedTextSize).toBe(1);
        expect(rootStoreMock.selectedTextSize).toBe(1);

        wrapper.vm.decreaseTextSize();
        expect(wrapper.vm.state.selectedTextSize).toBe(0);
        expect(rootStoreMock.selectedTextSize).toBe(0);
    });

    it('clamps the zoom stepper to the first and last levels', () => {
        const wrapper = mountSettings();

        //the stored default is the string '0': clamping leaves it untouched
        wrapper.vm.decreaseTextSize();
        expect(Number(wrapper.vm.state.selectedTextSize)).toBe(0);
        expect(wrapper.vm.isMinZoom).toBe(true);
        expect(wrapper.vm.isMaxZoom).toBe(false);

        wrapper.vm.state.selectedTextSize = 0;
        wrapper.vm.decreaseTextSize();
        expect(wrapper.vm.state.selectedTextSize).toBe(0);

        wrapper.vm.state.selectedTextSize = PARAMETERS.ZOOM_LEVELS;
        wrapper.vm.increaseTextSize();
        expect(wrapper.vm.state.selectedTextSize).toBe(PARAMETERS.ZOOM_LEVELS);
        expect(wrapper.vm.isMaxZoom).toBe(true);
        expect(wrapper.vm.isMinZoom).toBe(false);
    });

    it('navigates to the saved route when going back', () => {
        rootStoreMock.nextRoute = 'entries';
        rootStoreMock.routeParams = { projectRef: 'p1' };
        const wrapper = mountSettings();

        wrapper.vm.goBack();

        expect(routerReplace).toHaveBeenCalledWith({
            name: 'entries',
            query: { projectRef: 'p1' }
        });
    });

    it('falls back to the projects page when the saved route is missing', () => {
        rootStoreMock.nextRoute = null;
        const wrapper = mountSettings();

        wrapper.vm.goBack();

        expect(routerReplace).toHaveBeenCalledWith({
            name: PARAMETERS.ROUTES.PROJECTS
        });
    });

    it('falls back to the projects page when the saved route is empty', () => {
        rootStoreMock.nextRoute = '';
        const wrapper = mountSettings();

        wrapper.vm.goBack();

        expect(routerReplace).toHaveBeenCalledWith({
            name: PARAMETERS.ROUTES.PROJECTS
        });
    });

    it('keeps the keep-screen-on toggle local until the save succeeds', async () => {
        const wrapper = mountSettings();

        wrapper.vm.updateKeepScreenOnDuringTransfer({ detail: { checked: true } });

        expect(wrapper.vm.state.keepScreenOnDuringTransfer).toBe(true);
        expect(rootStoreMock.keepScreenOnDuringTransfer).toBe(false);

        await wrapper.vm.saveSettings();
        await flushPromises();

        expect(databaseInsertService.insertSetting).toHaveBeenCalledWith(
            PARAMETERS.SETTINGS_KEYS.KEEP_SCREEN_ON_DURING_TRANSFER,
            'true'
        );
        expect(rootStoreMock.keepScreenOnDuringTransfer).toBe(true);
    });

    it('reports an error and never reaches the store when the keep-screen-on write fails', async () => {
        databaseInsertService.insertSetting.mockImplementation((key) => {
            if (key === PARAMETERS.SETTINGS_KEYS.KEEP_SCREEN_ON_DURING_TRANSFER) {
                return Promise.reject(new Error('db locked'));
            }
            return Promise.resolve();
        });
        const wrapper = mountSettings();
        wrapper.vm.state.keepScreenOnDuringTransfer = true;

        await wrapper.vm.saveSettings();
        await flushPromises();

        expect(notificationService.showAlert).toHaveBeenCalled();
        expect(rootStoreMock.keepScreenOnDuringTransfer).toBe(false);
    });

    it('points the keep-screen-on Learn more action at the published docs', async () => {
        expect(PARAMETERS.KEEP_SCREEN_ON_DOCS_URL).toBe(
            'https://docs.epicollect.net/mobile-application/keep-screen-on'
        );

        const wrapper = mountSettings();
        const openSpy = vi.spyOn(window, 'open').mockImplementation(() => {});

        wrapper.vm.openKeepScreenOnDocs();

        expect(openSpy).toHaveBeenCalledWith(
            'https://docs.epicollect.net/mobile-application/keep-screen-on',
            '_system',
            'location=yes'
        );

        openSpy.mockRestore();
    });
});
