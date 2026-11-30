import {STRINGS} from '@/config/strings';
import {utilsService} from '@/services/utilities/utils-service';
import {useRootStore} from '@/stores/root-store';
import {projectModel} from '@/models/project-model.js';
import {databaseSelectService} from '@/services/database/database-select-service';
import {JSONTransformerService} from '@/services/utilities/json-transformer-service';
import {exportMediaService} from '@/services/filesystem/export-media-service';
import {mediaDirsService} from '@/services/filesystem/media-dirs-service';
import {writeFileService} from '@/services/filesystem/write-file-service';
import {PARAMETERS} from '@/config';
import {Capacitor} from '@capacitor/core';
import {CapacitorZip} from '@capgo/capacitor-zip';
import {Directory, Filesystem} from '@capacitor/filesystem';
import {Share} from '@capacitor/share';
import {notificationService} from '@/services/notification-service';
import {rollbarService} from '@/services/utilities/rollbar-service';
import {deleteFileService} from '@/services/filesystem/delete-file-service';

//Single in-flight lock for both export pipelines: they share progressExport
//state and archive helpers, and concurrent runs clobber each other's files
//(same zip filename / same output dir) and collide on the native share sheet
let isExporting = false;

//@capacitor/filesystem rejects with OS-PLUG-FILE-0007 on Android when the user
//denies the storage permission request; older plugin versions only carry the
//message. exportMediaService throws the localized missing_permission label.
function isStoragePermissionDenied(error, missingPermissionMessage) {
    if (error?.code === 'OS-PLUG-FILE-0007') {
        return true;
    }
    const message = typeof error === 'string' ? error : (error?.message ?? '');
    return message === missingPermissionMessage
        || message.toLowerCase().includes('user denied permission');
}

//Android reports an unwritable export folder as EACCES or, through some
//bridge versions, as EPERM ('Operation not permitted') on the writeFile call
function isExportFolderNotWritableError(error) {
    const message = typeof error === 'string' ? error : error?.message;
    return error?.code === 'EACCES' || error?.code === 'EPERM'
        || String(message || '').includes('EACCES')
        || String(message || '').includes('Operation not permitted');
}

