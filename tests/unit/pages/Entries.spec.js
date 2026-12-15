import { describe, it, expect, beforeEach, vi } from 'vitest';
import { h } from 'vue';
import { shallowMount, flushPromises } from '@vue/test-utils';
import { setActivePinia, createPinia } from 'pinia';
import { PARAMETERS } from '@/config';
import { useRootStore } from '@/stores/root-store';
import { useBookmarkStore } from '@/stores/bookmark-store';
import Entries from '@/pages/Entries.vue';
import { fetchEntries } from '@/use/entries/fetch-entries.js';
import { entriesListService } from '@/services/entry/entries-list-service';
import { notificationService } from '@/services/notification-service';
import { updateLocalProject } from '@/use/project/update-local-project';
import { projectModel } from '@/models/project-model.js';
import { databaseSelectService } from '@/services/database/database-select-service';
import { entryService } from '@/services/entry/entry-service';
import { STRINGS } from '@/config/strings';

const routerReplace = vi.hoisted(() => vi.fn());
const rollbarMock = vi.hoisted(() => ({ critical: vi.fn(), criticalWithContext: vi.fn() }));

vi.mock('vue-router', async () => {
    const { reactive } = await import('vue');
    const route = reactive({ query: {}, name: 'entries' });
    globalThis.__entriesTestRoute = route;
    return {
        useRouter: () => ({
            replace: routerReplace
        }),
        useRoute: () => globalThis.__entriesTestRoute
    };
});

vi.mock('@ionic/vue', () => ({
    menuController: {
        open: vi.fn()
    },
    useBackButton: vi.fn(),
    modalController: {
        create: vi.fn(),
        dismiss: vi.fn()
    }
}));

vi.mock('ionicons/icons', () => ({
    cloudUpload: 'cloudUpload',
    add: 'add',
    chevronBackOutline: 'chevronBackOutline',
    ellipsisVertical: 'ellipsisVertical'
}));

vi.mock('@/models/project-model.js', () => ({
    projectModel: {
        getProjectRef: vi.fn(() => 'p1'),
        hasInitialised: vi.fn(() => true),
        getExtraForm: vi.fn(() => ({ details: { name: 'Form' } })),
        getFirstFormRef: vi.fn(() => 'form-a'),
        getFormRefsInOrder: vi.fn(() => ['form-a']),
        getNextFormRef: vi.fn(() => ''),
        getParentFormRef: vi.fn(() => ''),
        getFormName: vi.fn(() => ''),
        initialise: vi.fn(),
        destroy: vi.fn()
    }
}));

vi.mock('@/models/form-model.js', () => ({
    formModel: {
        formRef: '',
        initialise: vi.fn(),
        destroy: vi.fn()
    }
}));

vi.mock('@/use/project/update-local-project', () => ({
    updateLocalProject: vi.fn().mockResolvedValue(false)
}));

vi.mock('@/services/database/database-select-service', () => ({
    databaseSelectService: {
        selectProject: vi.fn()
    }
}));

vi.mock('@/use/entries/fetch-entries.js', () => ({
    fetchEntries: vi.fn()
}));

vi.mock('@/use/entries/add-fake-entries', () => ({
    addFakeEntries: vi.fn().mockResolvedValue()
}));

vi.mock('@/services/entry/entry-service', () => ({
    entryService: {
        setUpNew: vi.fn()
    }
}));

vi.mock('@/services/utilities/location-cordova-service', () => ({
    locationService: {
        stopWatching: vi.fn()
    }
}));

vi.mock('@/services/utilities/utils-service', () => ({
    utilsService: {
        delay: vi.fn().mockResolvedValue(),
        objectsMatch: (first, second) => JSON.stringify(first) === JSON.stringify(second),
        getProjectNameMarkup: vi.fn(() => 'project')
    }
}));

vi.mock('@/services/notification-service', () => ({
    notificationService: {
        showProgressDialog: vi.fn().mockResolvedValue(),
        hideProgressDialog: vi.fn().mockResolvedValue(),
        showAlert: vi.fn().mockResolvedValue()
    }
}));

vi.mock('@/services/utilities/rollbar-service', () => ({ rollbarService: rollbarMock }));

