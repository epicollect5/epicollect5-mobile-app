import { describe, it, expect, beforeEach, vi } from 'vitest';
import { branchEntryService } from '@/services/entry/branch-entry-service';
import { mediaService } from '@/services/entry/media-service';
import { entriesDownloadProgressService } from '@/services/utilities/entries-download-progress-service';
import { PARAMETERS } from '@/config';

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
        getExtraForm: vi.fn(() => ({})),
        getExtraInputs: vi.fn(() => ({})),
        getBranches: vi.fn(() => []),
        getBranchMediaQuestions: vi.fn(() => [])
    }
}));

vi.mock('@/services/utilities/json-transformer-service', () => ({
    JSONTransformerService: {
        //identity: the queue assertions below read the parsed entry as built
        makeJsonEntry: vi.fn((entryType, entry) => entry)
    }
}));

//a remote branch edit uploads straight away
vi.mock('@/services/web-service', () => ({
    webService: {
        uploadEntryPWA: vi.fn()
    }
}));

vi.mock('@/services/entry/entry-common-service', () => ({
    entryCommonService: {
        setEntryTitle: vi.fn()
    }
}));

vi.mock('@/services/database/database-insert-service', () => ({
    databaseInsertService: {
        insertEntry: vi.fn(),
        insertTempBranchEntry: vi.fn().mockResolvedValue(),
        insertUniqueAnswers: vi.fn().mockResolvedValue(),
        moveBranchEntries: vi.fn().mockResolvedValue(),
        insertMedia: vi.fn().mockResolvedValue()
    }
}));

vi.mock('@/services/database/database-delete-service', () => ({
    databaseDeleteService: {
        deleteMediaFiles: vi.fn().mockResolvedValue()
    }
}));

vi.mock('@/services/entry/media-service', () => ({
    mediaService: {
        saveMedia: vi.fn().mockResolvedValue(),
        getEntryStoredMedia: vi.fn().mockResolvedValue({}),
        getEntryStoredMediaPWA: vi.fn().mockResolvedValue({})
    }
}));

vi.mock('@/services/filesystem/delete-file-service', () => ({
    deleteFileService: {
        removeFiles: vi.fn().mockResolvedValue()
    }
}));

vi.mock('@/services/filesystem/move-file-service', () => ({
    moveFileService: {
        moveToAppProjectDir: vi.fn().mockResolvedValue()
    }
}));

vi.mock('@/services/utilities/entries-download-progress-service', () => ({
    entriesDownloadProgressService: {
        clearProject: vi.fn()
    }
}));

const capacitorMock = vi.hoisted(() => ({ isNativePlatform: vi.fn(() => true) }));

vi.mock('@capacitor/core', () => ({ Capacitor: capacitorMock }));

describe('branchEntryService.saveEntry', () => {

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('clears the project download progress when saving a branch entry', async () => {
        await branchEntryService.saveEntry(0);

        expect(entriesDownloadProgressService.clearProject).toHaveBeenCalledWith('project-ref');
        expect(entriesDownloadProgressService.clearProject).toHaveBeenCalledTimes(1);
    });
});

