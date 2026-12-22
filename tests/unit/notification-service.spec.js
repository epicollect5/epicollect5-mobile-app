import { vi } from 'vitest';
import flushPromises from 'flush-promises';
import { notificationService } from '@/services/notification-service';
import { useRootStore } from '@/stores/root-store';
import { projectModel } from '@/models/project-model';
import { useDBStore } from '@/stores/db-store';
import { setActivePinia, createPinia } from 'pinia';
import { PARAMETERS } from '@/config';
import { alertController } from '@ionic/vue';
import { STRINGS } from '@/config/strings';


const mocks = vi.hoisted(() => {
    return {
        presentMock: vi.fn().mockResolvedValue(true),
        loadingCreateMock: vi.fn(),
        modalDismissMock: vi.fn().mockResolvedValue(true),
        checkPermissionsMock: vi.fn().mockResolvedValue({receive: 'granted'}),
        requestPermissionsMock: vi.fn(),
        createNotificationChannelMock: vi.fn().mockResolvedValue(),
        startForegroundServiceMock: vi.fn().mockResolvedValue(),
        stopForegroundServiceMock: vi.fn().mockResolvedValue(),
        nativeSettingsOpenMock: vi.fn(),
        selectSettingMock: vi.fn().mockResolvedValue({rows: {length: 0, item: () => ({})}}),
        insertSettingMock: vi.fn().mockResolvedValue(),
        nativeLoaderShowMock: vi.fn().mockResolvedValue({id: 'loader'}),
        toastCreateMock: vi.fn(async () => ({present: mocks.presentMock})),
        nativeLoaderHideAllMock: vi.fn().mockResolvedValue(),
        rollbarCriticalWithContextMock: vi.fn(),
        isNativePlatformMock: vi.fn()
    };
});

vi.mock('@capacitor/push-notifications', () => ({
    PushNotifications: {
        checkPermissions: mocks.checkPermissionsMock,
        requestPermissions: mocks.requestPermissionsMock
    }
}));

vi.mock('capacitor-native-settings', () => ({
    NativeSettings: {
        openAndroid: mocks.nativeSettingsOpenMock
    },
    AndroidSettings: {
        AppNotification: 'app_notification'
    }
}));

vi.mock('@/services/database/database-select-service', () => ({
    databaseSelectService: {
        selectSetting: mocks.selectSettingMock
    }
}));

vi.mock('@/services/database/database-insert-service', () => ({
    databaseInsertService: {
        insertSetting: mocks.insertSettingMock
    }
}));

vi.mock('@/services/utilities/rollbar-service', () => ({
    rollbarService: {
        criticalWithContext: mocks.rollbarCriticalWithContextMock
    }
}));

vi.mock('@capawesome-team/capacitor-android-foreground-service', () => ({
    ForegroundService: {
        createNotificationChannel: mocks.createNotificationChannelMock,
        startForegroundService: mocks.startForegroundServiceMock,
        stopForegroundService: mocks.stopForegroundServiceMock
    },
    Importance: {Low: 'low'}
}));

vi.mock('@epicollect5/capacitor-native-loader', () => ({
    NativeLoader: {
        show: mocks.nativeLoaderShowMock,
        hideAll: mocks.nativeLoaderHideAllMock
    }
}));

//keep the real Capacitor exports (registerPlugin is used by the other
//capacitor modules in the import graph) and only control isNativePlatform
vi.mock('@capacitor/core', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        Capacitor: {
            ...actual.Capacitor,
            isNativePlatform: mocks.isNativePlatformMock
        }
    };
});

vi.mock('@ionic/vue', () => {
    const alertController = vi.fn();
    alertController.create = vi.fn().mockResolvedValue({
        present: mocks.presentMock
    });
    const loadingController = { create: mocks.loadingCreateMock };
    const modalController = { dismiss: mocks.modalDismissMock };
    const toastController = { create: mocks.toastCreateMock };
    return { alertController, loadingController, modalController, toastController };
});

