import { describe, it, expect, beforeEach, vi } from 'vitest';
import { entryService } from '@/services/entry/entry-service';
import { entriesDownloadProgressService } from '@/services/utilities/entries-download-progress-service';

vi.mock('@/stores/root-store', () => ({
    useRootStore: vi.fn(() => ({
        queueFilesToDelete: []
    }))
}));

vi.mock('@/models/project-model.js', () => ({
    projectModel: {
        getProjectRef: vi.fn(() => 'project-ref'),
        getSlug: vi.fn(() => 'test-slug'),
        getLastUpdated: vi.fn(() => 'v1'),
        hasInitialised: vi.fn(() => true),
        getExtraForm: vi.fn(() => ({ details: { ref: 'form-ref', name: 'Form' }, inputs: [] })),
        getExtraInputs: vi.fn(() => ({})),
        getFormIndex: vi.fn(() => 0),
        getFormInputs: vi.fn(() => []),
        getFormBranches: vi.fn(() => ({})),
        hasLocation: vi.fn(() => false)
    }
}));

vi.mock('@/models/form-model.js', () => ({
    formModel: {
        initialise: vi.fn(),
        getName: vi.fn(() => ''),
        inputs: []
    }
}));

vi.mock('@capacitor/core', () => ({
    Capacitor: {
        isNativePlatform: vi.fn(() => false),
        DEBUG: false
    }
}));

vi.mock('@/services/entry/entry-common-service', () => ({
    entryCommonService: {
        setEntryTitle: vi.fn()
    }
}));

vi.mock('@/services/entry/media-service', () => ({
    mediaService: {
        saveMedia: vi.fn().mockResolvedValue()
    }
}));

vi.mock('@/services/utilities/utils-service', () => ({
    utilsService: {
        getISODateTime: vi.fn(() => '2024-01-01T00:00:00.000Z'),
        arrayGroupBy: vi.fn(() => ({})),
        uuid: vi.fn(() => 'mock-uuid')
    }
}));

vi.mock('@/services/web-service', () => ({
    webService: {
        uploadEntryPWA: vi.fn()
    }
}));

vi.mock('@/services/utilities/json-transformer-service', () => ({
    JSONTransformerService: {
        makeJsonEntry: vi.fn(() => ({}))
    }
}));

vi.mock('@/services/database/database-update-service', () => ({
    databaseUpdateService: {
        unsyncParentEntry: vi.fn().mockResolvedValue()
    }
}));

vi.mock('@/services/database/database-select-service', () => ({
    databaseSelectService: {
        selectParentEntry: vi.fn().mockResolvedValue({rows: {length: 0}}),
        selectTempBranches: vi.fn().mockResolvedValue({rows: {length: 0}})
    }
}));

vi.mock('@/services/database/database-insert-service', () => ({
    databaseInsertService: {
        insertEntry: vi.fn().mockResolvedValue(),
        insertUniqueAnswers: vi.fn().mockResolvedValue(),
        moveBranchEntries: vi.fn().mockResolvedValue(),
        moveUniqueAnswers: vi.fn().mockResolvedValue()
    }
}));

vi.mock('@/services/database/database-delete-service', () => ({
    databaseDeleteService: {
        removeUniqueAnswers: vi.fn().mockResolvedValue(),
        deleteTempBranchEntries: vi.fn().mockResolvedValue(),
        deleteTempUniqueAnswers: vi.fn().mockResolvedValue()
    }
}));

vi.mock('@/services/utilities/entries-download-progress-service', () => ({
    entriesDownloadProgressService: {
        clearProject: vi.fn()
    }
}));

vi.mock('@/services/utilities/rollbar-service', () => ({
    rollbarService: {
        critical: vi.fn()
    }
}));

