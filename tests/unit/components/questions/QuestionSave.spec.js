import {mount} from '@vue/test-utils';
import {describe, it, expect, beforeEach, vi} from 'vitest';
import {setActivePinia, createPinia} from 'pinia';
import {useRootStore} from '@/stores/root-store';
import QuestionSave from '@/components/questions/QuestionSave.vue';
import {entryService} from '@/services/entry/entry-service';
import {STRINGS} from '@/config/strings';
import {PARAMETERS} from '@/config';

//the save screen only decides *when* the branches-to-be-deleted warning is
//shown: the jumped-owner rule lives in entryService.hasJumpedBranchOwner
//(covered in the jumps-service specs), so the service is stubbed here
vi.mock('@/services/entry/entry-service', () => ({
    entryService: {
        action: null,
        hasJumpedBranchOwner: vi.fn()
    }
}));

describe('QuestionSave branches-to-be-deleted warning (PWA)', () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        vi.clearAllMocks();
        const rootStore = useRootStore();
        rootStore.language = 'en';
        rootStore.isPWA = true;
        //an edit of a hierarchy entry with no jumped branch owner
        entryService.action = PARAMETERS.ENTRY_EDIT;
        entryService.hasJumpedBranchOwner.mockReturnValue(false);
    });

    //ion-* tags are raw custom elements in tests, so the template needs no stubs
    const factory = (isBranch = false) => {
        return mount(QuestionSave, {
            props: {type: 'save'},
            global: {
                provide: {
                    entriesAddState: {
                        isSavingEntry: false,
                        questionParams: {isBranch}
                    }
                }
            }
        });
    };

    const findWarning = (wrapper) => wrapper.find('ion-item[color="warning"]');

    it('does not show the warning when creating a new entry', () => {
        entryService.action = PARAMETERS.ENTRY_ADD;
        //a new entry owns no existing branch entries, even when a jump skips a
        //branch question
        entryService.hasJumpedBranchOwner.mockReturnValue(true);

        const wrapper = factory();

        expect(findWarning(wrapper).exists()).toBe(false);
        expect(wrapper.findAll('ion-button')).toHaveLength(1);
        wrapper.unmount();
    });

    it('does not show the warning when editing and no branch-owner input is jumped', () => {
        const wrapper = factory();

        expect(findWarning(wrapper).exists()).toBe(false);
        expect(wrapper.findAll('ion-button')).toHaveLength(1);
        wrapper.unmount();
    });

    it('shows the warning when editing and at least one branch-owner input is jumped', () => {
        entryService.hasJumpedBranchOwner.mockReturnValue(true);

        const wrapper = factory();
        const warning = findWarning(wrapper);

        expect(warning.exists()).toBe(true);
        expect(warning.find('ion-label').text()).toContain(STRINGS.en.labels.branches_to_be_deleted_warning);

        //the docs link opens in a new tab, without handing the docs page a
        //reference back to the app window
        const link = warning.find('a');
        expect(link.text()).toBe(STRINGS.en.labels.more_info);
        expect(link.attributes()).toMatchObject({
            href: PARAMETERS.JUMPS_AND_BRANCHES_DOCS_URL,
            target: '_blank',
            rel: 'noopener noreferrer'
        });
        wrapper.unmount();
    });

    it('does not show the warning when saving a branch entry', () => {
        //a branch cannot have branches, so a jumped input never removes
        //entries here
        entryService.hasJumpedBranchOwner.mockReturnValue(true);

        const wrapper = factory(true);

        expect(findWarning(wrapper).exists()).toBe(false);
        expect(entryService.hasJumpedBranchOwner).not.toHaveBeenCalled();
        wrapper.unmount();
    });

    it('does not show the warning outside the PWA', () => {
        //the server removes the leftover branch entries on the web upload
        //only: a native save is a local database write, so the warning would
        //be false there
        useRootStore().isPWA = false;
        entryService.hasJumpedBranchOwner.mockReturnValue(true);

        const wrapper = factory();

        expect(findWarning(wrapper).exists()).toBe(false);
        expect(entryService.hasJumpedBranchOwner).not.toHaveBeenCalled();
        wrapper.unmount();
    });
});
