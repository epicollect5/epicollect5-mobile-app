<template>
	<base-layout :title="projectName">

		<template #actions-start>
			<ion-menu-button></ion-menu-button>
		</template>

		<template #actions-end>
			<!-- imp: Added only as spacer to center project name -->
			<ion-button disabled>
				<ion-icon>
				</ion-icon>
			</ion-button>
			<!-- imp: End spacers ----------------------------------->
		</template>

		<template #subheader>
			<ion-toolbar
				color="dark"
				mode="md"
			>
				<ion-buttons slot="start">
					<ion-button @click="goBack()">
						<ion-icon
							slot="start"
							:icon="chevronBackOutline"
						>
						</ion-icon>
						{{ labels.back }}
					</ion-button>
				</ion-buttons>

			</ion-toolbar>
		</template>

		<template #content>

			<ion-grid class="ion-no-padding">
				<ion-row
					v-cloak
					v-show="areAllEntriesUploaded"
					class="animate__animated animate__fadeIn"
				>
					<ion-col class="subheader-success">
						<div class="ion-text-center">
							<p>
								<ion-icon :icon="checkmark"></ion-icon>
								{{ labels.all_entries_uploaded }}
							</p>
						</div>
					</ion-col>
				</ion-row>

				<ion-row v-if="state.totalEntries === 0">
					<ion-col class="ion-text-center subheader-default">
						<p>
							{{ labels.no_entries_found }}
						</p>
					</ion-col>
				</ion-row>

				<ion-row
					v-if="state.totalEntriesIncomplete > 0"
					class="subheader-error"
				>
					<ion-col>
						<div class="ion-text-center">
							<p>
								<ion-icon :icon="alertCircle"></ion-icon>
								{{ labels.incomplete_entries }}
							</p>
						</div>
					</ion-col>
				</ion-row>

				<ion-row
					v-if="state.totalEntries > 0 && state.hasErrors"
					class="ion-margin-top"
				>
					<ion-col
						size-xs="8"
						offset-xs="2"
						size-sm="6"
						offset-sm="3"
						size-md="4"
						offset-md="4"
						size-lg="4"
						offset-lg="4"
						class="ion-align-self-center"
					>
						<ion-button
							class="ion-text-nowrap"
							color="danger"
							expand="block"
							@click="goToEntriesErrors()"
						>
							{{ labels.check_entries }}
						</ion-button>
					</ion-col>
				</ion-row>

				<ion-row class="ion-margin-bottom ion-margin-top">
					<ion-col
						size-xs="8"
						offset-xs="2"
						size-sm="6"
						offset-sm="3"
						size-md="4"
						offset-md="4"
						size-lg="4"
						offset-lg="4"
						class="ion-align-self-center"
					>
						<ion-button
							class="ion-text-nowrap"
							:disabled="!state.canUploadData || state.isUploading"
							color="secondary"
							expand="block"
							@click="uploadData()"
						>
							<ion-icon
								slot="start"
								:icon="documentText"
							></ion-icon>
							{{ labels.upload_data }}
						</ion-button>
					</ion-col>
				</ion-row>

				<ion-row class="ion-margin-bottom">
					<ion-col
						size-xs="8"
						offset-xs="2"
						size-sm="6"
						offset-sm="3"
						size-md="4"
						offset-md="4"
						size-lg="4"
						offset-lg="4"
						class="ion-align-self-center"
					>
						<ion-button
							class="ion-text-nowrap"
							:disabled="state.photos.length === 0 || state.isUploading"
							color="secondary"
							expand="block"
							@click="uploadMedia(PARAMETERS.QUESTION_TYPES.PHOTO)"
						>
							<ion-icon
								slot="start"
								:icon="images"
							></ion-icon>
							{{ labels.upload_photos }}
						</ion-button>
					</ion-col>
				</ion-row>

				<ion-row class="ion-margin-bottom">
					<ion-col
						size-xs="8"
						offset-xs="2"
						size-sm="6"
						offset-sm="3"
						size-md="4"
						offset-md="4"
						size-lg="4"
						offset-lg="4"
						class="ion-align-self-center"
					>
						<ion-button
							class="ion-text-nowrap"
							:disabled="state.audios.length === 0 || state.isUploading"
							color="secondary"
							expand="block"
							@click="uploadMedia(PARAMETERS.QUESTION_TYPES.AUDIO)"
						>
							<ion-icon
								slot="start"
								:icon="musicalNotes"
							></ion-icon>
							{{ labels.upload_audios }}
						</ion-button>
					</ion-col>
				</ion-row>

				<ion-row class="ion-margin-bottom">
					<ion-col
						size-xs="8"
						offset-xs="2"
						size-sm="6"
						offset-sm="3"
						size-md="4"
						offset-md="4"
						size-lg="4"
						offset-lg="4"
						class="ion-align-self-center"
					>
						<ion-button
							class="ion-text-nowrap"
							:disabled="state.videos.length === 0 || state.isUploading"
							color="secondary"
							expand="block"
							@click="uploadMedia(PARAMETERS.QUESTION_TYPES.VIDEO)"
						>
							<ion-icon
								slot="start"
								:icon="videocam"
							></ion-icon>
							{{ labels.upload_videos }}
						</ion-button>
					</ion-col>
				</ion-row>

			</ion-grid>

		</template>

    <template #footer>
      <div>
        <ion-card>
          <ion-card-content class="ion-text-center">
            <p><strong>{{labels.upload_media_help_text}}</strong></p>
            <ion-button color="warning" @click="openUploadMediaDocs()">
              <ion-icon
                  slot="start"
                  :icon="openOutline"
              ></ion-icon>
              {{labels.learn_more}}
            </ion-button>
          </ion-card-content>
        </ion-card>
      </div>
    </template>
	</base-layout>