describe('entryService.saveEntry', () => {

    beforeEach(() => {
        vi.clearAllMocks();
        entryService.entry = {
            canEdit: 1,
            answers: {},
            parentEntryUuid: 'parent-uuid',
            formRef: 'form-ref'
        };
    });

    it('clears the project download progress when saving a child entry', async () => {
        await entryService.saveEntry(0);

        expect(entriesDownloadProgressService.clearProject).toHaveBeenCalledWith('project-ref');
        expect(entriesDownloadProgressService.clearProject).toHaveBeenCalledTimes(1);
    });

    it('does not clear the project download progress when saving a top-level entry', async () => {
        entryService.entry.parentEntryUuid = '';

        await entryService.saveEntry(0);

        expect(entriesDownloadProgressService.clearProject).not.toHaveBeenCalled();
    });

    it('persists edited answers and promotes temp branches on save', async () => {
        const { databaseInsertService } = await import('@/services/database/database-insert-service');
        entryService.entry = {
            canEdit: 1,
            answers: { 'q-text': { answer: 'hello' } },
            parentEntryUuid: '',
            formRef: 'form-ref'
        };

        await entryService.saveEntry(0);

        expect(databaseInsertService.insertEntry).toHaveBeenCalledWith(
            expect.objectContaining({ answers: { 'q-text': { answer: 'hello' } } }),
            0
        );
        expect(databaseInsertService.moveBranchEntries).toHaveBeenCalledTimes(1);
    });

    it('rejects when moving the temp branches fails, so the caller can stop the save', async () => {
        const { databaseInsertService } = await import('@/services/database/database-insert-service');
        const { rollbarService } = await import('@/services/utilities/rollbar-service');
        const error = new Error('database or disk is full');
        databaseInsertService.moveBranchEntries.mockRejectedValueOnce(error);

        await expect(entryService.saveEntry(0)).rejects.toBe(error);

        expect(rollbarService.critical).toHaveBeenCalled();
    });

    it('rejects when moving the temp unique answers fails', async () => {
        const { databaseInsertService } = await import('@/services/database/database-insert-service');
        const error = new Error('database or disk is full');
        databaseInsertService.moveUniqueAnswers.mockRejectedValueOnce(error);

        await expect(entryService.saveEntry(0)).rejects.toBe(error);
    });

    it('rejects when unsyncing the parent entry fails', async () => {
        const { databaseUpdateService } = await import('@/services/database/database-update-service');
        const { databaseInsertService } = await import('@/services/database/database-insert-service');
        const error = new Error('database or disk is full');
        databaseUpdateService.unsyncParentEntry.mockRejectedValueOnce(error);

        await expect(entryService.saveEntry(0)).rejects.toBe(error);

        expect(databaseInsertService.insertEntry).not.toHaveBeenCalled();
    });

    it('skips foreign queued deletions instead of crashing the save', async () => {        const { useRootStore } = await import('@/stores/root-store');
        const staleStore = {
            queueFilesToDelete: [{
                inputRef: 'branch-q1',
                filenameStored: 'branch-photo.jpg',
                file_path: '/data/photos/',
                project_ref: 'project-ref',
                file_name: 'branch-photo.jpg'
            }]
        };
        useRootStore.mockReturnValueOnce(staleStore);
        //parent entry answers never contain a branch inputRef (refs are
        //unique project-wide): previously this threw at answers[ref].answer
        entryService.entry.answers = {};

        await entryService.saveEntry(0);

        expect(entryService.entry.answers).toEqual({});
        const { rollbarService } = await import('@/services/utilities/rollbar-service');
        //a skipped foreign item is handled flow, not an error: no report
        expect(rollbarService.critical).not.toHaveBeenCalled();
    });

    it('reports genuine queue processing errors instead of failing silently', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const { rollbarService } = await import('@/services/utilities/rollbar-service');
        useRootStore.mockReturnValueOnce({
            queueFilesToDelete: [{
                inputRef: 'q1',
                filenameStored: 'photo.jpg',
                file_path: '/data/photos/',
                project_ref: 'project-ref',
                file_name: 'photo.jpg'
            }]
        });
        //corrupt entry shape: answers missing entirely, so even the lookup throws
        entryService.entry.answers = undefined;

        await expect(entryService.saveEntry(0)).rejects.toThrow();

        expect(rollbarService.critical).toHaveBeenCalledWith(expect.any(Error));
    });
});

