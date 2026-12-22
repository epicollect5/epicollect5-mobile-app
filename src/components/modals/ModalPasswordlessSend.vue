<template>
	<header-modal @on-dismiss="dismiss()"></header-modal>
	<ion-content>
		<ion-toolbar color="dark">
			<ion-title class="ion-text-center">{{ labels.login_with_email }}</ion-title>
		</ion-toolbar>

		<ion-card class="login-passwordless">
			<ion-card-content class="ion-no-padding">
				<ion-grid>
					<ion-row>
						<ion-col>
							<form>
								<ion-item lines="full">
									<ion-input
										type="email"
										inputmode="email"
										:placeholder="labels.email"
										required="true"
										v-model.trim="state.authPasswordlessCredentials.email"
									></ion-input>
								</ion-item>
								<ion-item lines="none">
									<div class="center-item-content-wrapper">
										<ion-label>
											<small>{{ labels.passwordless_teaser }}</small>
										</ion-label>
									</div>
								</ion-item>
								<ion-item
									lines="none"
									class="passwordless-send-item"
								>
									<div
										class="ion-padding-top ion-padding-bottom"
										slot="end"
									>
										<ion-button
											class="passwordless-send-btn ion-text-nowrap"
											mode="md"
											size="default"
											color="secondary"
											:disabled="isSendDisabled"
											@click="requestPasswordlessCode()"
										>
											<ion-icon slot="start" :icon="send"></ion-icon>
											{{ labels.send }}
										</ion-button>
									</div>
								</ion-item>
							</form>
						</ion-col>
					</ion-row>
				</ion-grid>
			</ion-card-content>
		</ion-card>
	</ion-content>
	<ion-footer>
	</ion-footer>
</template>

<script>
import { modalController } from '@ionic/vue';
import { reactive } from '@vue/reactivity';
import { send } from 'ionicons/icons';
import { STRINGS } from '@/config/strings';
import { useRootStore } from '@/stores/root-store';
import { computed, readonly } from 'vue';
import ModalPasswordlessLogin from '@/components/modals/ModalPasswordlessLogin.vue';
import HeaderModal from '@/components/modals/HeaderModal.vue';
import { notificationService } from '@/services/notification-service';
import { authPasswordlessService } from '@/services/auth/auth-passwordless-service';
import { modalsHandlerService } from '@/services/modals/modals-handler-service';

export default {
	components: {
		HeaderModal
	},
	setup(props) {
		const rootStore = useRootStore();
		const language = rootStore.language;
		const labels = STRINGS[language].labels;
		const state = reactive({
			account: {
				email: '',
				provider: null,
				code: null
			},
			// Available auth methods
			authMethods: [],
			// Auth method specific ids ie google CLIENT_ID
			authPasswordlessCredentials: {
				email: ''
			},
			//true while the code request is in flight: a second tap would send
			//another code and open a second code modal, untracked by the slot
			isRequestingCode: false
		});
		const scope = {};
		const methods = {
			dismiss() {
				//the tracked reference can be gone (e.g. cleared by dismissAll
				//while this instance was still open): fall back to dismissing the
				//topmost overlay instead of throwing on null
				const passwordlessSend = modalsHandlerService.passwordlessSend;
				return passwordlessSend ? passwordlessSend.dismiss() : modalController.dismiss();
			},
			async requestPasswordlessCode() {
				//one request at a time: the send button is disabled while pending,
				//this also covers a second tap landing in the same tick
				if (state.isRequestingCode) {
					return;
				}
				state.isRequestingCode = true;
				try {
					const email = readonly(state.authPasswordlessCredentials.email);
					await authPasswordlessService.getCode(email).then(
						async () => {
							//open modal to enter code
							modalsHandlerService.passwordlessLogin = await modalController.create({
								cssClass: 'modal-passwordless-login',
								component: ModalPasswordlessLogin,
								showBackdrop: true,
								backdropDismiss: false,
								componentProps: {
									email: state.authPasswordlessCredentials.email
								}
							});

							modalsHandlerService.passwordlessLogin.onDidDismiss().then(async (response) => {
								console.log('is', response.data);
								//when user is logged in, close all modals
								if (response?.data?.closeAllModals) {
									//todo:
									await modalController.dismiss({ closeAllModals: true });
								}
							});
							modalsHandlerService.passwordlessLogin.present();
						},
						(errorCode) => {
							//show error to user
							notificationService.showAlert(STRINGS[language].status_codes[errorCode]);
						}
					);
				} finally {
					state.isRequestingCode = false;
				}
			}
		};
		const computedScope = {
			isSendDisabled: computed(() => {
				return state.authPasswordlessCredentials.email === '' || state.isRequestingCode;
			})
		};
		return {
			labels,
			state,
			...methods,
			...computedScope,
			//icons
			send
		};
	}
};
</script>

<style src="@/theme/components/modals/ModalPasswordlessSend.scss" lang="scss"></style>
