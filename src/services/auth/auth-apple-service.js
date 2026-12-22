import { STRINGS } from '@/config/strings';
import { jwtDecode } from 'jwt-decode';
import { useRootStore } from '@/stores/root-store';
import { PARAMETERS } from '@/config';
import { modalController } from '@ionic/vue';
import ModalConfirmPassword from '@/components/modals/ModalConfirmPassword.vue';
import ModalConfirmEmail from '@/components/modals/ModalConfirmEmail.vue';
import { notificationService } from '@/services/notification-service';
import { utilsService } from '@/services/utilities/utils-service';
import { errorsService } from '@/services/errors-service';
import { webService } from '@/services/web-service';
import { authLoginService } from '@/services/auth/auth-login-service';
import { modalsHandlerService } from '@/services/modals/modals-handler-service';

export const authAppleService = {
    //auth Apple user on iOS 13+
    async authAppleUser () {
        const rootStore = useRootStore();
        const language = rootStore.language;
        const account = {};
        let appleJwtToken;

        // Check if we have a connection
        const hasInternetConnection = await utilsService.hasInternetConnection();
        if (!hasInternetConnection) {
            await notificationService.showAlert(STRINGS[language].status_codes.ec5_118);
        } else {
            await notificationService.showProgressDialog(STRINGS[language].labels.sign_in + '...');

            const handleSignInError = function (error) {
                notificationService.hideProgressDialog();
                const userCancelled = error && (
                    error.code === 1001
                    || error.code === '1001'
                    || error.code === 1003
                    || error.code === '1003'
                );
                if (userCancelled) {
                    return;
                }
                console.error(error);
                console.log(JSON.stringify(error));
                // If we got no response, it was probably a cordova inappbrowser loaderror
                notificationService.showToast(STRINGS[language].status_codes.ec5_103);
            };

            try {
                window.cordova.plugins.SignInWithApple.signin(
                { requestedScopes: [0, 1] },
                async function (response) {
                    appleJwtToken = response.identityToken;

                    //fullName is the user object from the response, like we have on the web JS sign-in flow. Do not know if the plugin or Apple is not consistent with property names...
                    webService.authAppleUser(appleJwtToken, response.fullName).then(async function (response) {
                            await authLoginService.onAuthSuccess(response, language, rootStore);
                        },
                        async function (error) {
                            console.log(error);
                            //clashing accounts?
                            //error may be undefined on network failure (webService rejects with error.response)
                            const errorCode = errorsService.getWebErrorCode(error);
                            let credentials;
                            try {
                                credentials = jwtDecode(appleJwtToken);
                            } catch (error) {
                                console.log(error);
                                // hide all auth modals
                                await modalsHandlerService.dismissAll();
                                await notificationService.hideProgressDialog();
                                await errorsService.handleWebError(error);
                                return;
                            }

                            if (errorCode === 'ec5_384') {
                                //need to confirm email
                                account.code = null;
                                webService.getEmailConfirmationCode(credentials.email).then(async function () {
                                    await notificationService.hideProgressDialog();
                                    account.email = credentials.email;
                                    account.provider = PARAMETERS.PROVIDERS.APPLE;

                                    //show form to enter code
                                    modalsHandlerService.confirmEmail = await modalController.create({
                                        cssClass: 'modal-confirm-email',
                                        component: ModalConfirmEmail,
                                        showBackdrop: true,
                                        backdropDismiss: false,
                                        componentProps: {
                                            account
                                        }
                                    });

                                    modalsHandlerService.confirmEmail.onDidDismiss().then((response) => {
                                        console.log('is', response.data);
                                    });
                                    return modalsHandlerService.confirmEmail.present();
                                }, async function (error) {
                                    console.log(error);
                                    // hide all auth modals
                                    await modalsHandlerService.dismissAll();
                                    await notificationService.hideProgressDialog();
                                    await errorsService.handleWebError(error);
                                });
                            }

                            if (errorCode === 'ec5_390') {
                                //need to confirm the password
                                await notificationService.hideProgressDialog();
                                //show modal to enter password
                                modalsHandlerService.confirmPassword = await modalController.create({
                                    cssClass: 'modal-confirm-password',
                                    component: ModalConfirmPassword,
                                    showBackdrop: true,
                                    backdropDismiss: false,
                                    componentProps: {
                                        email: credentials.email
                                    }
                                });

                                modalsHandlerService.confirmPassword.onDidDismiss().then((response) => {
                                    console.log('is', response.data);
                                });
                                return modalsHandlerService.confirmPassword.present();
                            }

                            if (errorCode !== 'ec5_390' && errorCode !== 'ec5_384') {
                                // hide any modals
                                await modalsHandlerService.dismissAll();
                                await notificationService.hideProgressDialog();
                                await errorsService.handleWebError(error);
                            }
                        });
                },
                    handleSignInError
                );
            } catch (error) {
                handleSignInError(error);
            }
        }
    }
};