describe('entryService.removeTempBranches', () => {

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('deletes temp branches and temp unique answers on quit', async () => {
        const { databaseSelectService } = await import('@/services/database/database-select-service');
        const { databaseDeleteService } = await import('@/services/database/database-delete-service');
        databaseSelectService.selectTempBranches.mockResolvedValueOnce({ rows: { length: 1 } });
        entryService.entry = { entryUuid: 'entry-1' };

        await entryService.removeTempBranches();

        expect(databaseDeleteService.removeUniqueAnswers).toHaveBeenCalledTimes(1);
        expect(databaseDeleteService.deleteTempBranchEntries).toHaveBeenCalledTimes(1);
        expect(databaseDeleteService.deleteTempUniqueAnswers).toHaveBeenCalledTimes(1);
    });

    it('resolves without deleting when no temp branches exist', async () => {
        const { databaseSelectService } = await import('@/services/database/database-select-service');
        const { databaseDeleteService } = await import('@/services/database/database-delete-service');
        databaseSelectService.selectTempBranches.mockResolvedValueOnce({ rows: { length: 0 } });
        entryService.entry = { entryUuid: 'entry-1' };

        await entryService.removeTempBranches();

        expect(databaseDeleteService.deleteTempBranchEntries).not.toHaveBeenCalled();
        expect(databaseDeleteService.deleteTempUniqueAnswers).not.toHaveBeenCalled();
    });

    it('on PWA, wipes the whole queue when the parent entry is discarded', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const store = {
            isPWA: true,
            queueTempBranchEntriesPWA: {
                'input-1': [{ id: 'branch-a' }],
                'input-2': [{ id: 'branch-x' }]
            }
        };
        useRootStore.mockReturnValueOnce(store);
        entryService.entry = { entryUuid: 'entry-1' };

        await entryService.removeTempBranches();

        expect(store.queueTempBranchEntriesPWA).toEqual({});
    });
});

describe('entryService.setUpExisting', () => {
    it('resets a stale file delete queue from a previous quit-without-save', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const staleStore = {
            queueFilesToDelete: [{
                inputRef: 'q1',
                filenameStored: 'other-entry-photo.jpg',
                file_path: '/data/photos/',
                project_ref: 'project-ref',
                file_name: 'other-entry-photo.jpg'
            }],
            isPWA: false
        };
        useRootStore.mockReturnValueOnce(staleStore);

        await entryService.setUpExisting({ entryUuid: 'entry1', formRef: 'form-ref' });

        expect(staleStore.queueFilesToDelete).toEqual([]);
    });
});

describe('entryService.setUpNew', () => {
    it('resets a stale file delete queue from a previous quit-without-save', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const staleStore = {
            queueFilesToDelete: [{
                inputRef: 'q1',
                filenameStored: 'other-entry-photo.jpg',
                file_path: '/data/photos/',
                project_ref: 'project-ref',
                file_name: 'other-entry-photo.jpg'
            }]
        };
        useRootStore.mockReturnValueOnce(staleStore);

        entryService.setUpNew('form-ref', '', '');

        expect(staleStore.queueFilesToDelete).toEqual([]);
    });

    it('rejects an unknown form ref before touching the models', async () => {
        //getExtraForm returns {} for a ref missing from the loaded project
        //(empty post-load state, form deleted server-side): previously this
        //crashed inside formModel.initialise reading 'ref' of undefined
        const { projectModel } = await import('@/models/project-model.js');
        const { formModel } = await import('@/models/form-model.js');
        formModel.initialise.mockClear();
        projectModel.getExtraForm.mockReturnValueOnce({});

        let caught;
        try {
            entryService.setUpNew('deleted-form-ref', '', '');
        } catch (error) {
            caught = error;
        }

        expect(caught).toBeInstanceOf(Error);
        expect(caught.message).toContain('deleted-form-ref');
        expect(caught.message).toContain('project-ref');
        expect(caught.formRef).toBe('deleted-form-ref');
        expect(caught.projectRef).toBe('project-ref');
        expect(formModel.initialise).not.toHaveBeenCalled();
    });

    it('rejects an empty form ref when no project is initialised', async () => {
        const { projectModel } = await import('@/models/project-model.js');
        projectModel.getExtraForm.mockReturnValueOnce({});
        projectModel.hasInitialised.mockReturnValueOnce(false);

        let caught;
        try {
            entryService.setUpNew('', '', '');
        } catch (error) {
            caught = error;
        }

        expect(caught).toBeInstanceOf(Error);
        expect(caught.formRef).toBe('');
        expect(caught.projectRef).toBe('');
    });

    it('initialises the form model with the resolved form on the happy path', async () => {
        const { projectModel } = await import('@/models/project-model.js');
        const { formModel } = await import('@/models/form-model.js');
        const form = { details: { ref: 'form-ref', name: 'Form' }, inputs: ['q1'] };
        projectModel.getExtraForm.mockReturnValueOnce(form);

        entryService.setUpNew('form-ref', '', '');

        expect(formModel.initialise).toHaveBeenCalledWith(form);
        expect(entryService.entry.formRef).toBe('form-ref');
    });
});

