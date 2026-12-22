import {mount, flushPromises} from '@vue/test-utils';
import {describe, it, expect, beforeEach, vi} from 'vitest';
import {setActivePinia, createPinia} from 'pinia';
import {useRootStore} from '@/stores/root-store';
import QuestionBranch from '@/components/questions/QuestionBranch.vue';
import BranchPwa from '@/components/platform/BranchPwa.vue';
import {branchEntryService} from '@/services/entry/branch-entry-service';
import {branchEntriesFilterService} from '@/services/entry/branch-entries-filter-service';
import {fetchBranchEntries} from '@/use/entries/fetch-branch-entries';
import {PARAMETERS} from '@/config';

vi.mock('@/services/entry/question-common-service', () => ({
    questionCommonService: {
        setUpInputParams: vi.fn()
    }
}));

vi.mock('@/services/entry/branch-entry-service', () => ({
    branchEntryService: {
        setUpNew: vi.fn(),
        setUpExisting: vi.fn(() => Promise.resolve())
    }
}));

vi.mock('@/services/entry/branch-entries-filter-service', () => ({
    branchEntriesFilterService: {
        getBranchFilterCounts: vi.fn()
    }
}));

vi.mock('@/use/entries/fetch-branch-entries', () => ({
    fetchBranchEntries: vi.fn()
}));

vi.mock('@/services/notification-service', () => ({
    notificationService: {
        showProgressDialog: vi.fn(() => Promise.resolve()),
        hideProgressDialog: vi.fn(),
        confirmSingle: vi.fn(() => Promise.resolve(true))
    }
}));

vi.mock('@/services/utilities/utils-service', () => ({
    utilsService: {
        objectsMatch: (first, second) => JSON.stringify(first) === JSON.stringify(second),
        getInputFormattedDate: vi.fn((value) => value)
    }
}));

vi.mock('@/models/project-model.js', () => ({
    projectModel: {
        getProjectRef: vi.fn(() => 'p1')
    }
}));

//the owner-url restore reads the route snapshot and restores the address bar
//after the replace resolves
const {routerMock} = vi.hoisted(() => ({routerMock: {}}));
vi.mock('vue-router', () => ({
    useRouter: () => routerMock,
    useRoute: () => ({params: {}})
}));

vi.mock('@ionic/vue', () => ({
    modalController: {
        create: vi.fn(),
        dismiss: vi.fn(() => Promise.resolve())
    }
}));

const ION_STUBS = {
    'ion-item': {template: '<div><slot /></div>'},
    'ion-label': {template: '<div><slot /></div>'},
    'ion-button': {template: '<div><slot /></div>'},
    'ion-icon': true,
    'ion-item-divider': {template: '<div><slot /></div>'},
    'ion-card': {template: '<div><slot /></div>'},
    'ion-card-header': {template: '<div><slot /></div>'},
    'ion-card-title': {template: '<div><slot /></div>'},
    'ion-card-content': {template: '<div><slot /></div>'},
    'ion-grid': {template: '<div><slot /></div>'},
    'ion-row': {template: '<div><slot /></div>'},
    'ion-col': {template: '<div><slot /></div>'},
    'ion-list': {template: '<div><slot /></div>'},
    'ion-infinite-scroll': {template: '<div><slot /></div>'},
    'ion-infinite-scroll-content': true,
    'ion-spinner': true
};

const OWNER_URL = '/pwa/project/test/edit-entry?uuid=owner-uuid';

function seedStore() {
    const rootStore = useRootStore();
    rootStore.language = 'en';
    rootStore.device = {platform: PARAMETERS.ANDROID};
    rootStore.entriesAddScope = {
        entryService: {
            entry: {
                entryUuid: 'owner-uuid',
                formRef: 'form-1',
                isRemote: false
            },
            action: PARAMETERS.ENTRY_ADD
        },
        entryServiceEntry: {}
    };
    return rootStore;
}