describe('branchEntryService.saveEntry persistence scope', () => {

    beforeEach(() => {
        vi.clearAllMocks();
    });

    function initBranchEntry(answers) {
        return import('@/models/branch-entry-model.js').then(({ branchEntryModel }) => {
            branchEntryModel.initialise({
                entry_uuid: 'branch-1',
                owner_entry_uuid: 'parent-1',
                owner_input_ref: 'branch-owner',
                form_ref: 'form-1',
                parent_form_ref: 'form-1',
                project_ref: 'project-ref',
                answers,
                media: {},
                title: '',
                synced: 2,
                synced_error: '',
                can_edit: 1,
                created_at: '',
                is_remote: 0
            });
            return branchEntryModel;
        });
    }

    it('persists text edits to temp tables only, never to main tables', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const { databaseInsertService } = await import('@/services/database/database-insert-service');
        useRootStore.mockReturnValue({ queueFilesToDelete: [] });
        await initBranchEntry({ 'q-text': { answer: 'hello' } });

        await branchEntryService.saveEntry(0);

        expect(databaseInsertService.insertTempBranchEntry).toHaveBeenCalledWith(
            expect.objectContaining({ answers: { 'q-text': { answer: 'hello' } } }),
            0
        );
        expect(databaseInsertService.insertEntry).not.toHaveBeenCalled();
        expect(databaseInsertService.moveBranchEntries).not.toHaveBeenCalled();
    });

    it('blanks its own queued answer at save, skipping foreign items', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        useRootStore.mockReturnValue({
            queueFilesToDelete: [
                { inputRef: 'b-photo', filenameStored: 'b-photo.jpg', file_path: '/p/', project_ref: 'project-ref', file_name: 'b-photo.jpg' },
                { inputRef: 'hierarchy-photo', filenameStored: 'h-photo.jpg', file_path: '/p/', project_ref: 'project-ref', file_name: 'h-photo.jpg' }
            ]
        });
        const branchEntryModel = await initBranchEntry({ 'b-photo': { answer: 'b-photo.jpg' } });

        await branchEntryService.saveEntry(0);

        expect(branchEntryModel.answers['b-photo'].answer).toBe('');
    });

    it('leaves already-blanked answers and the queue alone on a re-save (typo fix)', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const { databaseInsertService } = await import('@/services/database/database-insert-service');
        const { mediaService } = await import('@/services/entry/media-service');
        const queued = [
            { inputRef: 'b-photo', filenameStored: 'b-photo.jpg', file_path: '/p/', project_ref: 'project-ref', file_name: 'b-photo.jpg' },
            { inputRef: 'b-video', filenameStored: 'b-video.mp4', file_path: '/p/', project_ref: 'project-ref', file_name: 'b-video.mp4' }
        ];
        const store = { queueFilesToDelete: [...queued] };
        useRootStore.mockReturnValue(store);
        //re-edit after a save: the staged answers already reflect the deletions
        const branchEntryModel = await initBranchEntry({ 'b-photo': { answer: '' }, 'b-video': { answer: '' } });

        await branchEntryService.saveEntry(0);

        //blanking is a no-op (stored filename no longer matches), the temp entry
        //re-stages, and both deletions stay queued for the hierarchy save
        expect(branchEntryModel.answers['b-photo'].answer).toBe('');
        expect(branchEntryModel.answers['b-video'].answer).toBe('');
        expect(store.queueFilesToDelete).toEqual(queued);
        expect(databaseInsertService.insertTempBranchEntry).toHaveBeenCalled();
        expect(mediaService.saveMedia).toHaveBeenCalled();
    });

    it('end-to-end: branch save defers deletion, hierarchy save executes it', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const actual = await vi.importActual('@/services/entry/media-service');
        const { deleteFileService } = await import('@/services/filesystem/delete-file-service');
        const { databaseDeleteService } = await import('@/services/database/database-delete-service');
        mediaService.saveMedia.mockImplementation((...args) => actual.mediaService.saveMedia(...args));
        const store = {
            language: 'en',
            tempDir: '/tmp/',
            queueFilesToDelete: [
                { inputRef: 'b-photo', filenameStored: 'b-photo.jpg', file_path: '/p/', project_ref: 'project-ref', file_name: 'b-photo.jpg' }
            ]
        };
        useRootStore.mockReturnValue(store);
        const branchEntryModel = await initBranchEntry({ 'b-photo': { answer: 'b-photo.jpg' } });

        //phase 1: branch save blanks the answer but deletes nothing
        await branchEntryService.saveEntry(1);
        expect(branchEntryModel.answers['b-photo'].answer).toBe('');
        expect(deleteFileService.removeFiles).not.toHaveBeenCalled();
        expect(store.queueFilesToDelete).toHaveLength(1);

        //phase 2: hierarchy save executes the deferred deletion project-wide
        await actual.mediaService.saveMedia({ isBranch: false, entryUuid: 'parent-1', media: {} }, 1);
        expect(deleteFileService.removeFiles).toHaveBeenCalledTimes(1);
        expect(databaseDeleteService.deleteMediaFiles).toHaveBeenCalledWith('project-ref', ['b-photo.jpg']);
        expect(store.queueFilesToDelete).toEqual([]);

        mediaService.saveMedia.mockReset();
        mediaService.saveMedia.mockResolvedValue();
    });
});