describe('entryService.hasJumpedBranchOwner', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('reports whether any branch owner input of the entry is jumped', async () => {
        const { projectModel } = await import('@/models/project-model.js');
        projectModel.getFormBranches.mockReturnValue({'branch-ref': [], 'jumped-branch-ref': []});
        entryService.entry = {
            formRef: 'form-ref',
            answers: {
                'branch-ref': {answer: '', was_jumped: false},
                'jumped-branch-ref': {answer: '', was_jumped: false}
            }
        };

        expect(entryService.hasJumpedBranchOwner()).toBe(false);

        entryService.entry.answers['jumped-branch-ref'].was_jumped = true;

        expect(entryService.hasJumpedBranchOwner()).toBe(true);
    });
});

describe('entryService.saveEntryPWA', () => {
    const serverResponse = {
        data: {
            data: {code: 'ec5_237', title: 'Entry successfully uploaded.'}
        }
    };

    function seedHierarchyEntry() {
        entryService.entry = {
            entryUuid: 'entry-uuid',
            parentEntryUuid: '',
            formRef: 'form-ref',
            parentFormRef: '',
            //the owner of the queued 'branch-ref' branches, not jumped
            answers: {
                'branch-ref': {answer: '', was_jumped: false}
            },
            title: 'title'
        };
    }

    beforeEach(() => {
        vi.clearAllMocks();
        seedHierarchyEntry();
    });

    it('resolves the server response when queued branches upload cleanly', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const { webService } = await import('@/services/web-service');
        webService.uploadEntryPWA.mockImplementation((slug, payload) => {
            //the queued local branches are uploaded first (array payload),
            //the hierarchy entry itself last
            return Promise.resolve(Array.isArray(payload) ? {} : serverResponse);
        });
        useRootStore.mockReturnValue({
            queueBranchUploadErrorsPWA: {},
            queueGlobalUploadErrorsPWA: [],
            queueTempBranchEntriesPWA: {
                'branch-ref': [{id: 'branch-uuid-1'}, {id: 'branch-uuid-2'}]
            }
        });

        const response = await entryService.saveEntryPWA();

        //the caller reads response.data.data.title for the success toast: a
        //bare resolve() throws there and misreports the success as a failure
        expect(response).toBe(serverResponse);
    });

    it('resolves the server response when there are no queued branches', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const { webService } = await import('@/services/web-service');
        webService.uploadEntryPWA.mockResolvedValue(serverResponse);
        useRootStore.mockReturnValue({
            queueBranchUploadErrorsPWA: {},
            queueGlobalUploadErrorsPWA: [],
            queueTempBranchEntriesPWA: {}
        });

        const response = await entryService.saveEntryPWA();

        expect(response).toBe(serverResponse);
    });

    it('skips the queued branches owned by a jumped input', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const { webService } = await import('@/services/web-service');
        const uploadedBranchUuids = [];
        webService.uploadEntryPWA.mockImplementation((slug, payload) => {
            //branch payloads are the queued entries as-is, carrying their uuid
            if (payload.id) {
                uploadedBranchUuids.push(payload.id);
            }
            return Promise.resolve(serverResponse);
        });
        //the user queued branches for two branch questions, then changed an
        //earlier answer: a jump now skips the second branch question
        entryService.entry.answers['jumped-branch-ref'] = {answer: '', was_jumped: true};
        const store = {
            queueBranchUploadErrorsPWA: {},
            queueGlobalUploadErrorsPWA: [],
            queueTempBranchEntriesPWA: {
                'branch-ref': [{id: 'branch-uuid-1'}],
                'jumped-branch-ref': [{id: 'branch-uuid-2'}]
            }
        };
        useRootStore.mockReturnValue(store);

        const response = await entryService.saveEntryPWA();

        //the save succeeds and only the branches of the not-jumped owner are
        //uploaded: the server removes the branch entries owned by the jumped
        //input when the entry is saved, re-uploading the queued ones would
        //just re-create them. They are dropped with the rest of the queue
        expect(response).toBe(serverResponse);
        expect(uploadedBranchUuids).toEqual(['branch-uuid-1']);
        expect(store.queueTempBranchEntriesPWA).toEqual({});
    });

    it('resolves without uploading when all queued branches are owned by jumped inputs', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const { webService } = await import('@/services/web-service');
        webService.uploadEntryPWA.mockResolvedValue(serverResponse);
        //the user queued a branch, then went back and changed an earlier
        //answer: a jump now skips the branch question owning the queue
        entryService.entry.answers['branch-ref'] = {answer: '', was_jumped: true};
        const store = {
            queueBranchUploadErrorsPWA: {},
            queueGlobalUploadErrorsPWA: [],
            queueTempBranchEntriesPWA: {
                'branch-ref': [{id: 'branch-uuid-1'}]
            }
        };
        useRootStore.mockReturnValue(store);

        const response = await entryService.saveEntryPWA();

        //only the hierarchy entry is uploaded: an empty branch queue must not
        //pop undefined and POST {data: undefined} (server ec5_269), then crash
        //mapping branchEntry.id in the error handler
        expect(response).toBe(serverResponse);
        expect(webService.uploadEntryPWA).toHaveBeenCalledTimes(1);
        expect(store.queueTempBranchEntriesPWA).toEqual({});
    });

    it('bails out completely when a branch upload fails without a server error shape', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const { webService } = await import('@/services/web-service');
        //1st call: hierarchy entry uploads fine; 2nd call: branch upload rejects
        //with undefined (webService rethrows error.response, undefined when the
        //connection drops) or with a body without the errors envelope
        webService.uploadEntryPWA
            .mockResolvedValueOnce(serverResponse)
            .mockRejectedValueOnce(undefined);
        const store = {
            queueBranchUploadErrorsPWA: {},
            queueGlobalUploadErrorsPWA: [],
            queueTempBranchEntriesPWA: {
                'branch-ref': [{id: 'branch-uuid-1'}, {id: 'branch-uuid-2'}]
            }
        };
        useRootStore.mockReturnValue(store);

        await expect(entryService.saveEntryPWA()).rejects.toBeUndefined();

        //the save stops at the failed branch (no further branch uploads) and
        //the queue stays queued: the retry re-runs hierarchy entry + all branches
        expect(webService.uploadEntryPWA).toHaveBeenCalledTimes(2);
        expect(store.queueTempBranchEntriesPWA).toEqual({
            'branch-ref': [{id: 'branch-uuid-1'}, {id: 'branch-uuid-2'}]
        });
        expect(store.queueBranchUploadErrorsPWA).toEqual({});
    });

    it('bails out completely when the hierarchy entry upload fails without a server error shape', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const { webService } = await import('@/services/web-service');
        //webService rethrows error.response, undefined when the connection
        //drops: the handler must reject with it as-is. A throw here (unguarded
        //error.data.errors) would leave the outer promise pending forever and
        //the save progress dialog stuck on screen
        webService.uploadEntryPWA.mockRejectedValue(undefined);
        useRootStore.mockReturnValue({
            queueBranchUploadErrorsPWA: {},
            queueGlobalUploadErrorsPWA: [],
            queueTempBranchEntriesPWA: {}
        });

        await expect(entryService.saveEntryPWA()).rejects.toBeUndefined();

        //the save stopped at the hierarchy entry (no branch uploads attempted)
        expect(webService.uploadEntryPWA).toHaveBeenCalledTimes(1);
        expect(useRootStore().queueGlobalUploadErrorsPWA).toEqual([]);
    });

    it('caches branch upload errors even when the last-processed branch succeeds', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const { webService } = await import('@/services/web-service');
        const { utilsService } = await import('@/services/utilities/utils-service');
        //uploads pop the queue from the end: the second queue item uploads
        //first and fails with a proper ec5 envelope, the first item uploads
        //last and succeeds. The grouping must still run after the loop
        webService.uploadEntryPWA
            .mockResolvedValueOnce(serverResponse)
            .mockRejectedValueOnce({data: {errors: [{source: 'branch-input-ref', code: 'ec5_22', title: 'not unique'}]}})
            .mockResolvedValueOnce({data: {}});
        utilsService.arrayGroupBy.mockImplementationOnce((arr, keyFn) => {
            return arr.reduce((acc, item) => {
                const key = keyFn(item);
                acc[key] = acc[key] || [];
                acc[key].push(item);
                return acc;
            }, {});
        });
        const store = {
            queueBranchUploadErrorsPWA: {},
            queueGlobalUploadErrorsPWA: [],
            queueTempBranchEntriesPWA: {
                'branch-ref': [{id: 'branch-uuid-1'}, {id: 'branch-uuid-2'}]
            }
        };
        useRootStore.mockReturnValue(store);

        await expect(entryService.saveEntryPWA()).rejects.toEqual({
            data: {
                errors: [
                    {source: 'branch-input-ref', code: 'ec5_22', title: 'not unique', uuid: 'branch-uuid-2'}
                ]
            }
        });

        //the failed branch is flagged for the branch list (hasPWABranchUploadError)
        expect(store.queueBranchUploadErrorsPWA).toEqual({
            'branch-input-ref': [
                {source: 'branch-input-ref', code: 'ec5_22', title: 'not unique', uuid: 'branch-uuid-2'}
            ]
        });
    });

    //the server keeps the payload created_at in the entry json, the one the
    //data viewer shows: an edit must send the original value back or the
    //entry looks re-created at edit time (the column itself is never touched)
    it('keeps the original created_at when editing an existing entry', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const { webService } = await import('@/services/web-service');
        const { JSONTransformerService } = await import('@/services/utilities/json-transformer-service');
        const { PARAMETERS } = await import('@/config');
        const createdAt = '2024-02-12T11:32:32.000Z';
        entryService.entry.createdAt = createdAt;
        webService.uploadEntryPWA.mockResolvedValue(serverResponse);
        useRootStore.mockReturnValue({
            queueBranchUploadErrorsPWA: {},
            queueGlobalUploadErrorsPWA: [],
            queueTempBranchEntriesPWA: {}
        });

        await entryService.saveEntryPWA();

        expect(JSONTransformerService.makeJsonEntry)
            .toHaveBeenCalledWith(PARAMETERS.ENTRY, expect.objectContaining({created_at: createdAt}));
    });

    it('stamps created_at at save time for a new entry', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const { webService } = await import('@/services/web-service');
        const { JSONTransformerService } = await import('@/services/utilities/json-transformer-service');
        const { PARAMETERS } = await import('@/config');
        // A new entry is set up with an empty created_at...
        entryService.setUpNew('form-ref', '', '');
        webService.uploadEntryPWA.mockResolvedValue(serverResponse);
        useRootStore.mockReturnValue({
            queueFilesToDelete: [],
            queueBranchUploadErrorsPWA: {},
            queueGlobalUploadErrorsPWA: [],
            queueTempBranchEntriesPWA: {}
        });

        await entryService.saveEntryPWA();

        // ...so it is stamped when it is saved (the mocked clock)
        expect(JSONTransformerService.makeJsonEntry)
            .toHaveBeenCalledWith(PARAMETERS.ENTRY, expect.objectContaining({created_at: '2024-01-01T00:00:00.000Z'}));
    });
});