//the editBranchPWA logic lives in the pwa variant; the wrapper only seeds
//the shared question state and dispatches on isPWA
function pwaVm(wrapper) {
    return wrapper.findComponent(BranchPwa).vm;
}

//one branch entry as rendered in the branches list, for editBranchPWA
function seedBranchEntries(wrapper) {
    wrapper.vm.state.branchEntries = [
        {
            id: 'branch-uuid-1',
            relationships: {
                branch: {
                    data: {owner_entry_uuid: 'owner-uuid', owner_input_ref: 'input-ref'}
                }
            },
            branch_entry: {
                created_at: '2024-01-01 10:00:00',
                title: 'Branch A',
                answers: {}
            }
        }
    ];
}

async function factory() {
    branchEntriesFilterService.getBranchFilterCounts.mockResolvedValue({
        countNoFilters: 1,
        countWithFilters: 1,
        filters: {...PARAMETERS.FILTERS_DEFAULT}
    });
    fetchBranchEntries.mockResolvedValue({branchEntries: [], hasUnsavedBranches: false});
    const wrapper = mount(QuestionBranch, {
        props: {
            inputRef: 'input-ref',
            type: 'branch',
            parentEntryName: 'Parent',
            currentFormName: 'Form'
        },
        global: {
            provide: {
                entriesAddState: {
                    isSavingEntry: false,
                    questionParams: {currentInputRef: 'input-ref'}
                }
            },
            stubs: {
                ...ION_STUBS,
                QuestionLabelAction: false,
                ToolbarEntriesFilters: true,
                IconEntry: true
            }
        }
    });
    await flushPromises();
    await flushPromises();
    return wrapper;
}

describe('QuestionBranch PWA owner url restore', () => {
    let replaceStateSpy;

    beforeEach(() => {
        setActivePinia(createPinia());
        vi.clearAllMocks();
        const rootStore = seedStore();
        routerMock.replace = vi.fn(() => Promise.resolve());
        routerMock.currentRoute = {value: {fullPath: OWNER_URL}};
        window.history.pushState({}, '', OWNER_URL);
        replaceStateSpy = vi.spyOn(window.history, 'replaceState');
        replaceStateSpy.mockClear();
        rootStore.isPWA = true;
    });

    it('keeps the address bar on the owner url after addBranch on the PWA', async () => {
        const rootStore = useRootStore();
        const wrapper = await factory();

        wrapper.vm.addBranch();
        await flushPromises();

        expect(branchEntryService.setUpNew).toHaveBeenCalled();
        expect(rootStore.routeParams.isBranch).toBe(true);
        expect(routerMock.replace).toHaveBeenCalledWith({name: PARAMETERS.ROUTES.ENTRIES_BRANCH_ADD});
        expect(replaceStateSpy).toHaveBeenCalledWith(window.history.state, '', OWNER_URL);
    });

    it('keeps the address bar on the entry url after editBranchPWA on the PWA', async () => {
        const rootStore = useRootStore();
        const wrapper = await factory();
        seedBranchEntries(wrapper);

        await pwaVm(wrapper).editBranchPWA('branch-uuid-1');
        await flushPromises();

        expect(branchEntryService.setUpExisting).toHaveBeenCalledWith(expect.objectContaining({
            entryUuid: 'branch-uuid-1',
            ownerEntryUuid: 'owner-uuid',
            isBranch: true
        }));
        expect(rootStore.routeParams.branchEntryUuid).toBe('branch-uuid-1');
        expect(replaceStateSpy).toHaveBeenCalledWith(window.history.state, '', OWNER_URL);
    });

    it('does not touch the address bar when not on the PWA', async () => {
        const rootStore = useRootStore();
        rootStore.isPWA = false;
        const wrapper = await factory();

        wrapper.vm.addBranch();
        await flushPromises();

        expect(routerMock.replace).toHaveBeenCalled();
        expect(replaceStateSpy).not.toHaveBeenCalled();
    });
});