describe('branchEntryService.discardBranchDeleteQueue', () => {

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('removes only the quitting branch entry items, preserving sibling and hierarchy items', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const store = {
            queueFilesToDelete: [
                { inputRef: 'branch-photo', entryUuid: 'branch-a', file_name: 'a.jpg' },
                { inputRef: 'branch-photo', entryUuid: 'branch-b', file_name: 'b.jpg' },
                { inputRef: 'hierarchy-photo', file_name: 'h.jpg' },
                { inputRef: 'branch-photo', file_name: 'legacy.jpg' }
            ]
        };
        useRootStore.mockReturnValueOnce(store);
        branchEntryService.entry = { entryUuid: 'branch-b', formRef: 'form-ref', ownerInputRef: 'branch-owner' };

        branchEntryService.discardBranchDeleteQueue();

        expect(store.queueFilesToDelete).toEqual([
            { inputRef: 'branch-photo', entryUuid: 'branch-a', file_name: 'a.jpg' },
            { inputRef: 'hierarchy-photo', file_name: 'h.jpg' },
            { inputRef: 'branch-photo', file_name: 'legacy.jpg' }
        ]);
    });

    it('leaves an empty queue untouched', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const store = { queueFilesToDelete: [] };
        useRootStore.mockReturnValueOnce(store);
        branchEntryService.entry = { entryUuid: 'branch-b', formRef: 'form-ref', ownerInputRef: 'branch-owner' };

        branchEntryService.discardBranchDeleteQueue();

        expect(store.queueFilesToDelete).toEqual([]);
    });

    it('leaves the queue untouched when the entry has no uuid', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const queued = { inputRef: 'branch-photo', entryUuid: 'branch-a', file_name: 'a.jpg' };
        const store = { queueFilesToDelete: [queued] };
        useRootStore.mockReturnValueOnce(store);
        branchEntryService.entry = {};

        branchEntryService.discardBranchDeleteQueue();

        expect(store.queueFilesToDelete).toEqual([queued]);
    });

    it('end-to-end: quitting the branch discards its queue so hierarchy save deletes nothing', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const actual = await vi.importActual('@/services/entry/media-service');
        const { deleteFileService } = await import('@/services/filesystem/delete-file-service');
        const { databaseDeleteService } = await import('@/services/database/database-delete-service');
        const { databaseInsertService } = await import('@/services/database/database-insert-service');
        const { moveFileService } = await import('@/services/filesystem/move-file-service');
        const { projectModel } = await import('@/models/project-model.js');
        mediaService.saveMedia.mockImplementation((...args) => actual.mediaService.saveMedia(...args));
        const store = {
            language: 'en',
            tempDir: '/tmp/',
            queueFilesToDelete: [
                { inputRef: 'b-photo', entryUuid: 'branch-1', filenameStored: 'b-photo.jpg', file_path: '/p/', project_ref: 'project-ref', file_name: 'b-photo.jpg' }
            ]
        };
        useRootStore.mockReturnValue(store);
        branchEntryService.entry = { entryUuid: 'branch-1', formRef: 'form-ref', ownerInputRef: 'branch-owner' };

        //quit the branch without saving: its queued deletion is discarded
        branchEntryService.discardBranchDeleteQueue();
        expect(store.queueFilesToDelete).toEqual([]);

        //hierarchy save deletes nothing queued but still moves its own new file
        await actual.mediaService.saveMedia({
            isBranch: false,
            entryUuid: 'parent-1',
            projectRef: 'project-ref',
            media: { 'parent-1': { 'h-photo': { cached: 'h-photo.jpg', stored: '', type: 'photo' } } }
        }, 1);
        expect(deleteFileService.removeFiles).not.toHaveBeenCalled();
        expect(databaseDeleteService.deleteMediaFiles).not.toHaveBeenCalled();
        expect(moveFileService.moveToAppProjectDir).toHaveBeenCalledWith('/tmp/h-photo.jpg', 'h-photo.jpg', 'photo', 'project-ref');
        expect(databaseInsertService.insertMedia).toHaveBeenCalled();

        mediaService.saveMedia.mockReset();
        mediaService.saveMedia.mockResolvedValue();
    });
});

