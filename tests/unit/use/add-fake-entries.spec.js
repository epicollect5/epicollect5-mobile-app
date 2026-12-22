import { describe, it, expect, beforeEach, vi } from 'vitest';
import { addFakeEntries } from '@/use/entries/add-fake-entries';
import { entryService } from '@/services/entry/entry-service';
import { branchEntryService } from '@/services/entry/branch-entry-service';
import { entryCommonService } from '@/services/entry/entry-common-service';
import { notificationService } from '@/services/notification-service';
import { formModel } from '@/models/form-model.js';

vi.mock('@/stores/root-store', () => ({
    useRootStore: vi.fn(() => ({ language: 'en' }))
}));

vi.mock('@/config', () => ({
    PARAMETERS: {
        DEBUG: false,
        HOW_MANY_ENTRIES: 3,
        HOW_MANY_BRANCH_ENTRIES: 2,
        SYNCED_CODES: { UNSYNCED: 0 }
    }
}));

vi.mock('@/config/strings', () => ({
    STRINGS: {
        en: {
            labels: { wait: 'wait', error: 'Error', unknown_error: 'Unknown error' }
        }
    }
}));

vi.mock('@/models/form-model.js', () => ({
    formModel: {
        formRef: 'form-ref',
        inputs: [],
        formStructure: { branch: {} }
    }
}));

vi.mock('@/models/project-model.js', () => ({
    projectModel: {
        getBranches: vi.fn(() => [])
    }
}));

vi.mock('@/services/notification-service', () => ({
    notificationService: {
        showProgressDialog: vi.fn().mockResolvedValue(),
        hideProgressDialog: vi.fn().mockResolvedValue(),
        showAlert: vi.fn().mockResolvedValue()
    }
}));

vi.mock('@/services/entry/entry-common-service', () => ({
    entryCommonService: {
        addFakeAnswers: vi.fn().mockResolvedValue()
    }
}));

vi.mock('@/services/entry/entry-service', () => ({
    entryService: {
        entry: {},
        form: { inputs: [] },
        setUpNew: vi.fn(),
        saveEntry: vi.fn()
    }
}));

vi.mock('@/services/entry/branch-entry-service', () => ({
    branchEntryService: {
        entry: {},
        setUpNew: vi.fn(),
        saveEntry: vi.fn()
    }
}));

vi.mock('@/services/entry/fake-answer-service', () => ({
    fakeAnswerService: {
        failedRegexPatterns: []
    }
}));

vi.mock('@/services/utilities/utils-service', () => ({
    utilsService: {
        getHeapMemoryUsage: vi.fn(() => '1MB / 2MB'),
        getISODateTime: vi.fn(() => '2026-01-01T00:00:00.000Z')
    }
}));

vi.mock('@/services/utilities/rollbar-service', () => ({
    rollbarService: {
        criticalWithContext: vi.fn()
    }
}));

describe('addFakeEntries()', () => {

    const params = { formRef: 'form-ref', parentEntryUuid: '', parentFormRef: '' };

    beforeEach(() => {
        vi.clearAllMocks();
        formModel.formStructure.branch = {};
        entryService.entry = {};
        entryService.setUpNew.mockImplementation(() => {
            entryService.entry = { entryUuid: 'entry-1', createdAt: '' };
        });
        entryService.saveEntry.mockResolvedValue();
        branchEntryService.setUpNew.mockImplementation(() => {
            branchEntryService.entry = { entryUuid: 'branch-1', createdAt: '' };
        });
        branchEntryService.saveEntry.mockResolvedValue();
        entryCommonService.addFakeAnswers.mockResolvedValue();
    });

    it('adds the configured number of entries without alerting', async () => {
        await addFakeEntries(params);

        expect(entryService.saveEntry).toHaveBeenCalledTimes(3);
        expect(notificationService.showAlert).not.toHaveBeenCalled();
        expect(notificationService.hideProgressDialog).toHaveBeenCalledTimes(1);
    });

    it('stops the run and alerts the user when a save fails, e.g. no storage left', async () => {
        const error = new Error('there was not enough remaining storage space');
        entryService.saveEntry.mockRejectedValue(error);

        await addFakeEntries(params);

        expect(entryService.setUpNew).toHaveBeenCalledTimes(1);
        expect(entryService.saveEntry).toHaveBeenCalledTimes(1);
        expect(notificationService.hideProgressDialog).toHaveBeenCalledTimes(1);
        expect(notificationService.showAlert).toHaveBeenCalledWith(error.message, 'Error');
    });

    it('stops before saving the hierarchy entry when a branch save fails', async () => {
        formModel.formStructure.branch = { 'branch-input': [] };
        const error = new Error('database or disk is full');
        branchEntryService.saveEntry.mockRejectedValue(error);

        await addFakeEntries(params);

        expect(branchEntryService.saveEntry).toHaveBeenCalledTimes(1);
        expect(entryService.saveEntry).not.toHaveBeenCalled();
        expect(notificationService.showAlert).toHaveBeenCalledWith(error.message, 'Error');
    });
});
