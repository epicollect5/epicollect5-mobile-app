import { jumpsService } from '@/services/entry/jumps-service';
import { projectModel } from '@/models/project-model';
import { vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';

//imp: mock nested modules until it fixes "Failed to load /src/components/HeaderModal"
vi.mock('@/services/errors-service', () => {
    const errorsService = vi.fn();
    return { errorsService };
});

vi.mock('@/models/project-model', () => ({
    projectModel: {
        getFormBranches: vi.fn(() => ({}))
    }
}));

//a form with two branch questions: their refs are the branch owners
const formRef = '548d97a8ec0d4bdfac131834f331a65d_6310b618055cf';
const owners = ['branch-owner-1', 'branch-owner-2'];

function makeEntry (overrides = {}) {
    return {
        formRef,
        answers: {
            [owners[0]]: { was_jumped: false, answer: '' },
            [owners[1]]: { was_jumped: false, answer: '' },
            ...overrides
        }
    };
}

describe('hasJumpedBranchOwner', () => {

    beforeEach(() => {
        setActivePinia(createPinia());
        projectModel.getFormBranches.mockReturnValue({ [owners[0]]: [], [owners[1]]: [] });
    });

    it('is false when the form has no branches', () => {
        projectModel.getFormBranches.mockReturnValue({});

        expect(jumpsService.hasJumpedBranchOwner(makeEntry())).toBe(false);
    });

    it('is false when no branch owner input is jumped', () => {
        expect(jumpsService.hasJumpedBranchOwner(makeEntry())).toBe(false);
    });

    it('is true when at least one branch owner input is jumped', () => {
        const entry = makeEntry({
            [owners[1]]: { was_jumped: true, answer: '' }
        });

        expect(jumpsService.hasJumpedBranchOwner(entry)).toBe(true);
    });

    it('ignores jumped inputs that do not own a branch', () => {
        const entry = makeEntry({
            'plain-question': { was_jumped: true, answer: '' }
        });

        expect(jumpsService.hasJumpedBranchOwner(entry)).toBe(false);
    });

    it('does not crash when the owner answer object is missing', () => {
        // imp: reproduces the Rollbar crash (entry edited after a failed upload
        // with "Question answer missing"): a branch owner input ref has no
        // corresponding answer object
        const entry = { formRef, answers: {} };

        expect(() => jumpsService.hasJumpedBranchOwner(entry)).not.toThrow();
        expect(jumpsService.hasJumpedBranchOwner(entry)).toBe(false);
    });
});
