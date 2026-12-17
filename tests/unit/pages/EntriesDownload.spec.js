import { describe, it, expect, beforeEach, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import flushPromises from 'flush-promises';
import { setActivePinia, createPinia } from 'pinia';
import { h, nextTick } from 'vue';
import { PARAMETERS } from '@/config';
import { useRootStore } from '@/stores/root-store';
import EntriesDownload from '@/pages/EntriesDownload.vue';
import { projectModel } from '@/models/project-model.js';
import { notificationService } from '@/services/notification-service';
import { useBackButton } from '@ionic/vue';

const routerReplace = vi.hoisted(() => vi.fn());

vi.mock('vue-router', () => ({
    useRouter: () => ({
        replace: routerReplace,
        currentRoute: { value: {} }
    })
}));

vi.mock('@ionic/vue', () => ({
    onIonViewWillEnter: vi.fn(),
    onIonViewWillLeave: vi.fn(),
    useBackButton: vi.fn()
}));

vi.mock('ionicons/icons', () => ({
    chevronBackOutline: 'chevronBackOutline',
    documentText: 'documentText',
    desktopOutline: 'desktopOutline',
    openOutline: 'openOutline'
}));

vi.mock('@/models/project-model.js', () => ({
    projectModel: {
        getFormsInOrder: vi.fn(() => [])
    }
}));

vi.mock('@/services/utilities/utils-service', () => ({
    utilsService: {
        getProjectNameMarkup: vi.fn(() => 'fake project')
    }
}));

vi.mock('@/services/entries-download-service', () => ({
    entriesDownloadService: {
        initDownloader: vi.fn(() => ({
            hasDownloadProgress: vi.fn(() => false),
            getDownloadProgressLabel: vi.fn(() => ''),
            clearDownloadProgress: vi.fn().mockResolvedValue(),
            downloadEntries: vi.fn().mockResolvedValue(),
            clearProjectDownloadCache: vi.fn(),
            resetDownloadButtonState: vi.fn(),
            syncResumeAvailabilityForForms: vi.fn()
        }))
    }
}));

vi.mock('@/services/notification-service', () => ({
    notificationService: {
        confirmSingle: vi.fn().mockResolvedValue(true),
        showAlert: vi.fn(),
        showProgressDialog: vi.fn(),
        hideProgressDialog: vi.fn()
    }
}));

describe('EntriesDownload page', () => {

    beforeEach(() => {
        vi.clearAllMocks();
        setActivePinia(createPinia());
        const rootStore = useRootStore();
        rootStore.language = PARAMETERS.DEFAULT_LANGUAGE;
        rootStore.nextRoute = null;
    });

    function mountPage() {
        return mount(EntriesDownload, {
            global: {
                components: {
                    //render function, not a string template: the string form
                    //needs the runtime compiler, which browser-mode runs do not ship
                    'base-layout': {
                        name: 'BaseLayoutStub',
                        setup(_, {slots}) {
                            return () => h('div', [
                                slots.subheader?.(),
                                slots.content?.(),
                                slots.footer?.()
                            ]);
                        }
                    }
                }
            }
        });
    }

    function getHardwareBackHandler() {
        return useBackButton.mock.calls[0][1];
    }

    it('blocks the hardware back button while a project update is in flight', async () => {
        //the download flow runs updateProject() before its own fetching
        //starts, so the page guards must not rely on isFetching alone
        const rootStore = useRootStore();
        const wrapper = mountPage();
        await flushPromises();

        rootStore.isProjectUpdating = true;

        expect(getHardwareBackHandler()()).toBe(false);
        await flushPromises();

        expect(routerReplace).not.toHaveBeenCalled();

        wrapper.unmount();
    });

    it('blocks the hardware back button while a download is in flight', async () => {
        const wrapper = mountPage();
        await flushPromises();

        wrapper.vm.state.isFetching = true;
        getHardwareBackHandler()();
        await flushPromises();

        expect(routerReplace).not.toHaveBeenCalled();

        wrapper.unmount();
    });

    it('lets the hardware back button through when idle', async () => {
        const wrapper = mountPage();
        await flushPromises();

        getHardwareBackHandler()();
        await flushPromises();

        expect(routerReplace).toHaveBeenCalledWith(
            expect.objectContaining({ name: PARAMETERS.ROUTES.ENTRIES })
        );

        wrapper.unmount();
    });

    it('ignores the toolbar back button while a project update is in flight', async () => {
        const rootStore = useRootStore();
        const wrapper = mountPage();
        await flushPromises();

        rootStore.isProjectUpdating = true;
        await wrapper.vm.goBack();
        await flushPromises();

        expect(routerReplace).not.toHaveBeenCalled();
        expect(notificationService.confirmSingle).not.toHaveBeenCalled();

        wrapper.unmount();
    });

    it('shows an in-place spinner and disables the loading form button', async () => {
        const wrapper = mountPage();
        await flushPromises();

        wrapper.vm.state.forms.push(
            {ref: 'form-a', formRef: 'form-a', name: 'Form A'},
            {ref: 'form-b', formRef: 'form-b', name: 'Form B'}
        );
        wrapper.vm.state.enabledButtons['form-b'] = true;
        wrapper.vm.state.loadingFormRef = 'form-a';
        await nextTick();

        const items = wrapper.findAll('ion-item');
        const loadingButton = items[0].find('ion-button');
        expect(loadingButton.attributes('disabled')).toBe('true');
        expect(loadingButton.find('ion-spinner.download-entries-spinner').exists()).toBe(true);
        expect(loadingButton.find('ion-icon').exists()).toBe(false);

        const idleButton = items[1].find('ion-button');
        expect(idleButton.attributes('disabled')).toBe('false');
        expect(idleButton.find('ion-spinner').exists()).toBe(false);
        expect(idleButton.find('ion-icon').exists()).toBe(true);

        wrapper.unmount();
    });

    it('navigates back from the toolbar when idle', async () => {
        const wrapper = mountPage();
        await flushPromises();

        await wrapper.vm.goBack();
        await flushPromises();

        expect(routerReplace).toHaveBeenCalledWith(
            expect.objectContaining({ name: PARAMETERS.ROUTES.ENTRIES })
        );

        wrapper.unmount();
    });
});
