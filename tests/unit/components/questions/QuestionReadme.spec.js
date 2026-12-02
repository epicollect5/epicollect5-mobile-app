import {mount} from '@vue/test-utils';
import {describe, it, expect, beforeEach, vi} from 'vitest';
import {setActivePinia, createPinia} from 'pinia';
import QuestionReadme from '@/components/questions/QuestionReadme.vue';

//the real htmlDecode must run: this spec proves what users actually see
//when a README question contains links, images or bare urls
vi.mock('@/services/entry/question-common-service', () => ({
    questionCommonService: {
        setUpInputParams: (state, inputRef, entriesAddState) => {
            state.question = entriesAddState.questions[inputRef];
        }
    }
}));

function mountReadme (storedQuestion) {
    return mount(QuestionReadme, {
        props: {
            inputRef: 'ir1',
            type: 'readme'
        },
        global: {
            provide: {
                entriesAddState: {questions: {ir1: storedQuestion}}
            }
        }
    });
}

describe('QuestionReadme rendering', () => {

    beforeEach(() => {
        setActivePinia(createPinia());
    });

    it('drops img elements from the rendered dom', () => {
        const wrapper = mountReadme(
            '&lt;p&gt;Step one&lt;/p&gt;&lt;img src=&quot;data:image/png;base64,iVBORw0KGgo=&quot;&gt;&lt;p&gt;Step two&lt;/p&gt;'
        );

        expect(wrapper.find('img').exists()).toBe(false);
        expect(wrapper.text()).toContain('Step one');
        expect(wrapper.text()).toContain('Step two');
    });

    it('drops hot-linked img elements from the rendered dom', () => {
        const wrapper = mountReadme(
            '&lt;p&gt;Chart below&lt;/p&gt;&lt;img src=&quot;https://epicollect5.example/chart.png&quot;&gt;'
        );

        expect(wrapper.find('img').exists()).toBe(false);
        expect(wrapper.text()).not.toContain('chart.png');
        expect(wrapper.text()).toContain('Chart below');
    });

    it('renders anchors as inert text: no a element, no href, label kept', () => {
        const wrapper = mountReadme(
            '&lt;p&gt;See the &lt;a href=&quot;https://epicollect5.example/docs&quot;&gt;documentation&lt;/a&gt; for details&lt;/p&gt;'
        );

        expect(wrapper.find('a').exists()).toBe(false);
        expect(wrapper.html()).not.toContain('href');
        expect(wrapper.text()).toContain('documentation');
        expect(wrapper.text()).toContain('for details');
    });

    it('renders bare urls as plain text (no linkification)', () => {
        const wrapper = mountReadme(
            '&lt;p&gt;Visit https://epicollect5.example/help or http://epicollect5.example/faq&lt;/p&gt;'
        );

        expect(wrapper.find('a').exists()).toBe(false);
        expect(wrapper.text()).toContain('https://epicollect5.example/help');
        expect(wrapper.text()).toContain('http://epicollect5.example/faq');
    });

    it('keeps formatting markup rendering normally', () => {
        const wrapper = mountReadme(
            '&lt;p&gt;&lt;strong&gt;Important&lt;/strong&gt; and &lt;em&gt;optional&lt;/em&gt;&lt;/p&gt;'
        );

        expect(wrapper.find('strong').exists()).toBe(true);
        expect(wrapper.find('em').exists()).toBe(true);
        expect(wrapper.text()).toContain('Important');
        expect(wrapper.text()).toContain('optional');
    });
});
