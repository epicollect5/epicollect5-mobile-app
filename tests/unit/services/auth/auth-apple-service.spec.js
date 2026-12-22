import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import flushPromises from 'flush-promises';
import { authAppleService } from '@/services/auth/auth-apple-service';
import { useRootStore } from '@/stores/root-store';
import { utilsService } from '@/services/utilities/utils-service';
import { webService } from '@/services/web-service';
import { notificationService } from '@/services/notification-service';
import { errorsService } from '@/services/errors-service';
import { modalsHandlerService } from '@/services/modals/modals-handler-service';
import { modalController } from '@ionic/vue';
import { jwtDecode } from 'jwt-decode';

vi.mock('@/services/utilities/utils-service', () => ({
    utilsService: {
        hasInternetConnection: vi.fn()
    }
}));

vi.mock('@/services/web-service', () => ({
    webService: {
        authAppleUser: vi.fn(),
        getEmailConfirmationCode: vi.fn()
    }
}));

vi.mock('@/services/notification-service', () => ({
    notificationService: {
        showAlert: vi.fn(),
        showProgressDialog: vi.fn(),
        hideProgressDialog: vi.fn(),
        showToast: vi.fn()
    }
}));

vi.mock('@/services/auth/auth-login-service', () => ({
    authLoginService: {
        onAuthSuccess: vi.fn()
    }
}));

vi.mock('@/services/modals/modals-handler-service', () => ({
    modalsHandlerService: {
        confirmEmail: null,
        confirmPassword: null,
        dismissAll: vi.fn()
    }
}));

vi.mock('@ionic/vue', () => ({
    modalController: {
        create: vi.fn(),
        dismiss: vi.fn()
    }
}));

vi.mock('jwt-decode', () => ({
    jwtDecode: vi.fn(() => ({ email: 'test@example.com' }))
}));

vi.mock('@/config/strings', () => ({
    STRINGS: {
        en: {
            status_codes: {
                ec5_103: 'Unknown error',
                ec5_116: 'Something went wrong',
                ec5_118: 'No Internet'
            },
            labels: {
                sign_in: 'Sign In',
                error: 'Error'
            }
        }
    }
}));