describe('branchEntryService.setUpExisting media agreement', () => {

    beforeEach(() => {
        vi.clearAllMocks();
        capacitorMock.isNativePlatform.mockReturnValue(true);
    });

    function branchEntry(answers) {
        return {
            entryUuid: 'branch-1',
            ownerEntryUuid: 'parent-1',
            ownerInputRef: 'branch-owner',
            formRef: 'form-1',
            isBranch: true,
            answers
        };
    }

    async function mockBranchInputs() {
        const { projectModel } = await import('@/models/project-model.js');
        projectModel.getBranches.mockReturnValue([]);
        projectModel.getExtraInputs.mockReturnValue({ 'branch-owner': { data: {} } });
    }

    it('hides stored files whose answer was blanked (deletion deferred to hierarchy save)', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        useRootStore.mockReturnValue({ isPWA: false });
        await mockBranchInputs();
        mediaService.getEntryStoredMedia.mockResolvedValue({
            'branch-1': {
                'b-photo': { cached: '', stored: 'gone.jpg', type: 'photo' },
                'b-video': { cached: '', stored: 'kept.mp4', type: 'video' }
            }
        });

        await branchEntryService.setUpExisting(branchEntry({
            'b-photo': { answer: '' },
            'b-video': { answer: 'kept.mp4' }
        }));

        //blanked answer: no file to show, retakes mint a fresh name instead of
        //reusing the doomed one; live answer keeps its stored file for reuse
        expect(branchEntryService.entry.media['branch-1']['b-photo']).toBeUndefined();
        expect(branchEntryService.entry.media['branch-1']['b-video']).toEqual({
            cached: '',
            stored: 'kept.mp4',
            type: 'video'
        });
    });

    it('leaves media untouched when no answer is blanked', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        useRootStore.mockReturnValue({ isPWA: false });
        await mockBranchInputs();
        const stored = {
            'branch-1': {
                'b-photo': { cached: '', stored: 'live.jpg', type: 'photo' }
            }
        };
        mediaService.getEntryStoredMedia.mockResolvedValue(stored);

        await branchEntryService.setUpExisting(branchEntry({ 'b-photo': { answer: 'live.jpg' } }));

        expect(branchEntryService.entry.media).toEqual(stored);
    });

    it('fails open (media kept) when answers are missing', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        useRootStore.mockReturnValue({ isPWA: false });
        await mockBranchInputs();
        const stored = {
            'branch-1': {
                'b-photo': { cached: '', stored: 'live.jpg', type: 'photo' }
            }
        };
        mediaService.getEntryStoredMedia.mockResolvedValue(stored);

        await branchEntryService.setUpExisting(branchEntry());

        expect(branchEntryService.entry.media).toEqual(stored);
    });

    it('hides blanked answers from PWA stored media too', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        useRootStore.mockReturnValue({ isPWA: true });
        capacitorMock.isNativePlatform.mockReturnValue(false);
        await mockBranchInputs();
        mediaService.getEntryStoredMediaPWA.mockResolvedValue({
            'branch-1': {
                'b-photo': { filenamePWA: { cached: '', stored: 'gone.jpg' } }
            }
        });

        await branchEntryService.setUpExisting(branchEntry({ 'b-photo': { answer: '' } }));

        expect(branchEntryService.entry.media['branch-1']['b-photo']).toBeUndefined();
    });

    it('rejects when the stored media cannot be loaded', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        useRootStore.mockReturnValue({ isPWA: false });
        await mockBranchInputs();
        mediaService.getEntryStoredMedia.mockRejectedValue(new Error('db gone'));

        await expect(branchEntryService.setUpExisting(branchEntry({}))).rejects.toThrow('db gone');
    });
});