vi.mock('@/services/entry/entries-list-service', () => ({
    entriesListService: {
        setActiveForm: vi.fn(),
        getFilterCounts: vi.fn()
    }
}));

function mockListData() {
    entriesListService.setActiveForm.mockReturnValue({
        formRef: 'form-a',
        parentEntryUuid: '',
        parentEntryName: '',
        currentFormName: 'Form A',
        nextFormRef: '',
        parentFormRef: '',
        parentFormName: '',
        backLabel: 'Projects',
        bookmarkId: null,
        resetHierarchy: false
    });
    entriesListService.getFilterCounts.mockResolvedValue({
        countNoFilters: 1,
        countWithFilters: 1,
        filters: { title: '' }
    });
    fetchEntries.mockResolvedValue({
        entries: [{ entry_uuid: 'e1' }],
        branchMediaUuids: [],
        allMediaUuids: ['e1'],
        hasUnsyncedEntries: false
    });
}

//base-layout is registered globally in main.js, not imported: in tests it
//must resolve to a component or the page render throws. The pump tests
//assert on vm state, so an empty stub is enough (a render function, because
//string templates need the runtime compiler this build does not ship)
const BaseLayoutStub = { render: () => null };

const mountEntries = () => shallowMount(Entries, {
    global: {
        components: { 'base-layout': BaseLayoutStub }
    }
});

