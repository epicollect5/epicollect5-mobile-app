import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { projectModel } from '@/models/project-model.js';

vi.mock('@/stores/root-store', () => ({
    useRootStore: vi.fn(() => ({}))
}));

function seedProjectExtra() {
    projectModel.project_extra = {
        forms: {
            'form-1': {
                branch: {
                    'branch-owner': ['branch-photo', 'branch-text', 'branch-group']
                },
                group: {
                    'branch-group': ['group-audio', 'group-text']
                }
            }
        },
        inputs: {
            'branch-photo': { data: { type: 'photo', ref: 'branch-photo' } },
            'branch-text': { data: { type: 'text', ref: 'branch-text' } },
            'branch-group': { data: { type: 'group', ref: 'branch-group' } },
            'group-audio': { data: { type: 'audio', ref: 'group-audio' } },
            'group-text': { data: { type: 'text', ref: 'group-text' } }
        }
    };
}

describe('projectModel.getBranchMediaQuestions', () => {

    beforeEach(() => {
        seedProjectExtra();
    });

    it('returns direct and group-nested media refs for the branch', () => {
        expect(projectModel.getBranchMediaQuestions('form-1', 'branch-owner'))
            .toEqual(['branch-photo', 'group-audio']);
    });

    it('returns an empty array for an unknown branch', () => {
        expect(projectModel.getBranchMediaQuestions('form-1', 'no-such-branch'))
            .toEqual([]);
    });
});

describe('projectModel form refs with missing project', () => {

    beforeEach(() => {
        projectModel.project_extra = {};
    });

    it('returns empty string for first, last, next and parent form refs', () => {
        expect(projectModel.getFirstFormRef()).toBe('');
        expect(projectModel.getLastFormRef()).toBe('');
        expect(projectModel.getNextFormRef('form-1')).toBe('');
        expect(projectModel.getParentFormRef('form-1')).toBe('');
    });

    it('returns 0 for form index', () => {
        expect(projectModel.getFormIndex('form-1')).toBe(0);
    });

    it('returns empty string when project has no forms', () => {
        projectModel.project_extra = { project: {} };
        expect(projectModel.getFirstFormRef()).toBe('');
        expect(projectModel.getLastFormRef()).toBe('');
        expect(projectModel.getNextFormRef('form-1')).toBe('');
        expect(projectModel.getParentFormRef('form-1')).toBe('');
        expect(projectModel.getFormIndex('form-1')).toBe(0);
    });
});

describe('projectModel form refs in order', () => {

    beforeEach(() => {
        projectModel.project_extra = { project: { forms: ['form-1', 'form-2', 'form-3'] } };
    });

    it('resolves first, last, next, parent and index', () => {
        expect(projectModel.getFirstFormRef()).toBe('form-1');
        expect(projectModel.getLastFormRef()).toBe('form-3');
        expect(projectModel.getNextFormRef('form-1')).toBe('form-2');
        expect(projectModel.getNextFormRef('form-3')).toBe('');
        expect(projectModel.getParentFormRef('form-2')).toBe('form-1');
        expect(projectModel.getParentFormRef('form-1')).toBe('');
        expect(projectModel.getFormIndex('form-2')).toBe(1);
        expect(projectModel.getFormIndex('unknown')).toBe(0);
    });
});

describe('projectModel.getProjectMappings', () => {

    afterEach(() => {
        projectModel.mapping = {};
    });

    it('returns an array mapping unchanged', () => {
        const mapping = [{name: 'default', is_default: true, forms: {}}];
        projectModel.mapping = mapping;
        expect(projectModel.getProjectMappings()).toBe(mapping);
    });

    it('turns an index-keyed object mapping into the array of its entries', () => {
        const first = {name: 'first', is_default: true, forms: {}, map_index: 0};
        const second = {name: 'second', is_default: false, forms: {}, map_index: 3};
        projectModel.mapping = {'0': first, '3': second};
        expect(projectModel.getProjectMappings()).toEqual([first, second]);
    });

    it('leaves values that are not a mapping list untouched', () => {
        //no mapping loaded yet
        expect(projectModel.getProjectMappings()).toEqual({});

        //legacy single mapping object: must not become a one-item array
        const legacy = {forms: {form_ref: []}};
        projectModel.mapping = legacy;
        expect(projectModel.getProjectMappings()).toBe(legacy);

        //array-like object whose values are not mappings
        const other = {a: {map_to: 'x'}};
        projectModel.mapping = other;
        expect(projectModel.getProjectMappings()).toBe(other);
    });
});