describe('branchEntryService.removeTempBranches', () => {

    beforeEach(() => {
        vi.clearAllMocks();
        branchEntryService.action = PARAMETERS.ENTRY_ADD;
        branchEntryService.entry = {};
    });

    it('on PWA quit, removes only the quitting branch, preserving saved sibling branches', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const store = {
            isPWA: true,
            queueTempBranchEntriesPWA: {
                'input-1': [{ id: 'branch-a' }, { id: 'branch-b' }, { id: 'branch-c' }]
            }
        };
        useRootStore.mockReturnValueOnce(store);
        branchEntryService.entry = { entryUuid: 'branch-b', ownerInputRef: 'input-1' };

        await branchEntryService.removeTempBranches();

        expect(store.queueTempBranchEntriesPWA['input-1']).toEqual([
            { id: 'branch-a' },
            { id: 'branch-c' }
        ]);
    });

    it('on PWA quit, keeps queues of other input refs and drops the emptied one', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const store = {
            isPWA: true,
            queueTempBranchEntriesPWA: {
                'input-1': [{ id: 'branch-b' }],
                'input-2': [{ id: 'branch-x' }]
            }
        };
        useRootStore.mockReturnValueOnce(store);
        branchEntryService.entry = { entryUuid: 'branch-b', ownerInputRef: 'input-1' };

        await branchEntryService.removeTempBranches();

        expect(store.queueTempBranchEntriesPWA).not.toHaveProperty('input-1');
        expect(store.queueTempBranchEntriesPWA['input-2']).toEqual([{ id: 'branch-x' }]);
    });

    it('on PWA quit of an edited branch, leaves the queue untouched', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const store = {
            isPWA: true,
            queueTempBranchEntriesPWA: {
                'input-1': [{ id: 'branch-a' }]
            }
        };
        useRootStore.mockReturnValueOnce(store);
        branchEntryService.action = PARAMETERS.ENTRY_EDIT;
        branchEntryService.entry = { entryUuid: 'branch-a', ownerInputRef: 'input-1' };

        await branchEntryService.removeTempBranches();

        expect(store.queueTempBranchEntriesPWA['input-1']).toEqual([{ id: 'branch-a' }]);
    });
});