describe('authAppleService', () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        vi.clearAllMocks();

        const rootStore = useRootStore();
        rootStore.language = 'en';

        utilsService.hasInternetConnection.mockResolvedValue(true);
        notificationService.showProgressDialog.mockResolvedValue();
        notificationService.hideProgressDialog.mockResolvedValue();
        notificationService.showAlert.mockResolvedValue();
        modalsHandlerService.dismissAll.mockResolvedValue();
        webService.getEmailConfirmationCode.mockResolvedValue();

        vi.spyOn(errorsService, 'handleWebError').mockResolvedValue('Something went wrong');

        window.cordova = {
            plugins: {
                SignInWithApple: {
                    signin: vi.fn((options, success) => {
                        success({ identityToken: 'fake.jwt.token', fullName: {} });
                    })
                }
            }
        };
    });

    async function runAuthFlow() {
        await authAppleService.authAppleUser();
        await flushPromises();
        await flushPromises();
        await flushPromises();
    }

    it('shows the progress dialog before opening native Apple sign in', async () => {
        window.cordova.plugins.SignInWithApple.signin.mockImplementation(() => {
            expect(notificationService.showProgressDialog).toHaveBeenCalledWith('Sign In...');
        });

        await authAppleService.authAppleUser();

        expect(window.cordova.plugins.SignInWithApple.signin).toHaveBeenCalledOnce();
    });

    it('does not show a progress dialog when there is no connection', async () => {
        utilsService.hasInternetConnection.mockResolvedValue(false);

        await authAppleService.authAppleUser();

        expect(notificationService.showAlert).toHaveBeenCalledWith('No Internet');
        expect(notificationService.showProgressDialog).not.toHaveBeenCalled();
        expect(window.cordova.plugins.SignInWithApple.signin).not.toHaveBeenCalled();
    });

    it('hides the progress dialog when native Apple sign in fails', async () => {
        window.cordova.plugins.SignInWithApple.signin.mockImplementation((options, success, failure) => {
            failure({ message: 'Apple sign in failed' });
        });

        await authAppleService.authAppleUser();

        expect(notificationService.hideProgressDialog).toHaveBeenCalled();
        expect(notificationService.showToast).toHaveBeenCalledWith('Unknown error');
    });

    it('does not show a toast when the user cancels native Apple sign in', async () => {
        for (const code of [1001, '1001', 1003, '1003']) {
            vi.clearAllMocks();
            utilsService.hasInternetConnection.mockResolvedValue(true);
            notificationService.showProgressDialog.mockResolvedValue();
            window.cordova.plugins.SignInWithApple.signin.mockImplementation((options, success, failure) => {
                failure({code});
            });

            await authAppleService.authAppleUser();

            expect(notificationService.hideProgressDialog).toHaveBeenCalled();
            expect(notificationService.showToast).not.toHaveBeenCalled();
        }
    });

    it('hides the progress dialog when the native Apple plugin throws', async () => {
        window.cordova.plugins.SignInWithApple.signin.mockImplementation(() => {
            throw new Error('Apple plugin unavailable');
        });

        await expect(authAppleService.authAppleUser()).resolves.toBeUndefined();

        expect(notificationService.hideProgressDialog).toHaveBeenCalled();
        expect(notificationService.showToast).toHaveBeenCalledWith('Unknown error');
    });

    it('does not throw and calls handleWebError when the server error is undefined (network failure)', async () => {
        webService.authAppleUser.mockRejectedValue(undefined);

        await expect(runAuthFlow()).resolves.toBeUndefined();
        expect(errorsService.handleWebError).toHaveBeenCalledWith(undefined);
        expect(modalsHandlerService.dismissAll).toHaveBeenCalled();
        expect(notificationService.hideProgressDialog).toHaveBeenCalled();
    });

    it('does not throw for null, empty and status-only errors', async () => {
        const cases = [null, {}, { status: 0 }, { data: null }];
        for (const error of cases) {
            vi.clearAllMocks();
            utilsService.hasInternetConnection.mockResolvedValue(true);
            notificationService.showProgressDialog.mockResolvedValue();
            notificationService.hideProgressDialog.mockResolvedValue();
            modalsHandlerService.dismissAll.mockResolvedValue();
            vi.spyOn(errorsService, 'handleWebError').mockResolvedValue('Something went wrong');
            webService.authAppleUser.mockRejectedValue(error);
            window.cordova.plugins.SignInWithApple.signin.mockImplementation((options, success) => {
                success({ identityToken: 'fake.jwt.token', fullName: {} });
            });

            await expect(runAuthFlow()).resolves.toBeUndefined();
            expect(errorsService.handleWebError).toHaveBeenCalledWith(error);
        }
    });

    it('routes ec5_384 to the confirm-email modal', async () => {
        webService.authAppleUser.mockRejectedValue({ data: { errors: [{ code: 'ec5_384' }] } });
        const modal = { present: vi.fn().mockResolvedValue(), onDidDismiss: vi.fn().mockReturnValue(Promise.resolve({ data: null })) };
        modalController.create.mockResolvedValue(modal);

        await runAuthFlow();
        await flushPromises();

        expect(jwtDecode).toHaveBeenCalled();
        expect(modalController.create).toHaveBeenCalled();
        expect(notificationService.hideProgressDialog).toHaveBeenCalled();
        expect(errorsService.handleWebError).not.toHaveBeenCalled();
    });

    it('hides the progress dialog when requesting the email confirmation code fails', async () => {
        const error = { data: { errors: [{ code: 'ec5_384' }] } };
        webService.authAppleUser.mockRejectedValue(error);
        webService.getEmailConfirmationCode.mockRejectedValue(error);

        await runAuthFlow();

        expect(modalsHandlerService.dismissAll).toHaveBeenCalled();
        expect(notificationService.hideProgressDialog).toHaveBeenCalled();
        expect(errorsService.handleWebError).toHaveBeenCalledWith(error);
    });

    it('routes ec5_390 to the confirm-password modal', async () => {
        webService.authAppleUser.mockRejectedValue({ data: { errors: [{ code: 'ec5_390' }] } });
        const modal = { present: vi.fn().mockResolvedValue(), onDidDismiss: vi.fn().mockReturnValue(Promise.resolve({ data: null })) };
        modalController.create.mockResolvedValue(modal);

        await runAuthFlow();

        expect(modalController.create).toHaveBeenCalled();
        expect(notificationService.hideProgressDialog).toHaveBeenCalled();
        expect(errorsService.handleWebError).not.toHaveBeenCalled();
    });

    it('hides the progress dialog when the Apple identity token cannot be decoded', async () => {
        webService.authAppleUser.mockRejectedValue(new Error('Invalid token'));
        jwtDecode.mockImplementationOnce(() => {
            throw new Error('Invalid token');
        });

        await runAuthFlow();

        expect(modalsHandlerService.dismissAll).toHaveBeenCalled();
        expect(notificationService.hideProgressDialog).toHaveBeenCalled();
    });
});