describe('Entries page pump', () => {

    beforeEach(() => {
        vi.clearAllMocks();
        globalThis.__entriesTestRoute.query = {};
        setActivePinia(createPinia());
        const rootStore = useRootStore();
        rootStore.language = PARAMETERS.DEFAULT_LANGUAGE;
        rootStore.routeParams = { projectRef: 'p1', formRef: 'form-a' };
        rootStore.hierarchyNavigation = [];
        useBookmarkStore().bookmarks = [];
        mockListData();
    });

    it('loads the list on mount', async () => {
        const wrapper = mountEntries();
        await flushPromises();
        await flushPromises();
        expect(fetchEntries).toHaveBeenCalledTimes(1);
        expect(wrapper.vm.state.entries).toEqual([{ entry_uuid: 'e1' }]);
        expect(wrapper.vm.state.isFetching).toBe(false);
    });

    it('child-form back navigates and reloads the parent', async () => {
        const wrapper = mountEntries();
        await flushPromises();
        await flushPromises();
        expect(wrapper.vm.state.isFetching).toBe(false);

        wrapper.vm.state.parentFormRef = 'form-a';
        const rootStore = useRootStore();
        rootStore.hierarchyNavigation = [{ parentEntryUuid: 'p', parentEntryName: 'P' }];
        rootStore.routeParams = { projectRef: 'p1', formRef: 'form-a' };
        fetchEntries.mockClear();

        await wrapper.vm.goBack();
        expect(routerReplace).toHaveBeenCalledWith({
            name: PARAMETERS.ROUTES.ENTRIES,
            query: {
                refreshEntries: 'true',
                timestamp: expect.any(Number)
            }
        });

        globalThis.__entriesTestRoute.query = { refreshEntries: 'true', timestamp: Date.now() };
        await flushPromises();
        await flushPromises();
        expect(fetchEntries).toHaveBeenCalled();
    });

    it('reports failed loads to rollbar', async () => {
        fetchEntries.mockRejectedValueOnce(new Error('db gone'));
        mountEntries();
        await flushPromises();
        await flushPromises();
        expect(rollbarMock.criticalWithContext).toHaveBeenCalledWith('Entries list load failed', expect.any(Error));
    });

    it('syncs routeParams to the first form after a post-update reset', async () => {
        const rootStore = useRootStore();
        rootStore.routeParams = { projectRef: 'p1', formRef: 'form-child' };
        rootStore.hierarchyNavigation = [{ parentEntryUuid: 'p', parentEntryName: 'P' }];
        projectModel.hasInitialised.mockReturnValueOnce(false);
        databaseSelectService.selectProject.mockResolvedValueOnce({
            rows: { length: 1, item: () => ({ projectRef: 'p1' }) }
        });
        updateLocalProject.mockResolvedValueOnce(true);

        mountEntries();
        await flushPromises();
        await flushPromises();
        await flushPromises();

        expect(fetchEntries).toHaveBeenCalledTimes(2);
        expect(rootStore.routeParams.formRef).toBe('form-a');
        expect(rootStore.hierarchyNavigation).toEqual([]);
    });

    it('disables add entry while the post-update list is rebasing onto the first form', async () => {
        //a project update clears isProjectUpdating/isProjectUpdateModalActive
        //before updateLocalProject() resolves; the reset then moves formRef to
        //the first form while the parent context still belongs to the viewed
        //(possibly deleted) child form until the reload refills it
        const rootStore = useRootStore();
        rootStore.routeParams = { projectRef: 'p1', formRef: 'form-child' };
        projectModel.hasInitialised.mockReturnValueOnce(false);
        databaseSelectService.selectProject.mockResolvedValueOnce({
            rows: { length: 1, item: () => ({ projectRef: 'p1' }) }
        });
        updateLocalProject.mockResolvedValueOnce(true);

        const childForm = {
            formRef: 'form-child',
            parentEntryUuid: 'parent-entry-uuid',
            parentEntryName: 'Parent',
            currentFormName: 'Child',
            nextFormRef: '',
            parentFormRef: 'form-parent',
            parentFormName: 'Parent form',
            backLabel: 'Parent form',
            bookmarkId: null,
            resetHierarchy: false
        };
        const firstForm = {...childForm, formRef: 'form-a', parentEntryUuid: '', parentEntryName: '', parentFormRef: '', resetHierarchy: true};
        entriesListService.setActiveForm.mockImplementation((params) => {
            return params.formRef === 'form-child' ? {...childForm} : {...firstForm};
        });

        //the post-update reload stays pending so the rebase window is observable
        const result = (entries) => ({ entries, branchMediaUuids: [], allMediaUuids: [], hasUnsyncedEntries: false });
        let resolveReload;
        fetchEntries.mockImplementation((params) => {
            if (params.formRef === 'form-child') {
                return Promise.resolve(result([{ entry_uuid: 'child-entry' }]));
            }
            return new Promise((resolve) => {
                resolveReload = () => resolve(result([{ entry_uuid: 'first-entry' }]));
            });
        });

        const wrapper = mountEntries();
        await flushPromises();
        await flushPromises();
        await flushPromises();
        await flushPromises();

        //inside the window: first form already set, update flags already
        //cleared, and the previous child form's parent context is gone
        expect(rootStore.isProjectUpdating).toBe(false);
        expect(rootStore.isProjectUpdateModalActive).toBe(false);
        expect(wrapper.vm.state.formRef).toBe('form-a');
        expect(wrapper.vm.state.parentEntryUuid).toBe('');
        expect(wrapper.vm.canAddEntry).toBe(false);

        entryService.setUpNew.mockClear();
        routerReplace.mockClear();
        await wrapper.vm.addEntry();

        //a new entry must not be set up with the previous child form's parent
        expect(entryService.setUpNew).not.toHaveBeenCalled();
        expect(routerReplace).not.toHaveBeenCalled();

        resolveReload();
        await flushPromises();

        expect(wrapper.vm.state.parentEntryUuid).toBe('');
        expect(wrapper.vm.state.entries).toEqual([{ entry_uuid: 'first-entry' }]);
        expect(wrapper.vm.canAddEntry).toBe(true);
    });

    it('ignores back navigation during the post-update reload window', async () => {
        //cleanupUpdateModal clears isProjectUpdating before the reload
        //finishes: without the isFetching guard a back press here would run
        //goBack() -> projectModel.destroy() while the list is in flight
        const rootStore = useRootStore();
        rootStore.routeParams = { projectRef: 'p1', formRef: 'form-child' };
        rootStore.hierarchyNavigation = [{ parentEntryUuid: 'p', parentEntryName: 'P' }];
        projectModel.hasInitialised.mockReturnValueOnce(false);
        databaseSelectService.selectProject.mockResolvedValueOnce({
            rows: { length: 1, item: () => ({ projectRef: 'p1' }) }
        });
        updateLocalProject.mockResolvedValueOnce(true);

        const childForm = {
            formRef: 'form-child',
            parentEntryUuid: 'parent-entry-uuid',
            parentEntryName: 'Parent',
            currentFormName: 'Child',
            nextFormRef: '',
            parentFormRef: 'form-parent',
            parentFormName: 'Parent form',
            backLabel: 'Parent form',
            bookmarkId: null,
            resetHierarchy: false
        };
        const firstForm = {...childForm, formRef: 'form-a', parentEntryUuid: '', parentEntryName: '', parentFormRef: '', resetHierarchy: true};
        entriesListService.setActiveForm.mockImplementation((params) => {
            return params.formRef === 'form-child' ? {...childForm} : {...firstForm};
        });

        //the post-update reload stays pending so the rebase window is observable
        const result = (entries) => ({ entries, branchMediaUuids: [], allMediaUuids: [], hasUnsyncedEntries: false });
        let resolveReload;
        fetchEntries.mockImplementation((params) => {
            if (params.formRef === 'form-child') {
                return Promise.resolve(result([{ entry_uuid: 'child-entry' }]));
            }
            return new Promise((resolve) => {
                resolveReload = () => resolve(result([{ entry_uuid: 'first-entry' }]));
            });
        });

        const wrapper = mountEntries();
        await flushPromises();
        await flushPromises();
        await flushPromises();
        await flushPromises();

        //inside the window: no update flags, reload still pending
        expect(wrapper.vm.state.isFetching).toBe(true);
        expect(rootStore.isProjectUpdating).toBe(false);

        routerReplace.mockClear();
        await wrapper.vm.goBack();

        expect(projectModel.destroy).not.toHaveBeenCalled();
        expect(routerReplace).not.toHaveBeenCalled();
        expect(wrapper.vm.state.isFetching).toBe(true);

        resolveReload();
        await flushPromises();
        await flushPromises();

        expect(wrapper.vm.state.isFetching).toBe(false);
        expect(wrapper.vm.state.entries).toEqual([{ entry_uuid: 'first-entry' }]);
    });

    it('fails gracefully when the model is destroyed during the post-update reload', async () => {
        //a back press reaching destroy() before the isFetching guard would
        //wipe the model mid-reload: the reload must land in the catch as a
        //typed error and route back to the projects page (98.7.1 crash)
        const rootStore = useRootStore();
        rootStore.routeParams = { projectRef: 'p1', formRef: 'form-child' };
        rootStore.hierarchyNavigation = [{ parentEntryUuid: 'p', parentEntryName: 'P' }];
        projectModel.hasInitialised.mockReturnValueOnce(false);
        databaseSelectService.selectProject.mockResolvedValueOnce({
            rows: { length: 1, item: () => ({ projectRef: 'p1' }) }
        });
        updateLocalProject.mockResolvedValueOnce(true);

        const childForm = {
            formRef: 'form-child',
            parentEntryUuid: 'parent-entry-uuid',
            parentEntryName: 'Parent',
            currentFormName: 'Child',
            nextFormRef: '',
            parentFormRef: 'form-parent',
            parentFormName: 'Parent form',
            backLabel: 'Parent form',
            bookmarkId: null,
            resetHierarchy: false
        };
        const firstForm = {...childForm, formRef: 'form-a', parentEntryUuid: '', parentEntryName: '', parentFormRef: '', resetHierarchy: true};
        entriesListService.setActiveForm.mockImplementation((params) => {
            return params.formRef === 'form-child' ? {...childForm} : {...firstForm};
        });

        //the post-update reload stays pending so the wipe can land mid-flight
        const result = (entries) => ({ entries, branchMediaUuids: [], allMediaUuids: [], hasUnsyncedEntries: false });
        let resolveReload;
        fetchEntries.mockImplementation((params) => {
            if (params.formRef === 'form-child') {
                return Promise.resolve(result([{ entry_uuid: 'child-entry' }]));
            }
            return new Promise((resolve) => {
                resolveReload = () => resolve(result([{ entry_uuid: 'first-entry' }]));
            });
        });

        const wrapper = mountEntries();
        await flushPromises();
        await flushPromises();
        await flushPromises();
        await flushPromises();

        //simulate the wipe: back navigation destroyed the in-memory model
        //between setActiveForm and updateLocalState (one-shot: the reload's
        //getExtraForm read and the catch's hasInitialised check)
        projectModel.getExtraForm.mockReturnValueOnce({});
        projectModel.hasInitialised.mockReturnValueOnce(false);

        resolveReload();
        await flushPromises();
        await flushPromises();

        expect(rollbarMock.criticalWithContext).toHaveBeenCalledWith(
            'Entries list load failed',
            expect.objectContaining({ message: "Cannot load entries list: unknown formRef 'form-a' for project 'p1'" })
        );
        expect(notificationService.showAlert).toHaveBeenCalledWith(STRINGS[PARAMETERS.DEFAULT_LANGUAGE].labels.error);
        expect(routerReplace).toHaveBeenCalledWith({
            name: PARAMETERS.ROUTES.PROJECTS,
            query: {refresh: true}
        });
        expect(wrapper.vm.state.hasLoadedForm).toBe(false);
        expect(wrapper.vm.canAddEntry).toBe(false);
    });

    it('enables add entry only after a successful load', async () => {
        const wrapper = mountEntries();
        //disabled by default, before the load completes
        expect(wrapper.vm.state.hasLoadedForm).toBe(false);
        expect(wrapper.vm.canAddEntry).toBe(false);

        await flushPromises();
        await flushPromises();

        expect(wrapper.vm.state.hasLoadedForm).toBe(true);
        expect(wrapper.vm.canAddEntry).toBe(true);
    });

    it('keeps add entry disabled after a failed load even with an initialised project', async () => {
        //the catch block stays on this page when a project is in memory, with
        //state.formRef still at its seeded ''/stale value: the button must
        //never enable there (the original 'ref' crash)
        fetchEntries.mockRejectedValueOnce(new Error('db gone'));
        const wrapper = mountEntries();
        await flushPromises();
        await flushPromises();

        expect(wrapper.vm.state.hasLoadedForm).toBe(false);
        expect(wrapper.vm.canAddEntry).toBe(false);

        await wrapper.vm.addEntry();
        expect(entryService.setUpNew).not.toHaveBeenCalled();
    });

    it('does not set up a new entry while a load is in flight', async () => {
        const wrapper = mountEntries();
        //load still in flight: addEntry must no-op instead of reading a
        //formRef the load has not resolved yet
        entryService.setUpNew.mockClear();
        wrapper.vm.state.hasLoadedForm = true;
        wrapper.vm.state.isFetching = true;

        await wrapper.vm.addEntry();

        expect(entryService.setUpNew).not.toHaveBeenCalled();
    });

    it('reports a failed add-entry setup and stays on the list', async () => {
        const wrapper = mountEntries();
        await flushPromises();
        await flushPromises();
        expect(wrapper.vm.canAddEntry).toBe(true);

        const setupError = new Error('unknown formRef');
        entryService.setUpNew.mockImplementationOnce(() => {
            throw setupError;
        });
        routerReplace.mockClear();

        await wrapper.vm.addEntry();

        expect(notificationService.hideProgressDialog).toHaveBeenCalledWith(0);
        expect(rollbarMock.criticalWithContext).toHaveBeenCalledWith('Add entry failed', setupError);
        expect(notificationService.showAlert).toHaveBeenCalledWith(STRINGS[PARAMETERS.DEFAULT_LANGUAGE].labels.error);
        expect(routerReplace).not.toHaveBeenCalled();
    });

    it.each([
        'isProjectUpdating',
        'isProjectUpdateModalActive'
    ])('disables add entry while %s is set', async (flag) => {
        const wrapper = mountEntries();
        await flushPromises();
        await flushPromises();
        expect(wrapper.vm.canAddEntry).toBe(true);

        const rootStore = useRootStore();
        rootStore[flag] = true;
        await wrapper.vm.$nextTick();

        expect(wrapper.vm.canAddEntry).toBe(false);
        entryService.setUpNew.mockClear();
        notificationService.showProgressDialog.mockClear();

        await wrapper.vm.addEntry();

        expect(entryService.setUpNew).not.toHaveBeenCalled();
        expect(notificationService.showProgressDialog).not.toHaveBeenCalled();
    });
});
