import { projectModel } from '@/models/project-model.js';
import { useRootStore } from '@/stores/root-store';
import { PARAMETERS } from '@/config';
import { STRINGS } from '@/config/strings';
import { formModel } from '@/models/form-model.js';
import { notificationService } from '@/services/notification-service';
import { entryCommonService } from '@/services/entry/entry-common-service';
import { entryService } from '@/services/entry/entry-service';
import { branchEntryService } from '@/services/entry/branch-entry-service';
import { utilsService } from '@/services/utilities/utils-service';
import { fakeAnswerService } from '@/services/entry/fake-answer-service';
import { rollbarService } from '@/services/utilities/rollbar-service';

export async function showFakeRegexWarningIfNeeded () {
    if (!PARAMETERS.DEBUG) {
        return;
    }
    if (fakeAnswerService.failedRegexPatterns.length === 0) {
        return;
    }
    const details = fakeAnswerService.failedRegexPatterns
        .map((failed) => '"' + failed.question + '" (' + failed.regex + ')'
            + (failed.required ? ' [required]' : '')
            + (failed.serverIncompatible ? ' [breaks server validation]' : ''))
        .join('<br>');
    const requiredCount = fakeAnswerService.failedRegexPatterns.filter((failed) => failed.required).length;
    const message = requiredCount > 0
        ? 'Fake answers could not be generated for ' + fakeAnswerService.failedRegexPatterns.length + ' regex question(s) (left empty). Upload may fail for the ' + requiredCount + ' required one(s):<br><br>' + details
        : 'Fake answers could not be generated for ' + fakeAnswerService.failedRegexPatterns.length + ' regex question(s) (left empty):<br><br>' + details;
    await notificationService.showAlert(message, 'Fake regex answers skipped');
}

