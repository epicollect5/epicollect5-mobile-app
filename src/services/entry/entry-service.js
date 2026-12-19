import { PARAMETERS } from '@/config';
import { projectModel } from '@/models/project-model.js';
import { formModel } from '@/models/form-model.js';
import { entryModel } from '@/models/entry-model';
import { useRootStore } from '@/stores/root-store';
import { Capacitor } from '@capacitor/core';
import { toRaw } from 'vue';
import { databaseSelectService } from '@/services/database/database-select-service';
import { databaseInsertService } from '@/services/database/database-insert-service';
import { databaseDeleteService } from '@/services/database/database-delete-service';
import { databaseUpdateService } from '@/services/database/database-update-service';
import { entriesDownloadProgressService } from '@/services/utilities/entries-download-progress-service';
import { rollbarService } from '@/services/utilities/rollbar-service';
import { utilsService } from '@/services/utilities/utils-service';
import { locationService } from '@/services/utilities/location-cordova-service';
import { entryCommonService } from '@/services/entry/entry-common-service';
import { mediaService } from '@/services/entry/media-service';
import { webService } from '@/services/web-service';
import { JSONTransformerService } from '@/services/utilities/json-transformer-service';
import { wasJumpEdited } from '@/use/questions/was-jump-edited';
import { jumpsService } from '@/services/entry/jumps-service';

