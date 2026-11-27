import { describe, it, expect, beforeEach, vi } from 'vitest';
import { saveEntryPWA } from '@/services/entry/save-entry-pwa';
import { notificationService } from '@/services/notification-service';
import { questionCommonService } from '@/services/entry/question-common-service';
import { errorsService } from '@/services/errors-service';
import { utilsService } from '@/services/utilities/utils-service';
import { useRootStore } from '@/stores/root-store';
import { PARAMETERS } from '@/config';

vi.mock('@/stores/root-store', () => ({
    useRootStore: vi.fn()
}));

vi.mock('@/services/notification-service', () => ({
    notificationService: {
        showProgressDialog: vi.fn().mockResolvedValue(),
        hideProgressDialog: vi.fn().mockResolvedValue(),
        showAlert: vi.fn().mockResolvedValue(),
        showSuccessToast: vi.fn().mockResolvedValue(),
        showErrorToast: vi.fn().mockResolvedValue()
    }
}));

vi.mock('@/services/entry/question-common-service', () => ({
    questionCommonService: {
        getNavigationParams: vi.fn(() => ({ routeName: 'entries', routeParams: {} }))
    }
}));

vi.mock('@/services/errors-service', () => ({
    errorsService: {
        handleWebError: vi.fn().mockResolvedValue()
    }
}));

vi.mock('@/models/project-model', () => ({
    projectModel: {
        getExtraInputs: vi.fn(() => ({}))
    }
}));

vi.mock('@/services/utilities/utils-service', () => ({
    utilsService: {
        hasInternetConnection: vi.fn().mockResolvedValue(true)
    }
}));

vi.mock('@/config/strings', () => ({
    STRINGS: {
        en: {
            labels: {
                wait: 'wait',
                saving: 'saving',
                saving_with_encoding: 'saving_with_encoding',
                error: 'error'
            },
            //status codes are fetched at boot (init-service) and merged into
            //STRINGS: the offline alert reads the same lookup as errors-service
            status_codes: {
                ec5_135: 'No internet connection.'
            }
        }
    }
}));

describe('saveEntryPWA progress dialog', () => {

    const saveEntryMock = vi.fn();
    const quit = vi.fn();
    const entryUuid = 'entry-uuid';
    let entryService;
    let state;

    //media object as seeded by mediaService.getEntryStoredMediaPWA: one
    //filenamePWA bucket per media input, empty when the question is unanswered
    function mediaFile(cached, stored) {
        return { filenamePWA: { cached, stored } };
    }

    beforeEach(() => {
        vi.clearAllMocks();
        //the response shape the upload endpoint returns on success
        //(Response::apiSuccessCode): the toast reads the title from it
        saveEntryMock.mockResolvedValue({
            data: {
                data: {code: 'ec5_237', title: 'Entry successfully uploaded.'}
            }
        });
        state = {
            entrySavedPWA: false,
            entryFailedPWA: false,
            showSave: false,
            showSaved: false,
            disablePrevious: false,
            disableNext: false,
            error: { errors: {} }
        };
        entryService = {
            entry: {
                entryUuid,
                media: {}
            },
            type: PARAMETERS.ENTRY,
            action: PARAMETERS.PWA_ADD_ENTRY,
            allowSave: false,
            saveEntryPWA: saveEntryMock
        };
        useRootStore.mockReturnValue({
            language: 'en',
            branchEditType: null,
            entriesAddScope: {
                entryService
            }
        });
    });

    it('shows the plain dialog when every media question is unanswered', async () => {
        //unanswered (or skipped) media questions still seed empty buckets
        entryService.entry.media = {
            [entryUuid]: {
                photo_ref: mediaFile('', ''),
                audio_ref: mediaFile('', '')
            }
        };

        await saveEntryPWA(state, quit);

        expect(notificationService.showProgressDialog).toHaveBeenCalledWith('wait', 'saving');
        expect(notificationService.showProgressDialog).not.toHaveBeenCalledWith('saving_with_encoding', 'wait');
        expect(saveEntryMock).toHaveBeenCalledTimes(1);
    });

    it('shows the plain dialog when stored files are untouched (already uploaded)', async () => {
        //editing an entry whose files are all stored: nothing is uploaded at
        //save, as files go up at pick time
        entryService.entry.media = {
            [entryUuid]: {
                photo_ref: mediaFile('', 'photo_1.jpg'),
                audio_ref: mediaFile('', 'audio_1.mp4'),
                video_ref: mediaFile('', 'video_1.mp4')
            }
        };

        await saveEntryPWA(state, quit);

        expect(notificationService.showProgressDialog).toHaveBeenCalledWith('wait', 'saving');
        expect(notificationService.showProgressDialog).not.toHaveBeenCalledWith('saving_with_encoding', 'wait');
    });

    it('shows the encoding dialog when a new file was picked (cached)', async () => {
        //a cached file alongside untouched stored ones still counts
        entryService.entry.media = {
            [entryUuid]: {
                photo_ref: mediaFile('photo_1.jpg', ''),
                audio_ref: mediaFile('', 'audio_1.mp4')
            }
        };

        await saveEntryPWA(state, quit);

        expect(notificationService.showProgressDialog).toHaveBeenCalledWith('saving_with_encoding', 'wait');
    });

    it('shows the plain dialog when the media object is empty', async () => {
        //on web debug media files are not available (entry.media = {})
        entryService.entry.media = {};

        await saveEntryPWA(state, quit);

        expect(notificationService.showProgressDialog).toHaveBeenCalledWith('wait', 'saving');
        expect(notificationService.showProgressDialog).not.toHaveBeenCalledWith('saving_with_encoding', 'wait');
    });

    it('shows the success screen after a hierarchy entry save', async () => {
        entryService.entry.media = {};

        await saveEntryPWA(state, quit);

        expect(entryService.allowSave).toBe(true);
        expect(state.action).toBe(PARAMETERS.PWA_ADD_ENTRY);
        expect(state.entrySavedPWA).toBe(true);
        expect(state.entryFailedPWA).toBe(false);
        expect(state.showSaved).toBe(true);
        expect(quit).not.toHaveBeenCalled();
        //the server response title is shown verbatim (the PWA is english only)
        expect(notificationService.showSuccessToast).toHaveBeenCalledWith('Entry successfully uploaded.');
        expect(notificationService.hideProgressDialog).toHaveBeenCalled();
    });

    it('shows the server error titles in a dismissible toast on failure', async () => {
        entryService.entry.media = {};
        saveEntryMock.mockRejectedValue({
            data: {
                errors: [
                    {source: 'web upload', code: 'ec5_231', title: 'Sorry, this entry cannot be uploaded.'},
                    {source: 'input_ref_1', code: 'ec5_83', title: 'Answer is required.'}
                ]
            }
        });

        await saveEntryPWA(state, quit);

        expect(state.entrySavedPWA).toBe(false);
        expect(state.entryFailedPWA).toBe(true);
        //the server error titles are shown verbatim, joined for the toast,
        //instead of the alert from handleWebError
        expect(notificationService.showErrorToast).toHaveBeenCalledWith(
            'Sorry, this entry cannot be uploaded.<br>Answer is required.'
        );
        expect(errorsService.handleWebError).not.toHaveBeenCalled();
        expect(notificationService.hideProgressDialog).toHaveBeenCalled();
    });
});