function _createFakeEntries (params) {
    const { formRef, parentEntryUuid, parentFormRef } = params;

    return new Promise((resolve, reject) => {
        //todo add a popup to ask how many so we do not recompile ;)
        const howManyEntries = PARAMETERS.HOW_MANY_ENTRIES;
        const howManyBranches = PARAMETERS.HOW_MANY_BRANCH_ENTRIES;
        const EPOCH_CREATED_AT = '1970-01-01T12:24:27.000Z';
        const SPREAD_DAYS = 90;
        const EPOCH_EVERY_N = 10;
        let currentBranchIndex;
        const branches = [];

        //the first failure stops the recursive chain (e.g. the database is
        //full): no further entries are saved and the run rejects
        let stopped = false;

        function _onError (error) {
            if (stopped) {
                return;
            }
            stopped = true;
            reject(error);
        }

        function _getDeterministicCreatedAt (index, total) {
            const denominator = Math.max(total - 1, 1);
            const dayOffset = ((index - 1) / denominator) * SPREAD_DAYS;
            const randomDate = new Date(Date.now() - dayOffset * 24 * 60 * 60 * 1000);
            return utilsService.getISODateTime(randomDate);
        }

        // Loop branches and create flat array
        for (const [key] of Object.entries(formModel.formStructure.branch)) {
            branches.push(key);
        }

        function _addFakeBranchEntry (i, j) {
            if (stopped) {
                return;
            }
            // If we have any branches
            if (branches[currentBranchIndex]) {
                console.log(
                    j + '. - adding fake branch for ' + entryService.entry.entryUuid
                );
                // Set up a new entry
                branchEntryService.setUpNew(
                    formModel.formRef,
                    branches[currentBranchIndex],
                    entryService.entry.entryUuid
                );

                const branchInputs = projectModel.getBranches(
                    formModel.formRef,
                    branches[currentBranchIndex]
                );

                // Branch follows its parent: epoch iff the parent entry is epoch,
                // otherwise spread deterministically between today and 90 days back
                if (i % EPOCH_EVERY_N === 0) {
                    branchEntryService.entry.createdAt = EPOCH_CREATED_AT;
                    console.warn(
                        `${i}. - created_at is epoch for BRANCH entry: ${branchEntryService.entry.entryUuid}`
                    );
                } else {
                    branchEntryService.entry.createdAt = _getDeterministicCreatedAt(j, howManyBranches);
                }

                // Add fake answers for all questions in this branch entry
                entryCommonService
                    .addFakeAnswers(
                        branchEntryService.entry,
                        branchInputs.slice(0), //pass copy to keep original array intact
                        j
                    )
                    .then(function () {
                        // Save the entry
                        return branchEntryService.saveEntry(PARAMETERS.SYNCED_CODES.UNSYNCED);
                    })
                    .then(function () {
                        if (j < howManyBranches) {
                            // Increment this branch entry count
                            _addFakeBranchEntry(i, j + 1);
                        } else {
                            // Increment to the next branch
                            currentBranchIndex++;
                            // Reset branch entry count
                            _addFakeBranchEntry(i, 1);
                        }
                    })
                    .catch(_onError);
            } else {
                //Save the whole entry
                entryService
                    .saveEntry(PARAMETERS.SYNCED_CODES.UNSYNCED)
                    .then(function () {
                        console.log(i + '. - fake entry saved - heap: ' + utilsService.getHeapMemoryUsage());
                        if (i < howManyEntries) {
                            _addFakeHierarchyEntry(i + 1);
                        } else {
                            resolve();
                        }
                    })
                    .catch(_onError);
            }
        }

        function _addFakeHierarchyEntry (i) {
            if (stopped) {
                return;
            }

            currentBranchIndex = 0;

            // Set up a new entry
            entryService.setUpNew(formRef, parentEntryUuid, parentFormRef);
            // Add fake answers for all questions in this entry
            console.log(i + '. - adding fake entry for ' + entryService.entry.entryUuid);

            // Every Nth entry keeps the epoch time so we always have some epoch dates;
            // the rest are spread deterministically between today and 90 days back
            if (i % EPOCH_EVERY_N === 0) {
                entryService.entry.createdAt = EPOCH_CREATED_AT;
                console.warn(
                    `${i}. - created_at is epoch for entry: ${entryService.entry.entryUuid}`
                );
            } else {
                entryService.entry.createdAt = _getDeterministicCreatedAt(i, howManyEntries);
            }

            entryCommonService
                .addFakeAnswers(
                    entryService.entry,
                    entryService.form.inputs.slice(0), //pass a copy to keep the original array intact
                    i
                )
                .then(function () {
                    //add branch entries if any
                    _addFakeBranchEntry(i, 1);
                })
                .catch(_onError);
        }

        _addFakeHierarchyEntry(1);
    });
}

export async function addFakeEntries (params) {
    const rootStore = useRootStore();
    const language = rootStore.language;
    const labels = STRINGS[language].labels;

    // Show loader
    await notificationService.showProgressDialog(labels.wait);
    console.log('Fake entries run started - heap: ' + utilsService.getHeapMemoryUsage());
    fakeAnswerService.failedRegexPatterns.length = 0;

    try {
        await _createFakeEntries(params);
        // hide loader
        await notificationService.hideProgressDialog();
        console.log('Fake entries run completed - heap: ' + utilsService.getHeapMemoryUsage());
        await showFakeRegexWarningIfNeeded();
    } catch (error) {
        //a failed run (e.g. no storage left) must stop here and tell the user,
        //not vanish into an unhandled rejection with the loader still up
        console.error(error);
        rollbarService.criticalWithContext(
            'Fake entries run failed',
            error instanceof Error ? error : new Error('Fake entries run failed: ' + JSON.stringify(error))
        );
        await notificationService.hideProgressDialog();
        const message = typeof error === 'string' ? error : error?.message;
        await notificationService.showAlert(message || labels.unknown_error, labels.error);
    }
}