export const entryService = {
    type: PARAMETERS.ENTRY,
    allowSave: true,
    form: {},
    entry: {},
    //Initial function to set up the entry
    setUpNew (formRef, parentEntryUuid, parentFormRef) {
        const rootStore = useRootStore();
        //reset the file delete queue: a previous session may have queued
        //stored deletions and quit without saving (same as setUpExisting);
        //without this the next save would process stale entries against the
        //wrong entry uuid
        rootStore.queueFilesToDelete = [];

        //validate the form before touching any model: an empty/stale ref (tap
        //before the project loaded, form deleted server-side, list state not
        //yet repaired) resolves to {} here, and every step below would crash
        //on it mid-setup, leaving half-initialised models and a stuck dialog
        const form = projectModel.getExtraForm(formRef);
        if (!form.details) {
            const projectRef = projectModel.hasInitialised() ? projectModel.getProjectRef() : '';
            const error = new Error(`Cannot set up new entry: unknown formRef '${formRef}' for project '${projectRef}'`);
            error.formRef = formRef;
            error.projectRef = projectRef;
            throw error;
        }
        this.action = PARAMETERS.ENTRY_ADD;
        this.allowSave = true;
        this.form = formModel;
        this.entry = entryModel;

        // Initialise the entry model
        this.entry.initialise({
            entry_uuid: utilsService.uuid(),
            parent_entry_uuid: parentEntryUuid,
            form_ref: formRef,
            parent_form_ref: parentFormRef,
            answers: {},
            project_ref: projectModel.getProjectRef(),
            title: '',
            titles: [],
            is_remote: 0,
            synced: 2,
            synced_error: '',
            can_edit: 1,
            created_at: '',
            unique_answers: {}
        });

        // Set form details
        formModel.initialise(form);
        this.formIndex = projectModel.getFormIndex(formRef);
        this.formName = formModel.getName();
        this.form.inputs = projectModel.getFormInputs(formRef);

        // Watch device position only if the form has got a location input
        if (projectModel.hasLocation(formRef)) {
            if (Capacitor.isNativePlatform()) {
                // Start watching location
                rootStore.deviceGeolocation = {
                    ...rootStore.deviceGeolocation,
                    ...{
                        error: null,
                        position: null
                    }
                };

                console.log('asking for permission');
                locationService.requestLocationPermission();
            }
        }
    },

    // Initial function to set up the entry from an existing stored entry
    setUpExisting (entry) {

        const self = this;
        const rootStore = useRootStore();
        //reset the file delete queue: a previous edit session may have queued
        //stored deletions and quit without saving (the component unmounts but
        //the pinia store survives); without this the next save would process
        //stale entries against the wrong entry uuid (file deleted globally,
        //DB rows deleted scoped to the saving entry)
        rootStore.queueFilesToDelete = [];
        self.form = formModel;
        self.entry = entryModel;

        return new Promise((resolve, reject) => {
            self.action = PARAMETERS.ENTRY_EDIT;
            self.allowSave = true;

            // Replace entry model object
            self.entry = entry;

            // Set form details
            formModel.initialise(projectModel.getExtraForm(self.entry.formRef));
            self.formIndex = projectModel.getFormIndex(self.entry.formRef);
            self.formName = formModel.getName();
            formModel.inputs = projectModel.getFormInputs(self.entry.formRef);

            // Watch device position only if the form has got a location input
            if (projectModel.hasLocation(self.entry.formRef)) {
                if (Capacitor.isNativePlatform()) {
                    if (rootStore.device.platform !== PARAMETERS.WEB) {
                        rootStore.deviceGeolocation = {
                            error: null,
                            position: null,
                            watchId: 0
                        };

                        locationService.requestLocationPermission();
                    }
                }
            }
            if (Capacitor.isNativePlatform()) {
                // This is a promise to be resolved BEFORE any directive is called
                mediaService.getEntryStoredMedia(self.entry.entryUuid).then(function (response) {
                    self.entry.media = response;
                    resolve();
                });
            } else {
                if (rootStore.isPWA) {
                    // This is a promise to be resolved BEFORE any directive is called
                    mediaService.getEntryStoredMediaPWA(self.entry).then(function (response) {
                        self.entry.media = response;
                        resolve();
                    });
                }
                else {
                    //on web debug media files are not available
                    self.entry.media = {};
                }
                resolve();
            }
        });
    },

    saveEntry (syncType) {

        const rootStore = useRootStore();
        const self = this;

        return new Promise((resolve, reject) => {
            // If this is an entry we can actually edit, i.e. not a remote entry
            if (self.entry.canEdit === 1) {
                // Set the entry title
                entryCommonService.setEntryTitle(projectModel.getExtraForm(
                    self.entry.formRef),
                    projectModel.getExtraInputs(),
                    self.entry,
                    false
                );
            }

            function _onError (error) {
                console.log(error);
                //File errors (eg. code 5) are plain objects without a message or stack,
                //wrap them so Rollbar gets a usable report
                const reportableError = error instanceof Error
                    ? error
                    : new Error('saveEntry: ' + JSON.stringify(error));
                rollbarService.critical(reportableError);
                reject(error);
            }

            //remove media files answers before saving the entry
            try {
                rootStore.queueFilesToDelete.forEach((file) => {
                    //queue items are scoped to their own entry by inputRef:
                    //silently skip foreign/stale items (e.g. abandoned branch
                    //edit); only genuine errors are reported below
                    const answer = self.entry.answers[file.inputRef];
                    if (!answer) {
                        return;
                    }
                    //if we have a cached file, that will replace the one
                    //we are deleting, so skip it
                    if (file.filenameStored === answer.answer) {
                        answer.answer = '';
                    }
                });
            } catch (error) {
                _onError(error);
                return;
            }

            // Unsync all parent entries
            this.unsyncParentEntries(projectModel.getProjectRef(), self.entry.parentEntryUuid).then(function () {

                // Save the entry in the database
                databaseInsertService.insertEntry(self.entry, syncType).then(function (res) {

                    // Adding a child entry to a remote parent puts the project out of
                    // sync with any partial download: invalidate the download progress cache
                    if (self.entry.parentEntryUuid) {
                        try {
                            entriesDownloadProgressService.clearProject(projectModel.getProjectRef());
                        } catch (error) {
                            console.warn('Failed to clear entries download progress:', error);
                        }
                    }

                    // Insert any unique answers for this entry
                    databaseInsertService.insertUniqueAnswers(self.entry, false).then(function () {

                        // Next move over any branch entries from the temp table to the main table
                        databaseInsertService.moveBranchEntries(self.entry).then(function (res) {

                            // Move over temp unique answers (for branches) into unique answers table
                            databaseInsertService.moveUniqueAnswers().then(function (res) {

                                // If there are any media files for this entry, insert metadata into media table and save files
                                mediaService.saveMedia(self.entry, syncType).then(function () {
                                    console.log('All media files saved ***************************');
                                    resolve(res);
                                }, _onError);
                            }, _onError);
                        }, _onError);
                    }, _onError);
                }, _onError);
            }, _onError);
        });
    },

    saveEntryPWA () {
        const rootStore = useRootStore();
        const self = this;

        //todo: check this, if we leave it we override changes when editing
        // self.form = formModel;
        // self.entry = entryModel;
        const projectSlug = projectModel.getSlug();
        let uploadErrors = [];
        //clear branch errors
        rootStore.queueBranchUploadErrorsPWA = {};
        rootStore.queueGlobalUploadErrorsPWA = [];

        return new Promise((resolve, reject) => {

            //the sequential uploader lives inside the executor on purpose: a
            //branch upload failing without a server error shape (dropped
            //connection, proxy 502 html page) bails out of the whole save
            //through the outer reject
            async function uploadBranchEntriesSequential (branchEntries) {

                return new Promise((resolve) => {
                    const branchEntry = branchEntries.pop();
                    webService.uploadEntryPWA(projectSlug, branchEntry).then((response) => {

                        console.log('branch entry uploaded', response);
                        if (branchEntries.length > 0) {
                            resolve(uploadBranchEntriesSequential(branchEntries));
                        }
                        else {
                            resolve(uploadErrors);
                        }
                    }, (error) => {
                        console.log('branch entry upload error', error);
                        console.log(error);

                        //uploadEntryPWA rejects with error.response: undefined on a
                        //dropped connection, or a body without the ec5 errors envelope
                        //(e.g. a proxy 502 html page). There is nothing to map: bail out
                        //completely (the queued branches stay queued, the user retries
                        //the whole save from the failed screen)
                        if (!error?.data?.errors) {
                            reject(error);
                            return;
                        }

                        //attach branch uuid to errors so we can identify which
                        //branch entry failed and update UI
                        // (branchRef is the same for multiple entries so not enough)
                        //on pwa is needed, on native app we get it from the DB
                        const branchErrors = error.data.errors.map((branchError) => {
                            branchError.uuid = branchEntry.id;
                            return branchError;
                        });

                        //cache errors (DISTINCT)
                        uploadErrors = [...new Set([...uploadErrors, ...branchErrors])];
                        if (branchEntries.length > 0) {
                            resolve(uploadBranchEntriesSequential(branchEntries));
                        }
                        else {
                            resolve(uploadErrors);
                        }
                    });
                });
            }

            // Set the entry title
            entryCommonService.setEntryTitle(projectModel.getExtraForm(
                self.entry.formRef),
                projectModel.getExtraInputs(),
                self.entry,
                false
            );

            //convert self.entry to an object identical to the one we save to the DB,
            //so we can re-use all the functions
            const parsedEntry = {
                entry_uuid: self.entry.entryUuid,
                parent_entry_uuid: self.entry.parentEntryUuid,
                answers: JSON.stringify(self.entry.answers),
                form_ref: self.entry.formRef,
                parent_form_ref: self.entry.parentFormRef,
                // An edit keeps the created_at of the entry: the server stores it
                // in the entry json (the one the data viewer shows), only a new
                // entry is stamped at save time
                created_at: self.entry.createdAt ? self.entry.createdAt : utilsService.getISODateTime(),
                title: self.entry.title,
                synced: 0,
                can_edit: 1,
                is_remote: 0,
                last_updated: projectModel.getLastUpdated(),//<-- the project version
                device_id: '',
                platform: PARAMETERS.WEB,
                entry_type: PARAMETERS.ENTRY
            };

            //upload entry to server
            const uploadableEntry = JSONTransformerService.makeJsonEntry(PARAMETERS.ENTRY, parsedEntry);

            webService.uploadEntryPWA(projectSlug, uploadableEntry).then(async (response) => {
                //any branches to upload for this entry?
                const allBranchEntries = toRaw(rootStore.queueTempBranchEntriesPWA);
                if (Object.keys(allBranchEntries).length > 0) {
                    const branchEntries = [];
                    Object.entries(allBranchEntries).forEach(([ownerInputRef, questionBranchEntries]) => {
                        //if the ownerInputRef was jumped, skip any branches upload
                        //this happens when the user adds branches but then goes back
                        //and forth changing jumps (and therefore the conditional
                        //flow): the server removes the branch entries owned by a
                        //jumped input when the entry is saved, so uploading these
                        //would just re-create them
                        if (jumpsService.isBranchOwnerJumped(self.entry, ownerInputRef)) {
                            return;
                        }
                        questionBranchEntries.forEach(async (branchEntry) => {
                            branchEntries.push(branchEntry);
                        });
                    });

                    //all queued branches were skipped (jumped owners): nothing
                    //to upload, calling the uploader would pop undefined and
                    //POST {data: undefined} (server ec5_269), then crash mapping
                    //branchEntry.id in the error handler
                    if (branchEntries.length === 0) {
                        resolve(response);
                        rootStore.queueTempBranchEntriesPWA = {};
                        return;
                    }

                    //imp: collect upload errors for branches
                    const branchUploadErrors = await uploadBranchEntriesSequential(branchEntries);

                    //group branch errors by branch input ref (source): done after
                    //the loop, so it also runs when the last-processed branch
                    //uploaded fine while an earlier one failed
                    rootStore.queueBranchUploadErrorsPWA = utilsService.arrayGroupBy(branchUploadErrors, (v) => { return v.source; });
                    //extract global errors

                    const inputsExtra = projectModel.getExtraInputs();
                    for (const [inputRef, errors] of Object.entries(rootStore.queueBranchUploadErrorsPWA)) {
                        if (!inputsExtra[inputRef]) {
                            rootStore.queueGlobalUploadErrorsPWA.push(...errors);
                        }
                    }

                    if (branchUploadErrors.length > 0) {
                        //remove uploaded temp branches, keep the failed only?
                        //rootStore.queueTempBranchEntriesPWA
                        reject({ data: { errors: branchUploadErrors } });
                    }
                    else {
                        resolve(response);
                        rootStore.queueTempBranchEntriesPWA = {};
                    }
                }
                else {
                    console.log(response);
                    resolve(response);
                }
            }, (error) => {
                console.log(error);
                const inputErrors =[];
                //uploadEntryPWA rejects with error.response: undefined on a
                //dropped connection, or a body without the ec5 errors envelope
                //(e.g. a proxy 502 html page). There is nothing to map: reject
                //with the original value (the UI catch guards on it too)
                if (error?.data?.errors) {
                    //add global errors (if any) to store
                    const inputsExtra = projectModel.getExtraInputs();
                    error.data.errors.forEach((error) => {
                        const inputRef = error.source;
                        if (!inputsExtra[inputRef]) {
                            //no inputRef, this is a global error
                            rootStore.queueGlobalUploadErrorsPWA.push(error);
                        }

                    });

                }
                reject(error);
            });
        });
    },

    getAnswers (inputRef) {
        return entryCommonService.getAnswers(this.entry, inputRef);
    },

    wasJumpEdited (params) {
        return wasJumpEdited(this, params);
    },

    // Is any branch owner input of this entry's form currently jumped?
    hasJumpedBranchOwner () {
        return jumpsService.hasJumpedBranchOwner(this.entry);
    },

    //Validate and append answer/title to entry object
    validateAnswer (params) {
        //todo: test this through in the future...
        //For edits: check if all the required questions have an answer
        //Users can edit an existing entry, go back and save.
        //The server would catch the missing required answer anyway
        // if (this.action === PARAMETERS.ENTRY_EDIT) {
        //     const inputs = projectModel.getExtraInputs();

        //     for (const [inputRef, answerObj] of Object.entries(this.entry.answers)) {
        //         if (inputs[inputRef].data.is_required === true) {
        //             if (answerObj.answer === '') {
        //                 this.allowSave = false;
        //                 break;
        //             }
        //         }
        //     }

        //    // console.log(this.entry);
        //     //console.log(params);
        // }
        return entryCommonService.validateAnswer(this.entry, params);
    },

    /**
     * Get the next input ref
     * Process the jumps
     * Set any answer 'was_jumped' properties to true/false
     */
    processJumpsNext (answer, inputDetails, currentInputIndex) {
        return entryCommonService.processJumpsNext(this.entry, answer, inputDetails, currentInputIndex, this.form.inputs);
    },

    /**
     * Get the previous input ref
     * Check for previous questions that were jumped
     */
    processJumpsPrevious (currentInputIndex) {
        return entryCommonService.processJumpsPrevious(this.entry, currentInputIndex, this.form.inputs);
    },

    /**
     * Unsync all parent entries for an entry
     * Synced status will actually be set to HAS_UNSYNCED_CHILD_ENTRIES
     */
    unsyncParentEntries (projectRef, parentEntryUuid) {

        return new Promise((resolve, reject) => {

            function _unsync (entryUuid) {

                databaseUpdateService.unsyncParentEntry(projectRef, entryUuid).then(function () {
                    select(entryUuid);
                }, reject);
            }

            function select (entryUuid) {

                databaseSelectService.selectParentEntry(entryUuid).then(function (res) {

                    if (res.rows.length > 0) {
                        _unsync(res.rows.item(0).parent_entry_uuid);
                    } else {
                        resolve(res);
                    }
                }, reject);
            }

            _unsync(parentEntryUuid);
        });
    },

    removeTempBranches () {

        const self = this;
        const rootStore = useRootStore();

        return new Promise((resolve) => {

            //on PWA, just remove branches from store
            if (rootStore.isPWA) {
                rootStore.queueTempBranchEntriesPWA = {};
                resolve();
            }
            else {
                // Select all temp branch entries uuids
                databaseSelectService.selectTempBranches(self.entry.entryUuid).then(function (res) {

                    // Remove unique_answers, if any, for each temp branch
                    if (res.rows.length > 0) {
                        databaseDeleteService.removeUniqueAnswers(res).then(function () {
                            // Then delete all temp branch entries
                            databaseDeleteService.deleteTempBranchEntries().then(function () {
                                // Also clear temp unique answers so they don't leak
                                databaseDeleteService.deleteTempUniqueAnswers().then(function () {
                                    // Finished, resolve
                                    resolve();
                                });
                            });
                        });
                    } else {
                        // No temp branches, resolve
                        resolve();
                    }
                });
            }
        });
    }
};
