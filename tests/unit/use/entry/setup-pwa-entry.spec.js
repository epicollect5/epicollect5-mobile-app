import { describe, it, expect, beforeEach, vi } from 'vitest';
import { setupPWAEntry } from '@/use/entry/setup-pwa-entry';
import { entryService } from '@/services/entry/entry-service';
import { branchEntryService } from '@/services/entry/branch-entry-service';
import { errorsService } from '@/services/errors-service';
import { webService } from '@/services/web-service';
import { useRootStore } from '@/stores/root-store';
import { PARAMETERS } from '@/config';

//only setupPWAEntry is real: the services it drives are stubbed, so a case
//asserts on what setupPWAEntry hands to them
vi.mock('@/models/project-model', () => ({
    projectModel: {
        getFirstFormRef: vi.fn(() => 'first-form-ref'),
        getProjectRef: vi.fn(() => 'project-ref'),
        getSlug: vi.fn(() => 'project-slug'),
        getExtraForm: vi.fn(() => ({}))
    }
}));
vi.mock('@/models/form-model', () => ({
    formModel: {
        initialise: vi.fn()
    }
}));
vi.mock('@/models/entry-model', () => ({
    entryModel: {
        initialise: vi.fn()
    }
}));
vi.mock('@/services/errors-service', () => ({
    errorsService: {
        handleWebError: vi.fn()
    }
}));
vi.mock('@/services/entry/entry-service', () => ({
    entryService: {
        setUpNew: vi.fn(),
        setUpExisting: vi.fn()
    }
}));
vi.mock('@/services/entry/branch-entry-service', () => ({
    branchEntryService: {
        setUpNew: vi.fn(),
        setUpExisting: vi.fn()
    }
}));
vi.mock('@/services/web-service', () => ({
    webService: {
        fetchEntryPWA: vi.fn()
    }
}));
vi.mock('@/stores/root-store', () => ({
    useRootStore: vi.fn()
}));

//the entries api returns the stored entry json as-is: the creation date is
//the snake_case created_at of the entry payload
const CREATED_AT = '2024-02-12T11:32:32.000Z';

function fetchedEntry (type, entryPayload) {
    return {
        data: {
            data: {
                entries: [{type, [type]: entryPayload}]
            }
        }
    };
}

describe('setupPWAEntry (edit)', () => {
    let store;

    beforeEach(() => {
        vi.clearAllMocks();
        store = {
            searchParams: new URLSearchParams(),
            branchEditType: ''
        };
        useRootStore.mockReturnValue(store);
    });

    it('hands the server created_at to the entry on a hierarchy edit', async () => {
        //a child form edit, as linked from the data viewer
        store.searchParams = new URLSearchParams('form_ref=form-2&parent_form_ref=form-1&parent_uuid=parent-1&uuid=entry-1');
        webService.fetchEntryPWA.mockResolvedValue(fetchedEntry(PARAMETERS.ENTRY, {
            created_at: CREATED_AT,
            title: 'A title',
            answers: {}
        }));

        await expect(setupPWAEntry(PARAMETERS.PWA_EDIT_ENTRY, false)).resolves.toBe('form-2');

        expect(webService.fetchEntryPWA)
            .toHaveBeenCalledWith('project-slug', 'form-2', 'entry-1', '', '');
        expect(entryService.setUpExisting).toHaveBeenCalledWith(expect.objectContaining({
            entryUuid: 'entry-1',
            createdAt: CREATED_AT,
            parentEntryUuid: 'parent-1',
            parentFormRef: 'form-1',
            isBranch: false
        }));
        expect(branchEntryService.setUpExisting).not.toHaveBeenCalled();
        expect(store.branchEditType).toBe(PARAMETERS.PWA_BRANCH_LOCAL);
    });

    it('hands the server created_at to the entry on a branch edit', async () => {
        store.searchParams = new URLSearchParams('branch_ref=input-1&branch_owner_uuid=owner-1&uuid=branch-1');
        webService.fetchEntryPWA.mockResolvedValue(fetchedEntry(PARAMETERS.BRANCH_ENTRY, {
            created_at: CREATED_AT,
            title: 'A branch title',
            answers: {}
        }));

        await expect(setupPWAEntry(PARAMETERS.PWA_EDIT_ENTRY, true)).resolves.toBe('first-form-ref');

        expect(webService.fetchEntryPWA)
            .toHaveBeenCalledWith('project-slug', 'first-form-ref', 'branch-1', 'input-1', 'owner-1');
        expect(branchEntryService.setUpExisting).toHaveBeenCalledWith(expect.objectContaining({
            entryUuid: 'branch-1',
            createdAt: CREATED_AT,
            ownerInputRef: 'input-1',
            ownerEntryUuid: 'owner-1',
            isBranch: true
        }));
        expect(entryService.setUpExisting).not.toHaveBeenCalled();
        expect(store.branchEditType).toBe(PARAMETERS.PWA_BRANCH_REMOTE);
    });

    it('tells the user the entry does not exist when the server returns none', async () => {
        //an unknown uuid, or an entry this user cannot see
        store.searchParams = new URLSearchParams('uuid=entry-1');
        webService.fetchEntryPWA.mockResolvedValue({data: {data: {entries: []}}});

        await expect(setupPWAEntry(PARAMETERS.PWA_EDIT_ENTRY, false)).rejects.toBeUndefined();

        expect(errorsService.handleWebError)
            .toHaveBeenCalledWith({data: {errors: [{code: 'ec5_239'}]}});
        expect(entryService.setUpExisting).not.toHaveBeenCalled();
    });

    it('shows the server message and rejects when the entry fetch fails', async () => {
        store.searchParams = new URLSearchParams('uuid=entry-1');
        const rejection = {status: 404, data: {errors: [{code: 'ec5_239'}]}};
        webService.fetchEntryPWA.mockRejectedValue(rejection);

        await expect(setupPWAEntry(PARAMETERS.PWA_EDIT_ENTRY, false)).rejects.toBe(rejection);

        expect(errorsService.handleWebError).toHaveBeenCalledWith(rejection);
        expect(entryService.setUpExisting).not.toHaveBeenCalled();
    });
});