describe('saveEntryPWA connectivity and error shapes', () => {

    const saveEntryMock = vi.fn();
    const quit = vi.fn();
    let state;
    let entryService;

    beforeEach(() => {
        vi.clearAllMocks();
        state = {
            entrySavedPWA: false,
            entryFailedPWA: false,
            showSave: false,
            showSaved: false,
            disablePrevious: false,
            disableNext: false,
            error: { errors: {} }
        };
        entryService = {
            entry: {
                entryUuid: 'entry-uuid',
                media: {}
            },
            type: PARAMETERS.ENTRY,
            action: PARAMETERS.PWA_ADD_ENTRY,
            allowSave: false,
            saveEntryPWA: saveEntryMock
        };
        useRootStore.mockReturnValue({
            language: 'en',
            branchEditType: null,
            entriesAddScope: {
                entryService
            }
        });
    });

    it('bails out with the no-internet alert before any upload when offline', async () => {
        utilsService.hasInternetConnection.mockResolvedValueOnce(false);

        await saveEntryPWA(state, quit);

        //the check runs before the progress dialog and before the entry upload
        expect(notificationService.showAlert).toHaveBeenCalledWith('No internet connection.', 'error');
        expect(notificationService.showProgressDialog).not.toHaveBeenCalled();
        expect(saveEntryMock).not.toHaveBeenCalled();
        expect(quit).not.toHaveBeenCalled();
    });

    it('bails out cleanly when the upload rejects without a response (dropped connection)', async () => {
        //webService.uploadEntryPWA rejects with error.response, which is
        //undefined on a network failure: the catch must not throw on it
        saveEntryMock.mockRejectedValue(undefined);

        await saveEntryPWA(state, quit);

        expect(errorsService.handleWebError).toHaveBeenCalledWith(undefined);
        expect(notificationService.hideProgressDialog).toHaveBeenCalled();
        expect(notificationService.showErrorToast).not.toHaveBeenCalled();
        //the entry stays on the current screen for a retry
        expect(state.entryFailedPWA).toBe(false);
        expect(quit).not.toHaveBeenCalled();
    });
});