</template>

<script>
import {
	videocam,
	chevronBackOutline,
	checkmark,
	images,
	musicalNotes,
	alertCircle,
	documentText,
  openOutline
} from 'ionicons/icons';
import { reactive } from '@vue/reactivity';
import { STRINGS } from '@/config/strings';
import { useRootStore } from '@/stores/root-store';
import { useRouter } from 'vue-router';
import { projectModel } from '@/models/project-model.js';
import { PARAMETERS } from '@/config';
import { computed } from '@vue/runtime-core';
import ModalProgressTransfer from '@/components/modals/ModalProgressTransfer';
import { modalController } from '@ionic/vue';
import { updateProject } from '@/use/project/update-project';
import { showModalLogin } from '@/use/auth/show-modal-login';
import { useBackButton } from '@ionic/vue';
import { databaseSelectService } from '@/services/database/database-select-service';
import { notificationService } from '@/services/notification-service';
import { utilsService } from '@/services/utilities/utils-service';
import { errorsService } from '@/services/errors-service';
import { mediaService } from '@/services/entry/media-service';
import { uploadMediaService } from '@/services/upload-media-service';
import { uploadDataService } from '@/services/upload-data-service';
import { keepAwakeService } from '@/services/keep-awake-service';
import { logout } from '@/use/auth/logout';