export const exportService = {

    //CSV headers are built from the project mapping: a project row saved on the
    //device before mappings were stored has none, and cannot be exported
    hasExportMapping() {
        const mappings = projectModel.getProjectMappings();
        return Array.isArray(mappings) && mappings.length > 0;
    },
    //Single message/URL for the no-mapping case, shared by both export actions
    async showMissingMappingAlert() {
        const rootStore = useRootStore();
        const labels = STRINGS[rootStore.language].labels;
        await notificationService.showDismissAlert(
            labels.project_version_incompatible,
            labels.error,
            PARAMETERS.PROJECT_VERSION_DOCS_URL,
            labels.ok
        );
    },

    async exportHierarchyEntries(projectRef, directory = Directory.Documents) {

        const rootStore = useRootStore();
        const language = rootStore.language;

        //do we have a mapping? If not, bail out (user must update project)
        if (!this.hasExportMapping()) {
            return Promise.reject(STRINGS[language].labels.project_version_incompatible);
        }

        const forms = Object.values(projectModel.getForms());
        const mappings = projectModel.getProjectMappings();
        let offset;
        let formIndex = 0;
        const debugLines = [];

        return new Promise((resolve, reject) => {

            async function processForm(form) {
                const formRef = form.details.ref;
                const headers = JSONTransformerService.getFormCSVHeaders(
                    form,
                    mappings,
                    false,
                    formIndex,
                    false
                );
                if (PARAMETERS.DEBUG) {
                    debugLines.push(headers);
                }

                async function getEntry(offset) {
                    const result = await databaseSelectService.selectOneEntry(
                        projectRef,
                        formRef,
                        null,
                        null,
                        offset
                    );

                    if (result.rows.length === 0) {
                        //no more hierarchy entries for this form, we are done with those

                        //next form?
                        if (forms.length > 0) {
                            //next form
                            formIndex++;
                            try {
                                await processForm(forms.shift());
                            } catch (error) {
                                reject(error);
                            }
                        } else {
                            //no more forms
                            console.log('all forms written ->>>>>>>>>');
                            // 4. Console log everything at once as a single block
                            if (PARAMETERS.DEBUG) {
                                console.log('--- FULL CSV DEBUG OUTPUT ---');
                                console.log(debugLines.join('\n'));
                                console.log('--- END CSV DEBUG OUTPUT ---');
                            }
                            resolve();
                        }
                    } else {
                        const entry = result.rows.item(0);
                        const formRef = form.details.ref;
                        const row = await JSONTransformerService.getFormCSVRow(
                            entry,
                            form,
                            JSON.parse(entry.answers),
                            false
                        );
                        //write entry to file if native platform
                        if (Capacitor.isNativePlatform()) {
                            try {
                                await writeFileService.appendCSVRow(
                                    headers,
                                    row,
                                    formRef,
                                    offset,
                                    null,
                                    directory
                                );
                            } catch (error) {
                                reject(error);
                                return;
                            }
                        }
                        if (PARAMETERS.DEBUG) {
                            debugLines.push(row);
                        }

                        // Update progress
                        const progress = rootStore.progressExport;
                        notificationService.setProgressExport({
                            total: progress.total,
                            done: progress.done + 1
                        });

                        //next entry
                        offset++;
                        try {
                            await getEntry(offset);
                        } catch (error) {
                            reject(error);
                        }
                    }
                }

                //get all entries for this project (entries + branch entries)
                //recursively, get 1 entry, write as csv row, get next one
                //1 file per each form, 1 file per each branch
                offset = 0; //<-- reset offset for db query
                try {
                    await getEntry(offset);
                } catch (error) {
                    reject(error);
                }
            }

            processForm(forms.shift()).catch((error) => {
                console.log(error);
                reject(error);
            });
        });
    },
    async exportBranchEntries(projectRef, directory = Directory.Documents) {

        const rootStore = useRootStore();
        const branches = [];
        const debugLines = [];
        let offset;

        return new Promise((resolve, reject) => {

            (async function () {
                //get all the branch entries for all the forms
                try {
                    const result = await databaseSelectService.selectDistinctBranchRefs(projectRef);

                    const projectExtra = projectModel.getProjectExtra();
                    if (result.rows.length > 0) {
                        for (let i = 0; i < result.rows.length; i++) {
                            const currentBranch = result.rows.item(i);
                            const formRef = currentBranch.form_ref;
                            const branchRef = currentBranch.owner_input_ref;
                            if (Object.keys(projectModel.getExtraForm(formRef)).length > 0 && projectExtra.inputs?.[branchRef]) {
                                branches.push({
                                    branchRef,
                                    formRef
                                });
                            }
                        }
                    }
                    if (branches.length > 0) {
                        try {
                            await processBranch(branches.shift());
                        } catch (error) {
                            reject(error);
                        }
                    } else {
                        resolve();
                    }
                } catch (error) {
                    console.log(error);
                    reject(error);
                }

                async function processBranch(branch) {

                    const mappings = projectModel.getProjectMappings();
                    const ownerInputRef = branch.branchRef;
                    //get branch headers first
                    const headers = JSONTransformerService.getBranchCSVHeaders(
                        branch,
                        mappings
                    );

                    if (PARAMETERS.DEBUG) {
                        debugLines.push(headers);
                    }

                    async function getBranchEntry(offset) {
                        const result = await databaseSelectService.selectOneBranchEntryForExport(
                            projectRef,
                            ownerInputRef,
                            offset
                        );
                        //no more branch entries for this branch?
                        if (result.rows.length === 0) {
                            //next branch?
                            if (branches.length > 0) {
                                try {
                                    await processBranch(branches.shift());
                                } catch (error) {
                                    reject(error);
                                }
                            } else {
                                //no more branches
                                console.log('all branches written ->>>>>>>>>');
                                // 4. Console log everything at once as a single block
                                if (PARAMETERS.DEBUG) {
                                    console.log('--- FULL CSV DEBUG OUTPUT ---');
                                    console.log(debugLines.join('\n'));
                                    console.log('--- END CSV DEBUG OUTPUT ---');
                                }
                                resolve();
                            }
                        } else {
                            const branchEntry = result.rows.item(0);
                            const row = await JSONTransformerService.getBranchCSVRow(
                                branchEntry,
                                branch,
                                JSON.parse(branchEntry.answers),
                                false
                            );

                            //write entry to file on native platform
                            if (Capacitor.isNativePlatform()) {
                                try {
                                    await writeFileService.appendCSVRow(
                                        headers,
                                        row,
                                        branch.formRef,
                                        offset,
                                        branch.branchRef,
                                        directory
                                    );
                                } catch (error) {
                                    reject(error);
                                    return;
                                }
                            }

                            if (PARAMETERS.DEBUG) {
                                debugLines.push(row);
                            }

                            // Update progress
                            const progress = rootStore.progressExport;
                            notificationService.setProgressExport({
                                total: progress.total,
                                done: progress.done + 1
                            });

                            //next entry
                            offset++;
                            try {
                                await getBranchEntry(offset);
                            } catch (error) {
                                reject(error);
                            }
                        }
                    }

                    //get all branch entries for this branch
                    //recursively, get 1 entry, write as csv row, get next one
                    //1 file per each branch
                    offset = 0; //<-- reset offset for db query
                    try {
                        await getBranchEntry(offset);
                    } catch (error) {
                        reject(error);
                    }
                }
            }());
        });
    },
    async exportMedia(projectRef, projectSlug, directory = Directory.Documents) {
        try {
            await mediaDirsService.removeExternalMediaDirs(projectSlug, directory);
            await exportMediaService.execute(projectRef, projectSlug, directory);
        } catch (error) {
            console.log(error);
            throw error;
        }
    },
    async exportEntriesZipArchive(projectRef, projectSlug) {
        //Ignore double taps while an export is already running
        if (isExporting) {
            return PARAMETERS.SHARE_STATUS.NOT_SHARED;
        }
        const rootStore = useRootStore();
        const language = rootStore.language;
        //no mapping: nothing to name the CSV columns after, so tell the user to
        //update the project instead of starting a doomed export
        if (!this.hasExportMapping()) {
            await this.showMissingMappingAlert();
            return PARAMETERS.SHARE_STATUS.NOT_SHARED;
        }
        isExporting = true;
        //cleanup paths: assigned once setup succeeds, so the finally can skip
        //cleanup for setup that never completed
        let archiveDirectory = null;
        let archivePath = null;
        let zipFileName = null;

        try {
            const projectName = projectModel.getProjectName();
            archiveDirectory = mediaDirsService.getRelativeDataDirectoryForCapacitorFilesystem();
            archivePath = utilsService.getExportPath(projectSlug, archiveDirectory); // ← not hardcoded
            const dateOnly = new Date().toISOString().split('T')[0];
            zipFileName = `Epicollect5_${projectSlug}_${dateOnly}.zip`;

            // Get total entries count for progress bar
            const totalEntries = await databaseSelectService.countAllEntries(projectRef);
            const totalBranchEntries = await databaseSelectService.countAllBranchEntries(projectRef);
            const totalMedia = await databaseSelectService.countAllMedia(projectRef);
            let total = totalEntries + totalBranchEntries + totalMedia;
            const buffer = total > 0 ? Math.ceil(total * 0.10) : 0; // 10% buffer
            total += buffer; // Add buffer to total for progress bar

            notificationService.setProgressExport({total, done: 0});

            await notificationService.showProgressExportModal(); // Use the showModal from the composable

            await deleteFileService.removeDirectoryIfExists(
                archivePath,
                archiveDirectory
            );

            // Write everything directly to Data/archive/
            await exportService.exportHierarchyEntries(projectRef, archiveDirectory);
            await exportService.exportBranchEntries(projectRef, archiveDirectory);
            await exportService.exportMedia(projectRef, projectSlug, archiveDirectory);

            // Update progress for media files
            const progress = rootStore.progressExport;
            notificationService.setProgressExport({
                total: progress.total,
                done: progress.done + totalMedia
            });

            // Zip from Data/archive/ → Cache
            const sourceResult = await Filesystem.getUri({
                directory: archiveDirectory,
                path: archivePath
            });
            const destResult = await Filesystem.getUri({
                directory: Directory.Cache,
                path: zipFileName
            });

            const sourcePath = sourceResult.uri.replace('file://', '');
            const destPath = destResult.uri.replace('file://', '');

            await CapacitorZip.zip({
                source: sourcePath,
                destination: destPath
            });

            // Update progress to 100%
            notificationService.setProgressExport({
                total: total,
                done: total
            });

            // Ensure user sees 100% before modal disappears
            await utilsService.delay(2 * PARAMETERS.DELAY_LONG);
            await notificationService.hideProgressExportModal();

            let shareStatus = PARAMETERS.SHARE_STATUS.SHARED;
            try {
                await Share.share({
                    title: `Epicollect5 -- ${projectName}`,
                    url: destResult.uri
                });
            } catch (shareError) {
                const msg = (shareError?.message ?? String(shareError)).toLowerCase();
                if (msg.includes('cancel')) {
                    // User dismissed — not an error
                    shareStatus = PARAMETERS.SHARE_STATUS.NOT_SHARED;
                } else if (msg.includes('sharing is in progress') || msg.includes('already sharing')) {
                    //Native share sheet already open (e.g. overlapping exports
                    //or share from elsewhere): benign, not an error
                    shareStatus = PARAMETERS.SHARE_STATUS.NOT_SHARED;
                } else {
                    // noinspection ExceptionCaughtLocallyJS
                    throw shareError;
                }
            }

            return shareStatus;

        } catch (error) {
            console.error('Archive failed:', error);
            rollbarService.critical(error);
            await notificationService.hideProgressExportModal();
            await notificationService.showAlert(STRINGS[language].labels.unknown_error);
            return false;
        } finally {
            try {
                // Always cleanup and ensure the modal flag is reset
                // (hide is idempotent when the modal was never shown or already hidden)
                await notificationService.hideProgressExportModal();
                if (archivePath !== null) {
                    await deleteFileService.removeDirectoryIfExists(
                        archivePath,
                        archiveDirectory
                    );
                }
                if (zipFileName !== null) {
                    await Filesystem.deleteFile({
                        path: zipFileName,
                        directory: Directory.Cache
                    }).catch((error) => {
                        console.log('No zip file to remove:', error);
                    });
                }
            } finally {
                //release the lock even if cleanup fails: a stuck lock would
                //block both export actions for the rest of the session
                isExporting = false;
            }
        }
    },

    async sendToDevice(projectRef, projectSlug) {
        //Ignore double taps while an export is already running
        if (isExporting) {
            return null;
        }
        const rootStore = useRootStore();
        const language = rootStore.language;
        //no mapping: nothing to name the CSV columns after, so tell the user to
        //update the project instead of starting a doomed export
        if (!this.hasExportMapping()) {
            await this.showMissingMappingAlert();
            return null;
        }
        isExporting = true;
        const documentsDirectory = Directory.Documents;
        //assigned once setup succeeds, so the finally can skip cleanup for
        //setup that never completed
        let deviceExportPath = null;
        let success = true; // Assume success unless an error occurs

        try {
            //Ask before any work: the plugin would otherwise request the permission
            //from inside the first file operation, after the modal is shown and the
            //previous export has been deleted
            const permission = await Filesystem.requestPermissions();
            if (permission.publicStorage !== 'granted') {
                throw new Error(STRINGS[language].labels.missing_permission);
            }

            deviceExportPath = utilsService.getExportPath(projectSlug, documentsDirectory);

            // Get total entries count for progress bar
            const totalEntries = await databaseSelectService.countAllEntries(projectRef);
            const totalBranchEntries = await databaseSelectService.countAllBranchEntries(projectRef);
            const totalMedia = await databaseSelectService.countAllMedia(projectRef);
            const total = totalEntries + totalBranchEntries + totalMedia;

            notificationService.setProgressExport({total, done: 0});
            await notificationService.showProgressExportModal(); // Use the showModal from the composable

            await deleteFileService.removeDirectoryIfExists(
                deviceExportPath,
                documentsDirectory
            );


            // Write everything directly to Documents/Epicollect5/project_slug/
            await exportService.exportHierarchyEntries(projectRef, documentsDirectory);
            await exportService.exportBranchEntries(projectRef, documentsDirectory);
            //Export media last as it can be the most time-consuming, and we want the progress bar to reflect that
            await exportService.exportMedia(projectRef, projectSlug, documentsDirectory);
            // Update progress for media files
            const progress = rootStore.progressExport;
            notificationService.setProgressExport({
                total: progress.total,
                done: progress.done + totalMedia
            });

            // Update progress to 100%n with a slight delay
            // to ensure the user sees the completed state
            // before the modal disappears
            await utilsService.delay(PARAMETERS.DELAY_LONG);

            notificationService.setProgressExport({
                total: total,
                done: total
            });

            return deviceExportPath; // Return the path to the exported files
        } catch (error) {
            success = false;
            const labels = STRINGS[language].labels;
            //a denied permission is a user choice: tell them what to do and do
            //not report it as a failure
            if (isStoragePermissionDenied(error, labels.missing_permission)) {
                throw new Error(labels.missing_permission);
            }
            console.error('Send to device failed:', error);
            //an unwritable export folder is a device condition the user is
            //alerted about below, not a defect worth a critical report
            if (!isExportFolderNotWritableError(error)) {
                rollbarService.critical(error);
            }
            const message = isExportFolderNotWritableError(error)
                ? STRINGS[language].labels.export_folder_not_writable
                : labels.unknown_error;
            const exportError = new Error(message);
            if (isExportFolderNotWritableError(error)) {
                exportError.code = PARAMETERS.EXPORT_FOLDER_NOT_WRITABLE;
            }
            throw exportError;
        } finally {
            try {
                // Dismiss the modal
                await notificationService.hideProgressExportModal();
                if (!success && deviceExportPath !== null) {
                    try {
                        await deleteFileService.removeDirectoryIfExists(
                            deviceExportPath,
                            documentsDirectory
                        );
                    } catch (cleanupError) {
                        console.log('Cleanup failed:', cleanupError);
                        // Log the cleanup error, but don't re-throw as the original export failed anyway
                    }
                }
            } finally {
                //release the lock even if cleanup fails: a stuck lock would
                //block both export actions for the rest of the session
                isExporting = false;
            }
        }
    }
};