describe('QuestionBranch PWA editBranchPWA queue isolation', () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        vi.clearAllMocks();
        seedStore();
        routerMock.replace = vi.fn(() => Promise.resolve());
        routerMock.currentRoute = {value: {fullPath: OWNER_URL}};
        useRootStore().isPWA = true;
    });

    it('hands the editor a copy of the queued answers so quitting without saving leaves the queue untouched', async () => {
        const rootStore = useRootStore();
        const wrapper = await factory();

        const queuedEntry = {
            id: 'branch-uuid-1',
            relationships: {
                branch: {
                    data: {owner_entry_uuid: 'owner-uuid', owner_input_ref: 'input-ref'}
                }
            },
            branch_entry: {
                created_at: '2024-01-01 10:00:00',
                title: 'Branch A',
                answers: {'q-text': {answer: 'original-value'}}
            }
        };
        rootStore.queueTempBranchEntriesPWA['input-ref'] = [queuedEntry];
        //the list mirrors what fetch-branch-entries returns on PWA: a shallow
        //slice of the queue, so the queued entry objects are shared by reference
        pwaVm(wrapper).state.branchEntries = rootStore.queueTempBranchEntriesPWA['input-ref'].slice();

        await pwaVm(wrapper).editBranchPWA('branch-uuid-1');
        await flushPromises();

        //the editor writes answers in place into the entry it was handed
        //(entry-common-service, answer-service): simulate a user edit
        const editorEntry = branchEntryService.setUpExisting.mock.calls[0][0];
        editorEntry.answers['q-text'].answer = 'abandoned-edit';

        //quitting the editor is a no-op for the queue (removeTempBranches bails
        //out on ENTRY_EDIT), so the queue the parent save uploads must still
        //hold the original answers, not the abandoned edit
        expect(rootStore.queueTempBranchEntriesPWA['input-ref'][0].branch_entry.answers).toEqual({
            'q-text': {answer: 'original-value'}
        });
    });
});

describe('QuestionBranch PWA removeBranchPWA queue integrity', () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        vi.clearAllMocks();
        const rootStore = seedStore();
        rootStore.isPWA = true;
    });

    it('removes the branch from the full queue, keeping entries beyond the loaded page', async () => {
        const rootStore = useRootStore();
        const wrapper = await factory();

        //the queue holds 30 branches, only the first page (25) is displayed
        const queue = [];
        for (let i = 1; i <= 30; i++) {
            queue.push({id: 'branch-' + i, branch_entry: {title: 'Branch ' + i}});
        }
        rootStore.queueTempBranchEntriesPWA['input-ref'] = queue;
        pwaVm(wrapper).state.branchEntries = queue.slice(0, PARAMETERS.ENTRIES_PER_PAGE);

        await pwaVm(wrapper).removeBranchPWA('branch-1');
        await flushPromises();

        const updatedQueue = rootStore.queueTempBranchEntriesPWA['input-ref'];
        expect(updatedQueue).toHaveLength(29);
        expect(updatedQueue.some((entry) => entry.id === 'branch-1')).toBe(false);
        //branches beyond the displayed page are preserved
        expect(updatedQueue.some((entry) => entry.id === 'branch-30')).toBe(true);
        //displayed list drops the deleted branch only
        expect(pwaVm(wrapper).state.branchEntries).toHaveLength(24);
    });

    it('removes the queue key when the last queued branch is deleted', async () => {
        const rootStore = useRootStore();
        const wrapper = await factory();

        rootStore.queueTempBranchEntriesPWA['input-ref'] = [{id: 'branch-1', branch_entry: {title: 'Branch 1'}}];
        pwaVm(wrapper).state.branchEntries = [{id: 'branch-1', branch_entry: {title: 'Branch 1'}}];

        await pwaVm(wrapper).removeBranchPWA('branch-1');
        await flushPromises();

        expect(rootStore.queueTempBranchEntriesPWA).not.toHaveProperty('input-ref');
        expect(pwaVm(wrapper).state.branchEntries).toEqual([]);
    });
});