describe('branchEntryService.saveEntryPWA', () => {

    beforeEach(() => {
        vi.clearAllMocks();
    });

    function editedBranchEntry(answers) {
        return {
            entryUuid: 'branch-a',
            parentEntryUuid: 'parent-1',
            ownerEntryUuid: 'parent-1',
            ownerInputRef: 'input-1',
            formRef: 'form-1',
            parentFormRef: '',
            title: 'Branch A',
            answers
        };
    }

    it('replaces the queued branch with the edited answers on an explicit save', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const store = {
            isPWA: true,
            branchEditType: PARAMETERS.PWA_BRANCH_LOCAL,
            queueBranchUploadErrorsPWA: {},
            queueTempBranchEntriesPWA: {
                'input-1': [{ id: 'branch-a', branch_entry: { title: 'Branch A' } }]
            }
        };
        useRootStore.mockReturnValueOnce(store);
        branchEntryService.action = PARAMETERS.ENTRY_EDIT;
        branchEntryService.entry = editedBranchEntry({ 'q-text': { answer: 'saved-edit' } });

        await branchEntryService.saveEntryPWA();

        const queue = store.queueTempBranchEntriesPWA['input-1'];
        expect(queue).toHaveLength(1);
        expect(JSON.parse(queue[0].answers)).toEqual({ 'q-text': { answer: 'saved-edit' } });
    });

    it('appends a new branch to the queue without touching the queued siblings', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const sibling = { id: 'branch-b', branch_entry: { title: 'Branch B' } };
        const store = {
            isPWA: true,
            branchEditType: PARAMETERS.PWA_BRANCH_LOCAL,
            queueBranchUploadErrorsPWA: {},
            queueTempBranchEntriesPWA: {
                'input-1': [sibling]
            }
        };
        useRootStore.mockReturnValueOnce(store);
        branchEntryService.action = PARAMETERS.ENTRY_ADD;
        branchEntryService.entry = editedBranchEntry({ 'q-text': { answer: 'new-branch' } });
        branchEntryService.entry.entryUuid = 'branch-new';

        await branchEntryService.saveEntryPWA();

        const queue = store.queueTempBranchEntriesPWA['input-1'];
        expect(queue).toHaveLength(2);
        expect(queue[0]).toBe(sibling);
        expect(JSON.parse(queue[1].answers)).toEqual({ 'q-text': { answer: 'new-branch' } });
    });

    //the server keeps the payload created_at in the entry json, the one the
    //data viewer shows: an edit must send the original value back
    it('uploads a remote branch edit with its original created_at', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        const { webService } = await import('@/services/web-service');
        const createdAt = '2024-02-12T11:32:32.000Z';
        const store = {
            isPWA: true,
            branchEditType: PARAMETERS.PWA_BRANCH_REMOTE,
            queueBranchUploadErrorsPWA: {},
            queueTempBranchEntriesPWA: {}
        };
        useRootStore.mockReturnValueOnce(store);
        webService.uploadEntryPWA.mockResolvedValue({});
        branchEntryService.action = PARAMETERS.ENTRY_EDIT;
        branchEntryService.entry = editedBranchEntry({ 'q-text': { answer: 'saved-edit' } });
        branchEntryService.entry.createdAt = createdAt;

        await branchEntryService.saveEntryPWA();

        expect(webService.uploadEntryPWA)
            .toHaveBeenCalledWith('test-slug', expect.objectContaining({ created_at: createdAt }));
    });

    it('stamps created_at at save time for a new branch', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        // A new branch is set up with an empty created_at...
        const store = {
            isPWA: true,
            branchEditType: PARAMETERS.PWA_BRANCH_LOCAL,
            queueBranchUploadErrorsPWA: {},
            queueTempBranchEntriesPWA: {}
        };
        useRootStore.mockReturnValueOnce(store);
        branchEntryService.action = PARAMETERS.ENTRY_ADD;
        branchEntryService.entry = editedBranchEntry({ 'q-text': { answer: 'new-branch' } });
        branchEntryService.entry.createdAt = '';

        await branchEntryService.saveEntryPWA();

        // ...so it is stamped when it is saved
        expect(store.queueTempBranchEntriesPWA['input-1'][0].created_at)
            .toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    });

    it('keeps the first stamp when a queued branch is edited again', async () => {
        const { useRootStore } = await import('@/stores/root-store');
        // The branch list hands the queued entry's created_at to the editor
        // (BranchPwa.editBranchPWA), so a re-save must not stamp a new one
        const firstStamp = '2024-02-12T11:32:32.000Z';
        const store = {
            isPWA: true,
            branchEditType: PARAMETERS.PWA_BRANCH_LOCAL,
            queueBranchUploadErrorsPWA: {},
            queueTempBranchEntriesPWA: {
                'input-1': [{ id: 'branch-a', branch_entry: { title: 'Branch A' } }]
            }
        };
        useRootStore.mockReturnValueOnce(store);
        branchEntryService.action = PARAMETERS.ENTRY_EDIT;
        branchEntryService.entry = editedBranchEntry({ 'q-text': { answer: 'saved-edit' } });
        branchEntryService.entry.createdAt = firstStamp;

        await branchEntryService.saveEntryPWA();

        expect(store.queueTempBranchEntriesPWA['input-1'][0].created_at).toBe(firstStamp);
    });
});
