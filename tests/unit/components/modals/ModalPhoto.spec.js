import ModalPhoto from '@/components/modals/ModalPhoto.vue';
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useRootStore } from '@/stores/root-store';
import { STRINGS } from '@/config/strings';

const rollbarMock = vi.hoisted(() => ({ critical: vi.fn(), criticalWithContext: vi.fn() }));

vi.mock('@/services/utilities/rollbar-service', () => ({ rollbarService: rollbarMock }));
vi.mock('@capacitor/share', () => ({ Share: { share: vi.fn() } }));

//swiper tags are hyphenated components: the stubs render the default slot so
//the img inside swiper-zoom-container stays reachable (ion-* tags are raw
//custom elements and need no stub)
const SwiperStub = { name: 'Swiper', template: '<div><slot /></div>' };
const SwiperSlideStub = { name: 'SwiperSlide', template: '<div><slot /></div>' };

beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
});

const imageSource = 'https://five.epicollect.net/storage/missing.jpg';

const mountPhotoViewer = () => mount(ModalPhoto, {
    props: {
        imageSource,
        fileSource: '/local/path.jpg',
        isPWA: true
    },
    global: {
        components: {
            swiper: SwiperStub,
            'swiper-slide': SwiperSlideStub
        }
    }
});

describe('ModalPhoto component', () => {

    it('hides the spinner and shows the image after a successful load', async () => {
        const wrapper = mountPhotoViewer();

        expect(wrapper.find('ion-spinner').isVisible()).toBe(true);
        expect(wrapper.find('img').isVisible()).toBe(true);
        expect(wrapper.find('[data-translate="error"]').isVisible()).toBe(false);

        await wrapper.find('img').trigger('load');

        expect(wrapper.find('ion-spinner').isVisible()).toBe(false);
        expect(wrapper.find('img').isVisible()).toBe(true);
        expect(wrapper.find('[data-translate="error"]').isVisible()).toBe(false);
        expect(rollbarMock.criticalWithContext).not.toHaveBeenCalled();
    });

    it('stops the spinner and reports a failed image load', async () => {
        const wrapper = mountPhotoViewer();

        await wrapper.find('img').trigger('error');

        expect(wrapper.find('ion-spinner').isVisible()).toBe(false);
        expect(wrapper.find('img').isVisible()).toBe(false);
        expect(wrapper.find('[data-translate="error"]').isVisible()).toBe(true);
        expect(wrapper.find('[data-translate="error"]').text()).toBe(STRINGS.en.labels.error);
        expect(rollbarMock.criticalWithContext).toHaveBeenCalledWith('photo viewer load failed', { imageSource });
    });

    it('shows the error message in the active language', async () => {
        const rootStore = useRootStore();
        rootStore.language = 'it';
        const wrapper = mountPhotoViewer();

        await wrapper.find('img').trigger('error');

        expect(wrapper.find('[data-translate="error"]').text()).toBe(STRINGS.it.labels.error);
    });
});