describe('QuestionBranch PWA infinite scroll pagination', () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        vi.clearAllMocks();
        seedStore();
        useRootStore().isPWA = true;
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    //one queued branch as rendered in the branches list
    function queuedBranch(i) {
        return {id: 'branch-' + i, branch_entry: {title: 'Branch ' + i}};
    }

    //the chunk fetch slices the queue exactly like the real PWA path of
    //fetch-branch-entries, so the offset math of loadEntriesChunk runs for real
    async function loadChunk(wrapper, queue) {
        fetchBranchEntries.mockImplementation((params) => {
            return Promise.resolve({
                branchEntries: queue.slice(params.entriesOffset, params.entriesOffset + PARAMETERS.ENTRIES_PER_PAGE),
                hasUnsavedBranches: false
            });
        });
        const ev = {target: {complete: vi.fn(), disabled: null}};
        vi.useFakeTimers();
        wrapper.vm.loadEntriesChunk(ev);
        await vi.advanceTimersByTimeAsync(PARAMETERS.DELAY_MEDIUM);
        await flushPromises();
        vi.useRealTimers();
        return ev;
    }

    it('keeps scrolling enabled on a full first page so the last queued branch is reachable', async () => {
        const rootStore = useRootStore();
        const wrapper = await factory();

        //the queue holds 26 branches, the first page shows 25
        const queue = [];
        for (let i = 1; i <= PARAMETERS.ENTRIES_PER_PAGE + 1; i++) {
            queue.push(queuedBranch(i));
        }
        rootStore.queueTempBranchEntriesPWA['input-ref'] = queue;
        pwaVm(wrapper).state.branchEntries = queue.slice(0, PARAMETERS.ENTRIES_PER_PAGE);
        await wrapper.vm.$nextTick();

        const scroll = () => wrapper.find('ion-infinite-scroll');
        //a full first page must not disable the infinite scroll; ion tags are
        //raw custom elements in tests, so the binding shows as an attribute
        expect(scroll().attributes('disabled')).toBe('false');

        const ev = await loadChunk(wrapper, queue);

        //the branches beyond the first page were appended and the scroll
        //disables itself once a partial chunk was fetched
        expect(pwaVm(wrapper).state.branchEntries).toHaveLength(PARAMETERS.ENTRIES_PER_PAGE + 1);
        expect(scroll().attributes('disabled')).toBe('true');
        expect(ev.target.complete).toHaveBeenCalled();
    });

    it('stops scrolling when a chunk comes back empty for an exactly full queue', async () => {
        const rootStore = useRootStore();
        const wrapper = await factory();

        const queue = [];
        for (let i = 1; i <= PARAMETERS.ENTRIES_PER_PAGE; i++) {
            queue.push(queuedBranch(i));
        }
        rootStore.queueTempBranchEntriesPWA['input-ref'] = queue;
        pwaVm(wrapper).state.branchEntries = queue.slice(0, PARAMETERS.ENTRIES_PER_PAGE);
        await wrapper.vm.$nextTick();

        const ev = await loadChunk(wrapper, queue);

        expect(pwaVm(wrapper).state.branchEntries).toHaveLength(PARAMETERS.ENTRIES_PER_PAGE);
        expect(pwaVm(wrapper).state.isInfiniteScrollDisabled).toBe(true);
        expect(ev.target.disabled).toBe(true);
    });

    it('keeps scrolling disabled when the first page is not full', async () => {
        const rootStore = useRootStore();
        const wrapper = await factory();

        const queue = [];
        for (let i = 1; i <= PARAMETERS.ENTRIES_PER_PAGE - 1; i++) {
            queue.push(queuedBranch(i));
        }
        rootStore.queueTempBranchEntriesPWA['input-ref'] = queue;
        pwaVm(wrapper).state.branchEntries = queue.slice(0, queue.length);
        await wrapper.vm.$nextTick();

        expect(wrapper.find('ion-infinite-scroll').attributes('disabled')).toBe('true');
    });
});
