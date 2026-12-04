import {PARAMETERS} from '@/config';
import {projectModel} from '@/models/project-model.js';
import {formModel} from '@/models/form-model.js';
import {utilsService} from '@/services/utilities/utils-service';
import {mediaService} from '@/services/entry/media-service';
import {useRootStore} from '@/stores/root-store';
import {databaseInsertService} from '../database/database-insert-service';
import {entryCommonService} from '@/services/entry/entry-common-service';
import {databaseSelectService} from '../database/database-select-service';
import {databaseDeleteService} from '../database/database-delete-service';
import {entriesDownloadProgressService} from '@/services/utilities/entries-download-progress-service';
import {branchEntryModel} from '@/models/branch-entry-model.js';
import {Capacitor} from '@capacitor/core';
import {JSONTransformerService} from '@/services/utilities/json-transformer-service';
import {webService} from '@/services/web-service';
import {wasJumpEdited} from '@/use/questions/was-jump-edited';
import {rollbarService} from '@/services/utilities/rollbar-service';

export const branchEntryService = {
    type: PARAMETERS.BRANCH_ENTRY,
    allowSave: true,
    form: {},
    entry: {},
    branchInputs: {},

    //Initial function to set up the branch entry
    setUpNew(formRef, ownerInputRef, ownerInputUuid) {
        this.form = formModel;
        this.entry = branchEntryModel;
        this.action = PARAMETERS.ENTRY_ADD;

        // Initialise the entry model
        this.entry.initialise({
            entry_uuid: utilsService.uuid(),
            owner_entry_uuid: ownerInputUuid,
            owner_input_ref: ownerInputRef,
            form_ref: formRef,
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

        this.branchInputs = projectModel.getBranches(this.entry.formRef, this.entry.ownerInputRef);
        // Get inputs extra details
        const inputsExtra = projectModel.getExtraInputs();
        this.branchInput = inputsExtra[this.entry.ownerInputRef].data;
    },

    //Initial function to set up the entry from an existing stored entry
    setUpExisting(entry) {
        const self = this;
        const rootStore = useRootStore();
        self.form = formModel;
        self.entry = branchEntryModel;
        return new Promise((resolve, reject) => {

            this.action = PARAMETERS.ENTRY_EDIT;
            // Replace entry model object with that supplied
            this.entry = entry;
            //get branch inputs
            this.branchInputs = projectModel.getBranches(this.entry.formRef, this.entry.ownerInputRef);

            // Get inputs extra details
            const inputsExtra = projectModel.getExtraInputs();
            this.branchInput = inputsExtra[this.entry.ownerInputRef].data;

            if (Capacitor.isNativePlatform()) {
                mediaService.getEntryStoredMedia(self.entry.entryUuid).then(function (response) {
                    self.entry.media = response;
                    self._dropMediaWithoutAnswers(self.entry);
                    resolve();
                }, function (error) {
                    console.log(error);
                    reject(error);
                });
            } else {
                if (rootStore.isPWA) {
                    // This is a promise to be resolved BEFORE any directive is called
                    mediaService.getEntryStoredMediaPWA(self.entry).then(function (response) {
                        self.entry.media = response;
                        self._dropMediaWithoutAnswers(self.entry);
                        resolve();
                    }, function (error) {
                        console.log(error);
                        reject(error);
                    });
                } else {
                    //on web debug media files are not available
                    self.entry.media = {};
                    resolve();
                }

            }
        });
    },

    //answers are the source of truth for what the reopened form may show: a
    //blanked answer means its file was queued for deletion at save (removal
    //itself is deferred to the hierarchy save), so hide it from entry.media
    //or questions resurrect the thumbnail (and the answer) from the still
    //present DB row - and a retake would reuse the doomed filename against
    //the pending deletion. Nothing persistent is touched here (rows, files and
    //queue all survive until the hierarchy save); only the in-memory display
    //object is filtered. Missing answers fail open (media kept)
    _dropMediaWithoutAnswers(entry) {
        if (!entry || !entry.answers || !entry.media) {
            return;
        }
        Object.keys(entry.media).forEach((uuid) => {
            const bucket = entry.media[uuid];
            if (!bucket || typeof bucket !== 'object') {
                return;
            }
            Object.keys(bucket).forEach((inputRef) => {
                const answer = entry.answers[inputRef];
                if (answer && answer.answer === '') {
                    delete bucket[inputRef];
                }
            });
        });
    },

    //Drop queued stored-file deletions belonging to this branch edit: quitting
    //a branch discards its changes, so its queued deletions must not reach
    //the parent save (the file stays, the branch answer keeps pointing at it).
    //Scoped by owning entryUuid (sequential save-A-then-quit-B on the same
    //branch form shares inputRefs but never entryUuids): items without an
    //entryUuid (legacy) fail open and are preserved, like foreign hierarchy items.
    discardBranchDeleteQueue() {
        const rootStore = useRootStore();
        if (rootStore.queueFilesToDelete.length === 0) {
            return;
        }
        const ownerUuid = this.entry && this.entry.entryUuid;
        if (!ownerUuid) {
            return;
        }
        rootStore.queueFilesToDelete = rootStore.queueFilesToDelete.filter((file) => {
            if (!file.entryUuid) {
                return true;
            }
            return file.entryUuid !== ownerUuid;
        });
    },

    // Save a branch entry
    saveEntry(syncType) {

        const self = this;
        const rootStore = useRootStore();
        self.form = formModel;

        self.entry = branchEntryModel;

        return new Promise((resolve, reject) => {
            // Set the entry title
            entryCommonService.setEntryTitle(
                projectModel.getExtraForm(self.entry.formRef),
                projectModel.getExtraInputs(),
                self.entry,
                true
            );

            function _onError(error) {
                console.log(error);
                rollbarService.critical(error);
                reject(error);
            }

            //remove media files answers before saving the entry (temp): a queued
            //stored deletion blanks the branch answer now, while the file/row
            //removal itself is deferred to the hierarchy save
            try {
                rootStore.queueFilesToDelete.forEach((file) => {
                    //queue items are scoped to their own entry by inputRef:
                    //silently skip foreign items (e.g. hierarchy deletions
                    //pending in the same session)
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

            // Save the branch entry in the temp table
            databaseInsertService.insertTempBranchEntry(self.entry, syncType).then(function (res) {

                // A local branch puts the project out of sync with any partial
                // download: invalidate the download progress cache
                try {
                    entriesDownloadProgressService.clearProject(projectModel.getProjectRef());
                } catch (error) {
                    console.warn('Failed to clear entries download progress:', error);
                }

                // Insert any unique answers for this branch entry
                databaseInsertService.insertUniqueAnswers(self.entry, true).then(function () {

                    console.log('Unique answers saved in temp table');
                    console.log('Branch saved in temp table');

                    // If there are any media files for this entry, insert metadata into media table and save files

                    mediaService.saveMedia(self.entry, syncType).then(function () {
                        console.log('All media files saved ***************************');
                        resolve(res);
                    }, _onError);
                }, _onError);
            }, _onError);
        });

    },

    saveEntryPWA() {
        //save branch entry in memory, it will be uploaded the owner entry is uploaded
        const rootStore = useRootStore();
        const projectSlug = projectModel.getSlug();
        const self = this;
        const ownerInputRef = self.entry.ownerInputRef;

        return new Promise((resolve, reject) => {
            // Set the entry title
            entryCommonService.setEntryTitle(
                projectModel.getExtraForm(self.entry.formRef),
                projectModel.getExtraInputs(),
                self.entry,
                true
            );

            //convert self.entry to an object identical to the one we save to the DB,
            //so we can re-use all the functions
            const parsedBranchEntry = {
                entry_uuid: self.entry.entryUuid,
                parent_entry_uuid: self.entry.parentEntryUuid,
                answers: JSON.stringify(self.entry.answers),
                form_ref: self.entry.formRef,
                parent_form_ref: self.entry.parentFormRef,
                // An edit keeps the created_at of the branch entry: the server
                // stores it in the entry json (the one the data viewer shows),
                // only a new branch entry is stamped at save time
                created_at: self.entry.createdAt ? self.entry.createdAt : utilsService.getISODateTime(),
                title: self.entry.title,
                synced: 0,
                can_edit: 1,
                is_remote: 0,
                last_updated: projectModel.getLastUpdated(),//<-- the project version
                device_id: '',
                platform: PARAMETERS.WEB,
                entry_type: PARAMETERS.BRANCH_ENTRY,
                owner_input_ref: ownerInputRef,
                owner_entry_uuid: self.entry.ownerEntryUuid
            };

            //remove upload errors for this branch (looking up uuid)
            if (Object.keys(rootStore.queueBranchUploadErrorsPWA).length > 0) {
                for (const [branchRef, errors] of Object.entries(rootStore.queueBranchUploadErrorsPWA)) {
                    for (let i = errors.length - 1; i >= 0; i--) {
                        if (errors[i].uuid === self.entry.entryUuid) {
                            rootStore.queueBranchUploadErrorsPWA[branchRef].splice(i, 1);
                        }
                    }
                }
            }


            //convert entry to upload format
            const uploadableBranchEntry = JSONTransformerService.makeJsonEntry(PARAMETERS.BRANCH_ENTRY, parsedBranchEntry);

            //if a remote branch, upload
            if (rootStore.branchEditType === PARAMETERS.PWA_BRANCH_REMOTE) {
                rootStore.queueGlobalUploadErrorsPWA = [];
                webService.uploadEntryPWA(projectSlug, uploadableBranchEntry).then((response) => {
                    resolve(response);
                }, (error) => {
                    console.log(error);
                    reject(error);
                });
            } else {
                //store branch entry in memory
                if (!Object.prototype.hasOwnProperty.call(rootStore.queueTempBranchEntriesPWA, ownerInputRef)) {
                    rootStore.queueTempBranchEntriesPWA[ownerInputRef] = [];
                }

                //if edited, replace current temp branch entry
                if (branchEntryService.action === PARAMETERS.ENTRY_EDIT) {
                    const existingBranchEntries = rootStore.queueTempBranchEntriesPWA[ownerInputRef];
                    const index = existingBranchEntries.findIndex((branch) => {
                        return branch.id === self.entry.entryUuid;
                    });
                    if (index !== -1) {
                        rootStore.queueTempBranchEntriesPWA[ownerInputRef][index] = uploadableBranchEntry;
                    } else {
                        // Entry not found in temp queue (e.g. store was reset); treat as a new branch
                        rootStore.queueTempBranchEntriesPWA[ownerInputRef].push(uploadableBranchEntry);
                    }
                } else {
                    //new branch, just add it
                    rootStore.queueTempBranchEntriesPWA[ownerInputRef].push(uploadableBranchEntry);
                }
                resolve();
            }
        });
    },

    wasJumpEdited(params) {
        return wasJumpEdited(this, params);
    },

    //Validate and append answer/title to entry object
    validateAnswer(params) {
        return entryCommonService.validateAnswer(this.entry, params);
    },

    getAnswers(inputRef) {
        return entryCommonService.getAnswers(this.entry, inputRef);
    },

    /**
     * Get the next input ref
     * Process the jumps
     * Set any answer 'was_jumped' properties to true/false
     */
    processJumpsNext(answer, inputDetails, currentInputIndex) {
        return entryCommonService.processJumpsNext(this.entry, answer, inputDetails, currentInputIndex, this.branchInputs);
    },

    /**
     * Get the previous input ref
     * Check for previous questions that were jumped
     */
    processJumpsPrevious(currentInputIndex) {
        return entryCommonService.processJumpsPrevious(this.entry, currentInputIndex, this.branchInputs);
    },

    //remove temp branch entries when quitting hierarchy entry
    removeTempBranches() {

        const self = this;
        const rootStore = useRootStore();

        return new Promise((resolve, reject) => {

            //if editing existing entry and quitting, just bail out
            //as no changes need to be made
            if (self.action === PARAMETERS.ENTRY_EDIT) {
                resolve();
                return;
            }

            //on PWA, remove only this branch's unsaved entry from the queue,
            //keeping the saved sibling branches queued for the owner entry
            //upload: the whole-queue cleanup belongs to the parent-entry
            //discard path (entry-service.removeTempBranches)
            if (rootStore.isPWA) {
                const ownerInputRef = self.entry.ownerInputRef;
                const queuedBranches = rootStore.queueTempBranchEntriesPWA[ownerInputRef];
                if (queuedBranches !== undefined) {
                    const filteredBranches = queuedBranches.filter((branch) => {
                        return branch.id !== self.entry.entryUuid;
                    });
                    if (filteredBranches.length > 0) {
                        rootStore.queueTempBranchEntriesPWA[ownerInputRef] = filteredBranches;
                    } else {
                        delete rootStore.queueTempBranchEntriesPWA[ownerInputRef];
                    }
                }
                resolve();
            } else {
                //on native app, delete them from database

                //when quitting a branch entry, there are no temp branches to remove
                if (self.type === PARAMETERS.BRANCH_ENTRY) {
                    resolve();
                    return;
                }
                // Select all temp branch entries uuids
                databaseSelectService.selectTempBranches(self.entry.entryUuid)
                    .then(function (res) {
                        // Remove unique_answers, if any, for each temp branch
                        if (res.rows.length > 0) {
                            databaseDeleteService.removeUniqueAnswers(res).then(function () {
                                // Then delete all temp branch entries
                                databaseDeleteService.deleteTempBranchEntries().then(function () {
                                    // Also clear temp unique answers so they don't leak
                                    databaseDeleteService.deleteTempUniqueAnswers().then(function () {
                                        // Finished, resolve
                                        resolve();
                                    }, function (error) {
                                        reject(error);
                                    });
                                }, function (error) {
                                    reject(error);
                                });
                            }, function (error) {
                                reject(error);
                            });
                        } else {
                            // No temp branches, resolve
                            resolve();
                        }
                    }, function (error) {
                        reject(error);
                    });
            }
        });
    }
};