describe('notificationService tests', () => {

    beforeEach(() => {
        // creates a fresh pinia and make it active so it's automatically picked
        // up by any useStore() call without having to pass it to it:
        // `useStore(pinia)`
        setActivePinia(createPinia());
        vi.clearAllMocks();
    });

    it('should call alertController with non-empty header and message', async () => {
        const rootStore = useRootStore();
        const language = rootStore.language;
        const message = 'Test message';
        const header = 'Test header';

        await notificationService.showAlert(message, header);

        expect(alertController.create).toHaveBeenCalledWith({
            header: header,
            message: message,
            buttons: [STRINGS[language].labels.ok]
        });

        expect(mocks.presentMock).toHaveBeenCalled();
    });

    it('shows a top success toast that auto dismisses', async () => {
        await notificationService.showSuccessToast('Entry successfully uploaded.');

        expect(mocks.toastCreateMock).toHaveBeenCalledWith({
            message: 'Entry successfully uploaded.',
            position: 'top',
            color: 'success',
            duration: 2000
        });

        expect(mocks.presentMock).toHaveBeenCalled();
    });

    it('shows a sticky top error toast with a dismiss button', async () => {
        await notificationService.showErrorToast('Entry cannot be uploaded.');

        expect(mocks.toastCreateMock).toHaveBeenCalledWith({
            message: 'Entry cannot be uploaded.',
            position: 'top',
            color: 'danger',
            duration: 0,
            buttons: [{text: STRINGS.en.labels.dismiss, role: 'cancel'}]
        });

        expect(mocks.presentMock).toHaveBeenCalled();
    });

    it('should default header to error string if header is not provided', async () => {
        const rootStore = useRootStore();
        const language = rootStore.language;
        const message = 'Test message';

        await notificationService.showAlert(message);

        expect(alertController.create).toHaveBeenCalledWith({
            header: '',
            message: message,
            buttons: [STRINGS[language].labels.ok]
        });
        expect(mocks.presentMock).toHaveBeenCalled();
    });

    it('should convert message to string if it is not a string', async () => {
        const rootStore = useRootStore();
        const language = rootStore.language;
        const message = { key: 'value' };
        const header = 'Test header';

        await notificationService.showAlert(message, header);

        expect(alertController.create).toHaveBeenCalledWith({
            header: header,
            message: JSON.stringify(message),
            buttons: [STRINGS[language].labels.ok]
        });
        expect(mocks.presentMock).toHaveBeenCalled();
    });

    it('should convert message to string if null', async () => {
        const rootStore = useRootStore();
        const language = rootStore.language;
        const message = null;
        const header = 'Test header';

        await notificationService.showAlert(message, header);

        expect(alertController.create).toHaveBeenCalledWith({
            header: header,
            message: JSON.stringify(message),
            buttons: [STRINGS[language].labels.ok]
        });
        expect(mocks.presentMock).toHaveBeenCalled();
    });

    it('should create a dismiss alert with a learn more link and a custom dismiss label', async () => {
        const rootStore = useRootStore();
        const language = rootStore.language;
        const openSpy = vi.spyOn(window, 'open').mockImplementation(() => {});

        await notificationService.showDismissAlert(
            'Test message',
            'Test title',
            PARAMETERS.PROJECT_VERSION_DOCS_URL,
            STRINGS[language].labels.ok
        );

        expect(alertController.create).toHaveBeenCalledWith({
            header: 'Test title',
            message: 'Test message',
            buttons: [
                {
                    text: STRINGS[language].labels.learn_more,
                    handler: expect.any(Function)
                },
                {
                    text: STRINGS[language].labels.ok,
                    role: 'cancel'
                }
            ]
        });

        //pressing learn more opens the docs and keeps the alert open
        const learnMoreButton = alertController.create.mock.calls[0][0].buttons[0];
        expect(learnMoreButton.handler()).toBe(false);
        expect(openSpy).toHaveBeenCalledWith(PARAMETERS.PROJECT_VERSION_DOCS_URL, '_system', 'location=yes');
        expect(mocks.presentMock).toHaveBeenCalled();
    });

    it('should fall back to the dismiss label and skip the link when no url is given', async () => {
        const rootStore = useRootStore();
        const language = rootStore.language;

        await notificationService.showDismissAlert('Test message', 'Test title');

        expect(alertController.create).toHaveBeenCalledWith({
            header: 'Test title',
            message: 'Test message',
            buttons: [
                {
                    text: STRINGS[language].labels.dismiss,
                    role: 'cancel'
                }
            ]
        });
    });

    it('should settle a single confirm alert only from its buttons', async () => {
        const rootStore = useRootStore();
        rootStore.device.platform = PARAMETERS.ANDROID;

        const cancelled = notificationService.confirmSingle('Test confirmation message', 'Test title');

        //a dismissed alert runs no handler, so the caller's await would hang:
        //the answer must come from a button
        expect(alertController.create.mock.calls[0][0].backdropDismiss).toBe(false);
        alertController.create.mock.calls[0][0].buttons[0].handler();
        expect(await cancelled).toBe(false);

        const accepted = notificationService.confirmSingle('Test confirmation message', 'Test title');
        alertController.create.mock.calls[1][0].buttons[1].handler();
        expect(await accepted).toBe(true);
    });

    it('should create a confirm alert with dismiss and action buttons and call the action handler', async () => {
        const rootStore = useRootStore();
        const language = rootStore.language;
        const message = 'Test confirmation message';
        const title = 'Test title';
        const actionHandler = vi.fn();

        const promise = notificationService.confirmChoice(message, title, [
            {text: 'Action', handler: actionHandler}
        ]);
        const createdButtons = [...alertController.create.mock.calls[0][0].buttons];

        expect(createdButtons).toEqual([
            {
                text: STRINGS[language].labels.dismiss,
                role: 'cancel',
                handler: expect.any(Function)
            },
            {
                text: 'Action',
                handler: expect.any(Function)
            }
        ]);

        createdButtons[1].handler();
        const result = await promise;
        expect(result).toBe(true);
        expect(actionHandler).toHaveBeenCalledTimes(1);
        expect(mocks.presentMock).toHaveBeenCalled();
    });

    it('should resolve false and not call the action handler when dismissed', async () => {
        const message = 'Test confirmation message';
        const title = 'Test title';
        const actionHandler = vi.fn();

        const promise = notificationService.confirmChoice(message, title, [
            {text: 'Action', handler: actionHandler}
        ]);

        const dismissButton = alertController.create.mock.calls[0][0].buttons[0];
        dismissButton.handler();
        const resolved = await promise;

        expect(resolved).toBe(false);
        expect(actionHandler).not.toHaveBeenCalled();
    });

    it('should create a confirm alert with only the dismiss button if no action buttons are provided', async () => {
        const rootStore = useRootStore();
        const language = rootStore.language;
        const message = 'Test confirmation message';
        const title = 'Test title';

        const promise = notificationService.confirmChoice(message, title);

        const dismissButton = alertController.create.mock.calls[0][0].buttons[0];
        dismissButton.handler();
        await promise;

        expect(alertController.create).toHaveBeenCalledWith({
            header: title,
            message: message,
            backdropDismiss: false,
            buttons: [
                {
                    text: STRINGS[language].labels.dismiss,
                    role: 'cancel',
                    handler: expect.any(Function)
                }
            ]
        });
        expect(mocks.presentMock).toHaveBeenCalled();
    });

    it('should settle a multiple-choice confirm alert only from its buttons', async () => {
        const rootStore = useRootStore();
        const language = rootStore.language;
        rootStore.device.platform = PARAMETERS.ANDROID;

        const promise = notificationService.confirmMultiple(
            'Test confirmation message',
            'Test title',
            STRINGS[language].labels.save,
            STRINGS[language].labels.quit
        );

        //a dismissed alert runs no handler, so the caller's await would hang:
        //the choice must come from a button
        expect(alertController.create.mock.calls[0][0].backdropDismiss).toBe(false);

        alertController.create.mock.calls[0][0].buttons[2].handler();

        expect(await promise).toBe(PARAMETERS.ACTIONS.ENTRY_SAVE);
    });

    it('should propagate foreground service startup errors', async () => {
        const rootStore = useRootStore();
        rootStore.device.platform = PARAMETERS.ANDROID;
        const error = new Error('foreground service failed');
        mocks.startForegroundServiceMock.mockRejectedValueOnce(error);

        await expect(notificationService.startForegroundService()).rejects.toBe(error);
    });

    it('should propagate notification channel creation errors', async () => {
        const rootStore = useRootStore();
        rootStore.device.platform = PARAMETERS.ANDROID;
        const error = new Error('notification channel failed');
        mocks.createNotificationChannelMock.mockRejectedValueOnce(error);

        await expect(notificationService.startForegroundService()).rejects.toBe(error);
    });

    it('should propagate permission check errors', async () => {
        const rootStore = useRootStore();
        rootStore.device.platform = PARAMETERS.ANDROID;
        const error = new Error('permission check failed');
        mocks.checkPermissionsMock.mockRejectedValueOnce(error);

        await expect(notificationService.startForegroundService()).rejects.toBe(error);
    });

    it('should resolve after starting the foreground service', async () => {
        const rootStore = useRootStore();
        rootStore.device.platform = PARAMETERS.ANDROID;

        await expect(notificationService.startForegroundService()).resolves.toBe('granted');
    });

    it('should skip foreground service startup on non-Android platforms', async () => {
        const rootStore = useRootStore();
        rootStore.device.platform = 'ios';

        await expect(notificationService.startForegroundService()).resolves.toBeUndefined();
        expect(mocks.checkPermissionsMock).not.toHaveBeenCalled();
    });

    it('should stop the foreground service on Android', async () => {
        const rootStore = useRootStore();
        rootStore.device.platform = PARAMETERS.ANDROID;

        await expect(notificationService.stopForegroundService()).resolves.toBeUndefined();
        expect(mocks.stopForegroundServiceMock).toHaveBeenCalledTimes(1);
    });

    it('should skip foreground service shutdown on non-Android platforms', async () => {
        const rootStore = useRootStore();
        rootStore.device.platform = 'ios';

        await expect(notificationService.stopForegroundService()).resolves.toBeUndefined();
        expect(mocks.stopForegroundServiceMock).not.toHaveBeenCalled();
    });

    it('should request permissions when prompt and start the foreground service when granted', async () => {
        const rootStore = useRootStore();
        rootStore.device.platform = PARAMETERS.ANDROID;
        mocks.checkPermissionsMock.mockResolvedValueOnce({receive: 'prompt'});
        mocks.checkPermissionsMock.mockResolvedValueOnce({receive: 'granted'});

        await expect(notificationService.startForegroundService()).resolves.toBe('granted');

        expect(mocks.requestPermissionsMock).toHaveBeenCalledTimes(1);
        expect(mocks.startForegroundServiceMock).toHaveBeenCalledTimes(1);
    });

    it('should show the denied warning once and dismiss the spinner when denied', async () => {
        const rootStore = useRootStore();
        rootStore.device.platform = PARAMETERS.ANDROID;
        mocks.checkPermissionsMock.mockResolvedValue({receive: 'denied'});
        mocks.selectSettingMock.mockResolvedValue({rows: {length: 0, item: () => ({})}});
        const hideProgressDialogSpy = vi.spyOn(notificationService, 'hideProgressDialog');

        const promise = notificationService.startForegroundService();
        //wait until the denied flow has dismissed the spinner and created the alert
        //(hideProgressDialog(0) resolves on a macrotask, so poll instead of a single tick)
        await vi.waitFor(() => {
            expect(hideProgressDialogSpy).toHaveBeenCalledWith(0);
            expect(alertController.create).toHaveBeenCalled();
        });

        expect(mocks.requestPermissionsMock).toHaveBeenCalledTimes(1);

        //tap the Dismiss button to resolve the alert
        const buttons = alertController.create.mock.calls[0][0].buttons;
        buttons[0].handler();
        const choice = await promise;

        expect(choice).toBe('dismiss');
        expect(mocks.startForegroundServiceMock).not.toHaveBeenCalled();
        expect(mocks.presentMock).toHaveBeenCalled();
        expect(mocks.insertSettingMock).toHaveBeenCalledWith('notifications_permissions_denied_warning_shown', '1');
    });

    it('should not show the denied warning again once it has already been shown', async () => {
        const rootStore = useRootStore();
        rootStore.device.platform = PARAMETERS.ANDROID;
        mocks.checkPermissionsMock.mockResolvedValue({receive: 'denied'});
        mocks.selectSettingMock.mockResolvedValue({rows: {length: 1, item: () => ({value: '1'})}});

        await expect(notificationService.startForegroundService()).resolves.toBe('dismiss');

        expect(mocks.startForegroundServiceMock).not.toHaveBeenCalled();
        expect(alertController.create).not.toHaveBeenCalled();
        expect(mocks.insertSettingMock).not.toHaveBeenCalled();
    });

    it('should propagate alertController.create errors from showNotificationPermissionAlert', async () => {
        const error = new Error('create failed');
        alertController.create.mockRejectedValueOnce(error);

        await expect(notificationService.showNotificationPermissionAlert(PARAMETERS.NOTIFICATIONS_PERMISSIONS_DOCS_URL))
            .rejects.toBe(error);
    });

    it('should propagate alert.present errors from showNotificationPermissionAlert', async () => {
        const error = new Error('present failed');
        mocks.presentMock.mockRejectedValueOnce(error);

        await expect(notificationService.showNotificationPermissionAlert(PARAMETERS.NOTIFICATIONS_PERMISSIONS_DOCS_URL))
            .rejects.toBe(error);
    });

    it('should resolve startForegroundService with open_settings and skip capture when chosen', async () => {
        const rootStore = useRootStore();
        rootStore.device.platform = PARAMETERS.ANDROID;
        mocks.checkPermissionsMock.mockResolvedValue({receive: 'denied'});
        mocks.selectSettingMock.mockResolvedValue({rows: {length: 0, item: () => ({})}});

        const promise = notificationService.startForegroundService();
        await vi.waitFor(() => {
            expect(alertController.create).toHaveBeenCalled();
        });

        const buttons = alertController.create.mock.calls[0][0].buttons;
        buttons[2].handler(); // Open Settings

        await expect(promise).resolves.toBe('open_settings');
        //capture (Camera.getPhoto / scanner) is gated on fsChoice not being
        //'open_settings'/'learn_more'; confirming the foreground service was
        //never started proves the denied branch did not fall through
        expect(mocks.startForegroundServiceMock).not.toHaveBeenCalled();
        expect(mocks.nativeSettingsOpenMock).toHaveBeenCalled();
    });

    it('should resolve startForegroundService with learn_more and skip capture when chosen', async () => {
        const rootStore = useRootStore();
        rootStore.device.platform = PARAMETERS.ANDROID;
        mocks.checkPermissionsMock.mockResolvedValue({receive: 'denied'});
        mocks.selectSettingMock.mockResolvedValue({rows: {length: 0, item: () => ({})}});
        //jsdom does not implement window.open; stub it so the handler runs cleanly
        const openSpy = vi.spyOn(window, 'open').mockImplementation(() => {
        });

        const promise = notificationService.startForegroundService();
        await vi.waitFor(() => {
            expect(alertController.create).toHaveBeenCalled();
        });

        const buttons = alertController.create.mock.calls[0][0].buttons;
        buttons[1].handler(); // Learn More

        await expect(promise).resolves.toBe('learn_more');
        expect(mocks.startForegroundServiceMock).not.toHaveBeenCalled();
        expect(openSpy).toHaveBeenCalledWith(
            PARAMETERS.NOTIFICATIONS_PERMISSIONS_DOCS_URL,
            '_system',
            'location=yes'
        );

        openSpy.mockRestore();
    });

    it('should resolve startForegroundService with the chosen action when insertSetting rejects', async () => {
        const rootStore = useRootStore();
        rootStore.device.platform = PARAMETERS.ANDROID;
        mocks.checkPermissionsMock.mockResolvedValue({receive: 'denied'});
        mocks.selectSettingMock.mockResolvedValue({rows: {length: 0, item: () => ({})}});
        const error = new Error('insert failed');
        mocks.insertSettingMock.mockRejectedValueOnce(error);
        const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {
        });

        const promise = notificationService.startForegroundService();
        await vi.waitFor(() => {
            expect(alertController.create).toHaveBeenCalled();
        });

        const buttons = alertController.create.mock.calls[0][0].buttons;
        buttons[2].handler(); // Open Settings

        await expect(promise).resolves.toBe('open_settings');
        expect(mocks.insertSettingMock).toHaveBeenCalledWith('notifications_permissions_denied_warning_shown', '1');
        expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('Failed to persist notifications permissions warning'));

        consoleSpy.mockRestore();
    });

    it('should not propagate insertSetting rejection when the user picks learn_more', async () => {
        const rootStore = useRootStore();
        rootStore.device.platform = PARAMETERS.ANDROID;
        mocks.checkPermissionsMock.mockResolvedValue({receive: 'denied'});
        mocks.selectSettingMock.mockResolvedValue({rows: {length: 0, item: () => ({})}});
        mocks.insertSettingMock.mockRejectedValueOnce(new Error('insert failed'));
        vi.spyOn(console, 'log').mockImplementation(() => {
        });
        const openSpy = vi.spyOn(window, 'open').mockImplementation(() => {
        });

        const promise = notificationService.startForegroundService();
        await vi.waitFor(() => {
            expect(alertController.create).toHaveBeenCalled();
        });

        const buttons = alertController.create.mock.calls[0][0].buttons;
        buttons[1].handler(); // Learn More

        await expect(promise).resolves.toBe('learn_more');

        openSpy.mockRestore();
    });

    describe('dismissModalSafe', () => {
        it('dismisses the topmost modal forwarding args', async () => {
            await notificationService.dismissModalSafe(null, 'cancel');

            expect(mocks.modalDismissMock).toHaveBeenCalledWith(null, 'cancel');
        });

        it('swallows the overlay-does-not-exist string rejection', async () => {
            mocks.modalDismissMock.mockRejectedValueOnce('overlay does not exist');

            await expect(notificationService.dismissModalSafe()).resolves.toBeUndefined();
        });

        it('swallows the overlay-does-not-exist Error rejection', async () => {
            mocks.modalDismissMock.mockRejectedValueOnce(new Error('overlay does not exist'));

            await expect(notificationService.dismissModalSafe()).resolves.toBeUndefined();
        });

        it('rethrows any other dismiss error', async () => {
            const error = new Error('dismiss failed');
            mocks.modalDismissMock.mockRejectedValueOnce(error);

            await expect(notificationService.dismissModalSafe()).rejects.toBe(error);
        });
    });

    describe('hideProgressDialog with a stale dialog handle', () => {
        it('resolves without rejection when the dialog is already gone', async () => {
            const rootStore = useRootStore();
            rootStore.ec5LoadingDialog = {
                dismiss: vi.fn().mockRejectedValue('overlay does not exist')
            };

            await expect(notificationService.hideProgressDialog(0)).resolves.toBeUndefined();
        });

        it('resolves and logs any other dialog dismiss error', async () => {
            const rootStore = useRootStore();
            rootStore.ec5LoadingDialog = {
                dismiss: vi.fn().mockRejectedValue(new Error('dismiss failed'))
            };
            const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {
            });

            await expect(notificationService.hideProgressDialog(0)).resolves.toBeUndefined();
            expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('dialog dismiss failed'));

            consoleSpy.mockRestore();
        });
    });

    describe('showProgressDialog replacement', () => {
        function seedOldDialog() {
            const rootStore = useRootStore();
            const oldDialog = {
                present: vi.fn().mockResolvedValue(),
                dismiss: vi.fn().mockResolvedValue()
            };
            rootStore.ec5LoadingDialog = oldDialog;
            return { rootStore, oldDialog };
        }

        function mockNewDialog() {
            const newDialog = {
                present: vi.fn().mockResolvedValue(),
                dismiss: vi.fn().mockResolvedValue()
            };
            mocks.loadingCreateMock.mockResolvedValue(newDialog);
            return newDialog;
        }

        it('presents the new spinner before dismissing the old one', async () => {
            const { rootStore, oldDialog } = seedOldDialog();
            const newDialog = mockNewDialog();

            //explicit order markers: pinia stores state as reactive proxies,
            //so identity (toBe) can never hold for the held dialog object
            const order = [];
            newDialog.present.mockImplementation(() => {
                order.push('present-new');
            });
            oldDialog.dismiss.mockImplementation(() => {
                order.push('dismiss-old');
            });

            await notificationService.showProgressDialog('wait');

            //overlap, not gap: the replacement is up before the old one goes
            expect(order).toEqual(['present-new', 'dismiss-old']);
            expect(rootStore.ec5LoadingDialog).toStrictEqual(newDialog);
            expect(oldDialog.dismiss).toHaveBeenCalledTimes(1);
        });

        it('stores a fresh spinner when none exists', async () => {
            const rootStore = useRootStore();
            rootStore.ec5LoadingDialog = null;
            const newDialog = mockNewDialog();

            await notificationService.showProgressDialog('wait');

            expect(rootStore.ec5LoadingDialog).toStrictEqual(newDialog);
            expect(newDialog.present).toHaveBeenCalled();
        });

        it('forwards create failures instead of hanging', async () => {
            const { rootStore, oldDialog } = seedOldDialog();
            mocks.loadingCreateMock.mockRejectedValueOnce(new Error('overlay failed'));

            await expect(notificationService.showProgressDialog('wait')).rejects.toThrow('overlay failed');

            //failed replacement keeps the old spinner up instead of losing it
            expect(rootStore.ec5LoadingDialog).toStrictEqual(oldDialog);
            expect(oldDialog.dismiss).not.toHaveBeenCalled();
        });

        it('forwards present failures instead of hanging', async () => {
            const { rootStore, oldDialog } = seedOldDialog();
            const newDialog = mockNewDialog();
            newDialog.present.mockRejectedValueOnce(new Error('present failed'));

            await expect(notificationService.showProgressDialog('wait')).rejects.toThrow('present failed');

            //failed replacement keeps the old spinner up instead of losing it
            expect(rootStore.ec5LoadingDialog).toStrictEqual(oldDialog);
            expect(oldDialog.dismiss).not.toHaveBeenCalled();
        });

        it('swallows previous dialog dismiss failures and still resolves', async () => {
            const { rootStore, oldDialog } = seedOldDialog();
            const newDialog = mockNewDialog();
            oldDialog.dismiss.mockRejectedValueOnce(new Error('boom'));

            await notificationService.showProgressDialog('wait');

            expect(rootStore.ec5LoadingDialog).toStrictEqual(newDialog);
            expect(newDialog.present).toHaveBeenCalled();
            expect(oldDialog.dismiss).toHaveBeenCalledTimes(1);
        });
    });

    describe('native loader', () => {
        beforeEach(() => {
            mocks.isNativePlatformMock.mockReturnValue(true);
        });

        it('is not shown on web builds', async () => {
            mocks.isNativePlatformMock.mockReturnValue(false);

            await notificationService.showNativeLoader();
            await notificationService.hideNativeLoader();

            expect(mocks.nativeLoaderShowMock).not.toHaveBeenCalled();
            expect(mocks.nativeLoaderHideAllMock).not.toHaveBeenCalled();
        });

        it('shows a ring with at least 2 colours (the native SweepGradient crashes otherwise)', async () => {
            await notificationService.showNativeLoader();

            expect(mocks.nativeLoaderShowMock).toHaveBeenCalledTimes(1);
            const options = mocks.nativeLoaderShowMock.mock.calls[0][0];
            //the colours are rgba() strings because Android reads 8-digit hex
            //as #AARRGGBB while iOS reads it as #RRGGBBAA. The stops are
            //identical on purpose: the CSS crescent has no gradient, so the
            //native ring must be uniform too
            expect(options).toMatchObject({
                style: 'ring',
                placement: 'fullscreen',
                interactionMode: 'block',
                backgroundColor: 'rgba(0, 0, 0, 0)',
                reducedMotion: 'ignore'
            });
            //regression guard: Android's SweepGradient throws on 1 colour
            expect(Array.isArray(options.colors)).toBe(true);
            expect(options.colors.length).toBeGreaterThanOrEqual(2);
            expect(options.colors.every((color) => typeof color === 'string' && color.length > 0)).toBe(true);
            //no scrim: the overlay stays fully transparent
            expect(options.scrimColor).toBeUndefined();
            //size/thickness are hand-tuned visual knobs: only guard that they
            //stay sane numbers, so tuning them cannot break the suite
            expect(options.size).toBeGreaterThanOrEqual(16);
            expect(options.thickness).toBeGreaterThanOrEqual(1);
        });

        it('switches the ring to light greys on the dark theme', async () => {
            //themeService toggles body.theme-dark, the loader must follow it
            document.body.classList.add('theme-dark');

            await notificationService.showNativeLoader();

            expect(mocks.nativeLoaderShowMock.mock.calls[0][0].colors).toEqual(['#E6E6E6', '#E6E6E6']);

            document.body.classList.remove('theme-dark');
        });

        it('hides the loader only after the WebView has painted, without fade-out', async () => {
            //drive the frames deterministically: two paint waits, then the
            //settle wait builds a streak, sees one long frame (a heavy group
            //still working) and must reset it before counting short frames
            //again. The streak is nonzero before the long frame on purpose:
            //otherwise a missing reset would produce the same frame count.
            let rafCount = 0;
            const rafStub = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
                rafCount += 1;
                const now = rafCount <= 2
                    ? rafCount * 10
                    : rafCount === 3
                        ? 30
                        : rafCount === 4
                            ? 40
                            : rafCount === 5
                                ? 540
                                : 540 + (rafCount - 5) * 10;
                return setTimeout(() => callback(now), 0);
            });

            await notificationService.showNativeLoader();
            const promise = notificationService.hideNativeLoader();
            //the hide is deferred until the paint wait completes, not immediate
            expect(mocks.nativeLoaderHideAllMock).not.toHaveBeenCalled();

            await promise;

            //2 paint frames + 6 settle frames (baseline, short, long reset,
            //3 shorts). Deleting the settle wait would leave this at 2; not
            //resetting on the long frame would resolve earlier.
            expect(rafCount).toBe(8);
            expect(mocks.nativeLoaderHideAllMock).toHaveBeenCalledTimes(1);
            //no fade-out: the ring disappears the moment content is visible
            expect(mocks.nativeLoaderHideAllMock).toHaveBeenCalledWith({animated: false});

            rafStub.mockRestore();
        });

        it('settles on a stable 30 Hz cadence instead of waiting for the timeout', async () => {
            //a low-refresh WebView paints every ~33.3 ms: those frames must
            //still count toward the streak, or the ring always waits the
            //settle timeout out
            let rafCount = 0;
            const rafStub = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
                rafCount += 1;
                const now = rafCount <= 2
                    ? rafCount * 10
                    : 20 + (rafCount - 2) * 33.3;
                return setTimeout(() => callback(now), 0);
            });

            try {
                await notificationService.showNativeLoader();
                await notificationService.hideNativeLoader();

                //2 paint frames + 4 settle frames (baseline, then 3 frames 33.3 ms
                //apart): without the 30 Hz tolerance the streak never builds and
                //this runs to the timeout instead
                expect(rafCount).toBe(6);
                expect(mocks.nativeLoaderHideAllMock).toHaveBeenCalledTimes(1);
            } finally {
                rafStub.mockRestore();
            }
        });

        it('hides the loader when the WebView stops delivering frames', async () => {
            //hidden documents stop receiving rendering updates: the paint and
            //settle waits must not keep the ring up forever
            const rafStub = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 0);
            vi.useFakeTimers();
            try {
                const promise = notificationService.hideNativeLoader();
                await vi.advanceTimersByTimeAsync(PARAMETERS.NATIVE_LOADER_SETTLE_TIMEOUT + 99);
                expect(mocks.nativeLoaderHideAllMock).not.toHaveBeenCalled();

                await vi.advanceTimersByTimeAsync(1);
                await promise;

                expect(mocks.nativeLoaderHideAllMock).toHaveBeenCalledTimes(1);
            } finally {
                vi.useRealTimers();
                rafStub.mockRestore();
            }
        });

        it('reports a failed hide to Rollbar instead of only logging it', async () => {
            const rafStub = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
                return setTimeout(() => callback(performance.now()), 0);
            });
            mocks.nativeLoaderHideAllMock.mockRejectedValueOnce(new Error('bridge failed'));
            const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {
            });

            //a ring that cannot be removed is user visible: hiding must never
            //reject, and the bridge failure must reach Rollbar
            await expect(notificationService.hideNativeLoader()).resolves.toBeUndefined();

            expect(mocks.rollbarCriticalWithContextMock).toHaveBeenCalledWith(
                'nativeLoader: hide failed',
                expect.objectContaining({message: 'bridge failed'})
            );

            consoleSpy.mockRestore();
            rafStub.mockRestore();
        });

        it('resolves when the native show rejects (navigation must survive)', async () => {
            mocks.isNativePlatformMock.mockReturnValue(true);
            mocks.nativeLoaderShowMock.mockRejectedValueOnce(new Error('bridge failed'));
            const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {
            });

            //a rejected show must never leak a rejection into handleNext/
            //handlePrev: the question still mounts behind a missing ring
            await expect(notificationService.showNativeLoader()).resolves.toBeUndefined();

            //and the bridge failure must reach Rollbar: on a supported device
            //it is a defect, not a device limitation to swallow
            expect(mocks.rollbarCriticalWithContextMock).toHaveBeenCalledWith(
                'nativeLoader: show failed',
                expect.objectContaining({message: 'bridge failed'})
            );

            consoleSpy.mockRestore();
        });

        it('unblocks navigation when the native show stays pending', async () => {
            mocks.isNativePlatformMock.mockReturnValue(true);
            //the app backgrounding can latch the native show indefinitely
            mocks.nativeLoaderShowMock.mockReturnValue(new Promise(() => {
            }));

            //fake timers: the race timeout is what unblocks navigation, and a
            //wall-clock assertion is flaky on a loaded CI runner
            vi.useFakeTimers();
            try {
                let settled = false;
                const pending = notificationService.showNativeLoader().then(() => {
                    settled = true;
                });

                //navigation waits for the ring until the race timeout fires
                await vi.advanceTimersByTimeAsync(PARAMETERS.DELAY_LONG - 1);
                expect(settled).toBe(false);

                //and settles at DELAY_LONG without touching the ring
                await vi.advanceTimersByTimeAsync(1);
                await pending;
                expect(settled).toBe(true);
                expect(mocks.nativeLoaderHideAllMock).not.toHaveBeenCalled();
            } finally {
                vi.useRealTimers();
            }
        });

        it('hides a late-arriving ring when the loader was already dismissed', async () => {
            mocks.isNativePlatformMock.mockReturnValue(true);
            const rafStub = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
                return setTimeout(() => callback(performance.now()), 0);
            });
            let resolveShow;
            mocks.nativeLoaderShowMock.mockImplementation(() => new Promise((resolve) => {
                resolveShow = resolve;
            }));
            const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {
            });

            const showPromise = notificationService.showNativeLoader();
            //the question loads and the loader is dismissed before the native
            //show settles (e.g. the app was backgrounded during navigation)
            await notificationService.hideNativeLoader();
            resolveShow({id: 'late'});
            await showPromise;

            //the late-arriving ring is hidden immediately instead of
            //lingering over the already-loaded question
            expect(mocks.nativeLoaderHideAllMock).toHaveBeenCalledTimes(2);

            rafStub.mockRestore();
            consoleSpy.mockRestore();
        });

        it('keeps a ring visible when the native show settles during the settle wait', async () => {
            mocks.isNativePlatformMock.mockReturnValue(true);
            let resolveShow;
            mocks.nativeLoaderShowMock.mockImplementation(() => new Promise((resolve) => {
                resolveShow = resolve;
            }));
            //hold every frame so the settle wait stays pending until released
            const rafQueue = [];
            let rafNow = 0;
            const rafStub = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
                rafQueue.push(callback);
                return rafQueue.length;
            });
            const flushMicrotasks = async () => {
                await Promise.resolve();
                await Promise.resolve();
            };
            const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {
            });
            try {
                const showPromise = notificationService.showNativeLoader();
                const hidePromise = notificationService.hideNativeLoader();
                await flushMicrotasks();

                //the show settles while the hide is still waiting for frames:
                //not a late arrival, so the ring must stay up until the
                //settled hide dismisses it
                resolveShow({id: 'settling'});
                await flushMicrotasks();
                expect(mocks.nativeLoaderHideAllMock).not.toHaveBeenCalled();

                while (rafQueue.length) {
                    const callback = rafQueue.shift();
                    rafNow += 10;
                    callback(rafNow);
                    await flushMicrotasks();
                }
                await hidePromise;
                await showPromise;

                expect(mocks.nativeLoaderHideAllMock).toHaveBeenCalledTimes(1);
            } finally {
                rafStub.mockRestore();
                consoleSpy.mockRestore();
            }
        });

        it('does not hide the newer ring when an older hide finishes after a new show', async () => {
            mocks.isNativePlatformMock.mockReturnValue(true);
            //earlier tests replace the default implementation; start from a
            //show that settles immediately so neither navigation waits on the
            //race timeout
            mocks.nativeLoaderShowMock.mockResolvedValue({id: 'loader'});
            //hold every frame so each hide's settle wait stays pending until
            //its queued frames are released manually
            const rafQueue = [];
            let rafNow = 0;
            const rafStub = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
                rafQueue.push(callback);
                return rafQueue.length;
            });
            const drainFramesUntil = async (isDone) => {
                let guard = 0;
                while (!isDone() && guard < 30) {
                    const callback = rafQueue.shift();
                    if (callback) {
                        rafNow += 10;
                        callback(rafNow);
                    }
                    await flushPromises();
                    guard += 1;
                }
            };
            const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {
            });
            try {
                await notificationService.showNativeLoader();

                let firstHideDone = false;
                const firstHide = notificationService.hideNativeLoader().then(() => {
                    firstHideDone = true;
                });

                //a newer question shows a ring while the older hide is still
                //waiting for frames (e.g. the user navigated during a heavy
                //group's settle wait)
                await notificationService.showNativeLoader();

                await drainFramesUntil(() => firstHideDone);
                await firstHide;

                //the superseded hide must not dismiss the newer ring
                expect(firstHideDone).toBe(true);
                expect(mocks.nativeLoaderHideAllMock).not.toHaveBeenCalled();

                let secondHideDone = false;
                const secondHide = notificationService.hideNativeLoader().then(() => {
                    secondHideDone = true;
                });
                await drainFramesUntil(() => secondHideDone);
                await secondHide;

                //the newer generation still owns its dismissal
                expect(secondHideDone).toBe(true);
                expect(mocks.nativeLoaderHideAllMock).toHaveBeenCalledTimes(1);
                expect(mocks.nativeLoaderHideAllMock).toHaveBeenCalledWith({animated: false});
            } finally {
                rafStub.mockRestore();
                consoleSpy.mockRestore();
            }
        });
    });
});