export default {
	setup() {
		const rootStore = useRootStore();
		const language = rootStore.language;
		const labels = STRINGS[language].labels;

		const router = useRouter();
		const state = reactive({
			totalEntriesIncomplete: 0,
			totalEntriesUnsynced: 0,
			totalEntriesWithErrors: 0,
			totalEntries: 0,
			photos: [],
			videos: [],
			audios: [],
			hasErrors: false,
			canUploadData: false,
			isUploading: false
		});

		//Check if we have any media to upload
		function _checkMedia() {
			return new Promise((resolve) => {
				(async function () {
					const response = await mediaService.getProjectStoredMedia({
						project_ref: projectModel.getProjectRef(),
						synced: 0,
						entry_uuid: null
					});

					if (response.photos.length > 0) {
						state.photos = response.photos;
					}
					if (response.videos.length > 0) {
						state.videos = response.videos;
					}
					if (response.audios.length > 0) {
						state.audios = response.audios;
					}
					resolve();
				})();
			});
		}

		//Check if we have any unsynced data to upload
		function _checkData() {
			const projectRef = projectModel.getProjectRef();

			return new Promise((resolve) => {
				(async function () {
					const result = await databaseSelectService.countUnsyncedEntries(projectRef);

					state.totalEntries = result.rows.item(0).total_number_of_entries;
					state.totalEntriesUnsynced = result.rows.item(0).total_number_of_entries_unsynced;
					state.totalEntriesWithErrors = result.rows.item(0).total_number_of_entries_with_errors;
					state.totalEntriesIncomplete = result.rows.item(0).total_number_of_incomplete_entries;

					console.log('totalEntriesUnsynced: ' + state.totalEntriesUnsynced);
					console.log('totalEntriesWithErrors: ', state.totalEntriesWithErrors);

					// If we only have entries to upload, with no errors
					if (state.totalEntriesUnsynced > 0 && state.totalEntriesWithErrors === 0) {
						state.canUploadData = true;
						if (state.totalEntriesWithErrors > 0) {
							state.hasErrors = true;
						}
						resolve();
					} else {
						state.canUploadData = false;
						if (state.totalEntriesWithErrors > 0) {
							state.hasErrors = true;
							resolve();
						} else {
							// If we have no unsynced data, check if we have any media unsynced
							await _checkMedia();
							resolve();
						}
					}
				})();
			});
		}

		async function _showModalProgressTransfer(header, total) {
			rootStore.progressTransfer = { total, done: 0 };
			const modal = await modalController.create({
				cssClass: 'modal-progress-transfer',
				component: ModalProgressTransfer,
				showBackdrop: true,
				backdropDismiss: false,
				componentProps: {
					header
				}
			});
			return modal.present();
		}

		async function _handleGeneralError(error) {
			//release the keep-screen-on lock: this is the single cleanup point for
			//every upload failure path
			await keepAwakeService.releaseTransferLock();
			const projectOutdatedErrors = PARAMETERS.PROJECT_OUTDATED_ERROR_CODES;
			const authErrors = PARAMETERS.AUTH_ERROR_CODES;
			// Check the state of the data/media left to upload
			await _checkData();
			//dismiss the upload modal
			await notificationService.dismissModalSafe();
			state.isUploading = false;

			// Check if we have a project out of date error
			if (projectOutdatedErrors.indexOf(error?.data?.errors[0]?.code) >= 0) {
				//updateProject owns the confirm prompt, the updater modal and the
				//navigation lock: it reports its own errors to the user, so a rejection
				//here would only escape through the fire-and-forget upload chain unobserved.
				//Declining the prompt only dismisses it, with no further warning.
				await updateProject().catch((updateError) => {
					console.error('Project update failed', updateError);
				});
			} else if (authErrors.indexOf(error?.data?.errors[0]?.code) >= 0) {
				// Check if we have an auth error
				//if error code is ec5_78 it means the user is logged in but has no role in the requested project
				if (error.data.errors[0].code !== 'ec5_78') {
					const confirmed = await notificationService.confirmSingle(
						STRINGS[rootStore.language].status_codes[error.data.errors[0].code]
					);

					if (confirmed) {
						//the user is not logged in or token expired,
						// clear token and send to login page
						//drop any stale post-login callback (e.g. a deferred addProject
						//from the projects search): the upload login must not fire it,
						//it would wipe the active model on UNIQUE failure and crash upload
						rootStore.afterUserIsLoggedIn = { callback: null, params: null };
						await logout();
						showModalLogin();
					}
				} else {
					await errorsService.handleWebError(error);
				}
			} else {
				// Other error
				await errorsService.handleWebError(error);
			}
		}

		const methods = {
			/**
			 * Upload all entry data
			 * Start with top level parent forms and their branches,
			 * Then move on to related children, child branches and repeat
			 */
			async uploadData() {
				//upload already in progress -> bail out
				if (state.isUploading) {
					return false;
				}
				state.isUploading = true;
				//no internet connection -> bail out
				const hasInternetConnection = await utilsService.hasInternetConnection();
				if (!hasInternetConnection) {
					state.isUploading = false;
					await notificationService.showAlert(STRINGS[language].labels.connect_to_internet_to_upload);
					return false;
				}
				//no entries to upload -> bail out
				if (state.totalEntriesUnsynced === 0) {
					state.isUploading = false;
					notificationService.showToast(STRINGS[language].status_codes.ec5_119);
					return false;
				}
				// If we have entries to upload, upload
				if (state.totalEntriesUnsynced > 0) {
					rootStore.attemptedUploadOrErrorFix = true;
					await _showModalProgressTransfer(labels.uploading_entries, state.totalEntriesUnsynced);

					await keepAwakeService.acquireTransferLock();
					uploadDataService.execute(state.totalEntriesUnsynced).then(
						async function (hasEntriesUploadErrors) {
							await keepAwakeService.releaseTransferLock();
							// Check the state of the data/media left to upload
							await _checkData();
							// Finished!
							//dismiss the upload modal
							await notificationService.dismissModalSafe();
							state.isUploading = false;
							state.hasErrors = hasEntriesUploadErrors;

							// If we have any errors
							if (state.hasErrors || state.totalEntriesWithErrors > 0) {
								//some entries have errors (uniqueness, required, etc.)
								await notificationService.showAlert(STRINGS[language].status_codes.ec5_125);
							} else if (state.totalEntriesIncomplete > 0) {
								//Some entries are incomplete
								await notificationService.showAlert(STRINGS[language].status_codes.ec5_139);
							} else {
								//All entries were successfully uploaded
								notificationService.showToast(STRINGS[language].status_codes.ec5_120);
							}
						},
						async function (error) {
							console.log('Show stopping error hit');
							await _handleGeneralError(error);
						}
					);
				}
			},
			async uploadMedia(type) {
				//upload already in progress -> bail out
				if (state.isUploading) {
					return false;
				}
				state.isUploading = true;
				const mediaCount = state[type + 's'].length;
				let header = labels.uploading_entries;
				//no internet connection -> bail out
				const hasInternetConnection = await utilsService.hasInternetConnection();
				if (!hasInternetConnection) {
					state.isUploading = false;
					await notificationService.showAlert(STRINGS[language].labels.connect_to_internet_to_upload);
					return false;
				}
				//no media files to upload -> bail out
				if (mediaCount === 0) {
					state.isUploading = false;
					notificationService.showToast(STRINGS[language].status_codes.ec5_119);
					return false;
				}

				//set header for progress modal
				switch (type) {
					case PARAMETERS.QUESTION_TYPES.AUDIO:
						header = labels.uploading_audios;
						break;
					case PARAMETERS.QUESTION_TYPES.VIDEO:
						header = labels.uploading_videos;
						break;
					default:
						// Default to 'photo' type
						header = labels.uploading_photos;
				}
				await _showModalProgressTransfer(header, mediaCount);

				await keepAwakeService.acquireTransferLock();
				uploadMediaService.execute(state[type + 's'], mediaCount, 0).then(
					async function (errors) {
						await keepAwakeService.releaseTransferLock();
						console.log('We have media errors:', JSON.stringify(errors));
						// Check the state of the data/media left to upload
						await _checkData();
						// Finished!
						//dismiss the upload modal
						await notificationService.dismissModalSafe();
						state.isUploading = false;
						state.hasErrors = errors;

						if (state.hasErrors) {
							//some errors occurred
							await notificationService.showAlert(STRINGS[language].status_codes.ec5_125);
						} else {
							// If all media files were successfully uploaded
							notificationService.showToast(STRINGS[language].status_codes.ec5_120);
						}
					},
					(error) => {
						_handleGeneralError(error);
					}
				);
			},
			goBack() {
				//ignore the toolbar back button while an upload or a project update is in flight
				if (state.isUploading || rootStore.isProjectUpdating) {
					return;
				}
				//refresh Entries page only when an upload was attempted
				if (rootStore.attemptedUploadOrErrorFix) {
					rootStore.attemptedUploadOrErrorFix = false;
					//the snapshot is taken on the entries page but the upload page
					//can be reached from others (drawer, entry view, errors): it can
					//describe a project left or deleted since, so the loaded project
					//always wins over its project ref
					rootStore.routeParams = {
						...rootStore.routeParamsEntries,
						projectRef: projectModel.getProjectRef()
					};

					router.replace({
						name: PARAMETERS.ROUTES.ENTRIES,
						query: {
							refreshEntries: true,
							timestamp: Date.now()
						}
					});
				} else {
					//go back
					router.replace({
						name: rootStore.nextRoute,
						query: { ...rootStore.routeParams }
					});
				}
			},
			goToEntriesErrors() {
				//ignore the toolbar errors button while an upload or a project update is in flight
				if (state.isUploading || rootStore.isProjectUpdating) {
					return;
				}
				//let's set a flag to refresh entries when user get back,
				//just in case some entry got deleted or edited
				rootStore.attemptedUploadOrErrorFix = true;
				router.replace({
					name: PARAMETERS.ROUTES.ENTRIES_ERRORS,
					query: {
						refreshEntriesErrors: true,
						timestamp: Date.now()
					}
				});
			},
      openUploadMediaDocs(){
        window.open(PARAMETERS.UPLOAD_MEDIA_DOCS_URL, '_system', 'location=yes');
      }
		};

		const computedScope = {
			projectName: utilsService.getProjectNameMarkup(),
			areAllEntriesUploaded: computed(() => {
				return (
					state.totalEntriesIncomplete === 0 &&
					state.totalEntries > 0 &&
					!state.canUploadData &&
					!state.hasErrors &&
					state.photos.length === 0 &&
					state.videos.length === 0 &&
					state.audios.length === 0 &&
					!state.isUploading
				);
			})
		};

		_checkData();

		//back with back button (Android)
		useBackButton(10, () => {
			console.log(window.history);
			//loader overlay blocks taps but the hardware back button still fires,
			//and leaving would destroy the model under the pending update continuation
			if (state.isUploading || rootStore.isProjectUpdating) {
				return false;
			}
			methods.goBack();
		});

		return {
			labels,
			PARAMETERS,
			...methods,
			...computedScope,
			state,
			//icons
			videocam,
			chevronBackOutline,
			checkmark,
			images,
			musicalNotes,
			alertCircle,
			documentText,
      openOutline
		};
	}
};
</script>

<style src="@/theme/pages/EntriesUpload.scss" lang="scss"></style>
