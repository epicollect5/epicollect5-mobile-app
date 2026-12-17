import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { setActivePinia, createPinia } from 'pinia';
import ModalProjectUpdater from '@/components/modals/ModalProjectUpdater.vue';
import { useRootStore } from '@/stores/root-store';
import { STRINGS } from '@/config/strings';

vi.mock('@ionic/vue', () => ({
    modalController: {
        create: vi.fn(),
        dismiss: vi.fn()
    }
}));

vi.mock('ionicons/icons', () => ({
    checkmark: 'checkmark'
}));

describe('ModalProjectUpdater', () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        const rootStore = useRootStore();
        rootStore.language = 'en';
        rootStore.progressUpdate = { total: 0, done: 0, formName: '', entriesDone: 0, entriesTotal: 0 };
        rootStore.updateDone = false;
        STRINGS.en.status_codes = { ec5_137: 'done-message' };
        STRINGS.en.labels = { ...STRINGS.en.labels, entries_checked: 'Entries updated' };
    });

    it('fades the progress phase in', () => {
        const wrapper = mount(ModalProjectUpdater, {
            props: { header: 'Updating project' }
        });
        const progress = wrapper.find('.progress-update');
        expect(progress.exists()).toBe(true);
        expect(progress.classes()).toContain('animate__fadeIn');
    });

    it('renders the full ui at load, before any progress arrives', () => {
        const wrapper = mount(ModalProjectUpdater, {
            props: { header: 'Updating project' }
        });

        //the entries block is visible from the start with zero placeholders:
        //no late pop-in (FOUC)
        expect(wrapper.text()).toContain('Entries updated');
        expect(wrapper.text()).toContain('0 / 0');
        expect(wrapper.text()).toContain('0%');
        //a single loader: the project-wide entries bar. The per-form name,
        //count and bar are gone, since the entries total spans the project
        expect(wrapper.findAll('ion-progress-bar')).toHaveLength(1);
        expect(wrapper.find('ion-item-divider.form-name').exists()).toBe(false);
        expect(wrapper.text()).not.toContain('Forms checked');
    });

    it('renders the entries checked line and bar while entries are migrating', async () => {
        const rootStore = useRootStore();
        const wrapper = mount(ModalProjectUpdater, {
            props: { header: 'Updating project' }
        });

        rootStore.progressUpdate = { total: 1, done: 0, formName: 'Form A', entriesDone: 15000, entriesTotal: 30000 };
        await wrapper.vm.$nextTick();

        expect(wrapper.text()).toContain('Entries updated');
        expect(wrapper.text()).toContain('15000 / 30000');
        //the form being migrated is not named: entries are tracked project-wide
        expect(wrapper.text()).not.toContain('Form A');
        const bars = wrapper.findAll('ion-progress-bar');
        expect(bars).toHaveLength(1);
        expect(bars[0].attributes('value')).toBe('0.5');
        expect(bars[0].attributes('color')).toBe('primary');
    });

    it('keeps the entries block visible with zero placeholders when there is nothing to migrate', async () => {
        const rootStore = useRootStore();
        const wrapper = mount(ModalProjectUpdater, {
            props: { header: 'Updating project' }
        });

        rootStore.progressUpdate = { total: 2, done: 1, formName: '', entriesDone: 0, entriesTotal: 0 };
        await wrapper.vm.$nextTick();

        expect(wrapper.text()).toContain('Entries updated');
        expect(wrapper.text()).toContain('0 / 0');
        expect(wrapper.findAll('ion-progress-bar')).toHaveLength(1);
    });

    it('renders the updating block in the agreed order', async () => {
        const rootStore = useRootStore();
        const wrapper = mount(ModalProjectUpdater, {
            props: { header: 'Updating project' }
        });
        rootStore.progressUpdate = { total: 1, done: 0, formName: 'Form A', entriesDone: 1, entriesTotal: 2 };
        await wrapper.vm.$nextTick();

        //top level: spinner, then the entries progress block
        const firstClass = (el) => (el.className ? el.className.split(' ')[0] : el.tagName.toLowerCase());
        const block = wrapper.find('.updater-body > div');
        const topLevel = Array.from(block.element.children).map(firstClass);
        expect(topLevel).toEqual([
            'spinner-update',
            'progress-update'
        ]);
        //inside the progress block: entries count, entries bar, entries %
        const progressBlock = Array.from(wrapper.find('.progress-update').element.children)
            .map(firstClass);
        expect(progressBlock).toEqual([
            'ion-item',
            'ion-progress-bar',
            'ion-item'
        ]);
    });

    it('caps the bar and percentage at 99% while the update is still running', async () => {
        const rootStore = useRootStore();
        const wrapper = mount(ModalProjectUpdater, {
            props: { header: 'Updating project' }
        });

        //final tick before the anti-flash hold: everything is complete but
        //the done phase has not flipped yet
        rootStore.progressUpdate = { total: 1, done: 1, formName: 'Form A', entriesDone: 30000, entriesTotal: 30000 };
        await wrapper.vm.$nextTick();

        expect(wrapper.text()).toContain('99%');
        expect(wrapper.text()).not.toContain('100%');
        const bars = wrapper.findAll('ion-progress-bar');
        expect(bars[0].attributes('value')).toBe('0.99');
        //count stays truthful
        expect(wrapper.text()).toContain('30000 / 30000');
    });

    it('fades the done phase in instead of snapping', async () => {
        const rootStore = useRootStore();
        const wrapper = mount(ModalProjectUpdater, {
            props: { header: 'Updating project' }
        });
        rootStore.updateDone = true;
        await wrapper.vm.$nextTick();
        expect(wrapper.html()).toContain('done-message');
        const done = wrapper.find('.updater-body > .animate__fadeIn');
        expect(done.exists()).toBe(true);
        expect(done.classes()).toContain('animate__animated');
        expect(done.classes()).toContain('animate__fadeIn');
    });
});
