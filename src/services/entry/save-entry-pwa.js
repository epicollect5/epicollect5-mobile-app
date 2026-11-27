import {notificationService} from '@/services/notification-service';
import {errorsService} from '@/services/errors-service';
import {questionCommonService} from '@/services/entry/question-common-service';
import {useRootStore} from '@/stores/root-store';
import {PARAMETERS} from '@/config';
import {STRINGS} from '@/config/strings';
import {projectModel} from '@/models/project-model.js';
import {utilsService} from '@/services/utilities/utils-service';

export async function saveEntryPWA(state, quit) {
    const rootStore = useRootStore();
    const language = rootStore.language;
    const labels = STRINGS[language].labels;

    //bail out before any upload on a dropped connection: the save fires
    //several requests in sequence (hierarchy entry, then each queued branch)
    //and a dead connection rejects them with no server error shape to show
    if (!(await utilsService.hasInternetConnection())) {
        await notificationService.showAlert(STRINGS[language].status_codes.ec5_135, labels.error);
        return false;
    }

    function showEntrySavedSuccessScreen(response) {
        state.entrySavedPWA = true;
        state.entryFailedPWA = false;
        state.showSave = false;
        state.showSaved = true;
        state.disablePrevious = true;
        state.disableNext = true;
        //the server response carries the message (the PWA is english only,
        //no lookup needed): a transient top confirmation while the saved
        //screen takes over below
        notificationService.showSuccessToast(response.data.data.title);
        notificationService.hideProgressDialog();
    }

    //if the project has media to upload, warn about it in the progress dialog

    //the media object seeds a filenamePWA bucket for every media input of the
    //form even when unanswered (mediaService.getEntryStoredMediaPWA), so key
    //count says nothing: only a cached file counts, as files are uploaded at
    //pick time and stored ones are already saved
    function hasMediaFiles(media) {
        return Object.values(media).some((inputMedia) => {
            return Object.values(inputMedia).some((mediaFile) => {
                return mediaFile.filenamePWA.cached !== '';
            });
        });
    }

    const media = rootStore.entriesAddScope.entryService.entry?.media ?? {};
    if (hasMediaFiles(media)) {
        await notificationService.showProgressDialog(
            labels.saving_with_encoding,
            labels.wait
            );
    }
    else {
        await notificationService.showProgressDialog(
            labels.wait,
            labels.saving);
    }

    rootStore.entriesAddScope.entryService.allowSave = true;
    state.action = rootStore.entriesAddScope.entryService.action;

    try {
        const response = await rootStore.entriesAddScope.entryService.saveEntryPWA();
        //if a branch, go back to branch question and update branches list
        if (rootStore.entriesAddScope.entryService.type === PARAMETERS.BRANCH_ENTRY) {
            //if dealing with a remote branch entry, just show the success screen
            if (rootStore.branchEditType === PARAMETERS.PWA_BRANCH_REMOTE) {
                showEntrySavedSuccessScreen(response);
            } else {
                quit(
                    questionCommonService.getNavigationParams(
                        rootStore.entriesAddScope.entryService
                    )
                );
            }
        } else {
            //this is a hierarchy entry:
            showEntrySavedSuccessScreen(response);
        }
    } catch (errorResponse) {
        //random server errors bail out
        //(uploadEntryPWA rejects with error.response: undefined on a dropped
        //connection, so the base object needs the guard too)
        if (!errorResponse?.data?.errors) {
            console.log(errorResponse);
            notificationService.hideProgressDialog();
            await errorsService.handleWebError(errorResponse);
            return false;
        }
        //map input errors to input ref
        const translatedInputErrors = {};
        //add global errors (if any) to store
        const inputsExtra = projectModel.getExtraInputs();

        //errors here have the input_ref as source, map and translate them
        //global errors are saved in the rootStore.queueGlobalUploadErrorsPWA
        errorResponse.data.errors.forEach((error) => {
            const inputRef = error.source;
            if (inputsExtra[inputRef]) {
                //add input errors to inputErrors object
                translatedInputErrors[inputRef] = {
                    message: STRINGS[language].status_codes[error.code],
                    code: error.code
                };
            }
        });

        //cache any errors
        rootStore.routeParams = {
            ...rootStore.routeParams,
            error: {errors: errorResponse.data.errors}
        };
        //set up scope errors
        state.error = {
            errors: translatedInputErrors
        };

        state.entrySavedPWA = false;
        state.entryFailedPWA = true;
        state.showSave = false;
        state.showSaved = true;
        state.disablePrevious = false;
        state.disableNext = true;

        //surface the server response as a dismissible top toast: every error
        //carries its (english) title, no lookup needed on the pwa
        const errorTitles = errorResponse.data.errors
            .map((error) => error.title ?? error.code);
        notificationService.showErrorToast(errorTitles.join('<br>'));
        notificationService.hideProgressDialog();
    }
}
