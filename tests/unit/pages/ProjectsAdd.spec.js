import { mount } from '@vue/test-utils';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useBackButton } from '@ionic/vue';
import { useRootStore } from '@/stores/root-store';
import ProjectsAdd from '@/pages/ProjectsAdd.vue';
import { addProject } from '@/use/project/add-project';

const { replace } = vi.hoisted(() => ({ replace: vi.fn() }));

vi.mock('vue-router', () => ({
    useRouter: () => ({ replace })
}));

vi.mock('@ionic/vue', () => ({
    useBackButton: vi.fn()
}));

vi.mock('@/use/project/add-project', () => ({
    addProject: vi.fn()
}));

vi.mock('@/use/project/fetch-server-projects', () => ({
    fetchServerProjects: vi.fn()
}));

vi.mock('@/services/notification-service', () => ({
    notificationService: {
        showAlert: vi.fn()
    }
}));

vi.mock('@/services/utilities/utils-service', () => ({
    utilsService: {
        hasInternetConnection: vi.fn()
    }
}));

vi.mock('@/services/errors-service', () => ({
    errorsService: {
        handleWebError: vi.fn()
    }
}));

describe('ProjectsAdd - back navigation while adding a project', () => {
    const project = { slug: 'water12', name: 'Water', ref: 'water12' };

    beforeEach(() => {
        setActivePinia(createPinia());
        vi.resetAllMocks();
        const rootStore = useRootStore();
        rootStore.language = 'en';
    });

    const mountPage = () => {
        return mount(ProjectsAdd, {
            global: {
                stubs: {
                    'base-layout': true,
                    ListItemProjects: true
                }
            }
        });
    };

    const getBackHandler = () => useBackButton.mock.calls[0][1];

    const deferred = () => {
        let resolve;
        const promise = new Promise((res) => {
            resolve = res;
        });
        return { promise, resolve };
    };

    it('blocks the hardware back button while a project is being added', async () => {
        const pending = deferred();
        addProject.mockReturnValue(pending.promise);
        const wrapper = mountPage();

        const selecting = wrapper.vm.onProjectSelected(project);

        expect(addProject).toHaveBeenCalledWith(project, { replace });
        expect(await getBackHandler()()).toBe(false);
        expect(replace).not.toHaveBeenCalled();

        pending.resolve();
        await selecting;
        wrapper.unmount();
    });

    it('navigates back once the project add has finished', async () => {
        addProject.mockResolvedValue();
        const wrapper = mountPage();

        await wrapper.vm.onProjectSelected(project);
        getBackHandler()();

        expect(replace).toHaveBeenCalledWith({ name: 'projects' });
        wrapper.unmount();
    });

    it('ignores the toolbar back button while a project is being added', async () => {
        const pending = deferred();
        addProject.mockReturnValue(pending.promise);
        const wrapper = mountPage();

        const selecting = wrapper.vm.onProjectSelected(project);
        wrapper.vm.goToProjectsList();
        expect(replace).not.toHaveBeenCalled();

        pending.resolve();
        await selecting;
        wrapper.vm.goToProjectsList();
        expect(replace).toHaveBeenCalledTimes(1);
        wrapper.unmount();
    });

    it('ignores a second project selection while the first is in flight', async () => {
        const pending = deferred();
        addProject.mockReturnValue(pending.promise);
        const wrapper = mountPage();

        const selecting = wrapper.vm.onProjectSelected(project);
        await wrapper.vm.onProjectSelected({ slug: 'other', name: 'Other', ref: 'other' });
        expect(addProject).toHaveBeenCalledTimes(1);

        pending.resolve();
        await selecting;
        wrapper.unmount();
    });

    it('keeps blocking back while the project list is being fetched', async () => {
        const wrapper = mountPage();
        wrapper.vm.state.isFetching = true;

        expect(await getBackHandler()()).toBe(false);
        expect(replace).not.toHaveBeenCalled();

        wrapper.vm.state.isFetching = false;
        getBackHandler()();
        expect(replace).toHaveBeenCalledWith({ name: 'projects' });
        wrapper.unmount();
    });

    it('clears the guard when addProject rejects', async () => {
        addProject.mockRejectedValue(new Error('boom'));
        const wrapper = mountPage();

        await expect(wrapper.vm.onProjectSelected(project)).rejects.toThrow('boom');
        expect(wrapper.vm.state.isAddingProject).toBe(false);

        getBackHandler()();
        expect(replace).toHaveBeenCalledWith({ name: 'projects' });
        wrapper.unmount();
    });
});
