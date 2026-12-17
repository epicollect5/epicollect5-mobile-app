import { vi, describe, it, expect, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { versioningService } from '@/services/utilities/versioning-service';
import { projectModel } from '@/models/project-model';
import { webService } from '@/services/web-service';
import { databaseUpdateService } from '@/services/database/database-update-service';
import { databaseDeleteService } from '@/services/database/database-delete-service';
import { databaseSelectService } from '@/services/database/database-select-service';
import { deleteFileService } from '@/services/filesystem/delete-file-service';
import { downloadFileService } from '@/services/download-file-service';
import { utilsService } from '@/services/utilities/utils-service';
import { useRootStore } from '@/stores/root-store';

vi.mock('@/services/database/database-select-service', () => ({
    databaseSelectService: {
        selectEntries: vi.fn().mockResolvedValue({ rows: { length: 0 } }),
        selectEntriesForUpdate: vi.fn().mockResolvedValue({ rows: { length: 0 } }),
        countEntriesForUpdate: vi.fn().mockResolvedValue({ rows: { length: 1, item: () => ({ total: 0 }) } }),
        selectEntryUuids: vi.fn().mockResolvedValue({ rows: { length: 0 } }),
        selectBranchEntries: vi.fn().mockResolvedValue({ rows: { length: 0 } }),
        selectBranchEntriesForUpdate: vi.fn().mockResolvedValue({ rows: { length: 0 } }),
        countBranchEntriesForUpdate: vi.fn().mockResolvedValue({ rows: { length: 1, item: () => ({ total: 0 }) } }),
        selectBranchEntryUuids: vi.fn().mockResolvedValue({ rows: { length: 0 } }),
        selectProjectMedia: vi.fn().mockResolvedValue({ audios: [], photos: [], videos: [] }),
        selectDistinctFormRefs: vi.fn().mockResolvedValue([]),
        selectDistinctBranchRefsIncludingTemp: vi.fn().mockResolvedValue([])
    }
}));

vi.mock('@/services/database/database-update-service', () => ({
    databaseUpdateService: {
        updateProject: vi.fn().mockResolvedValue(),
        updateEntryAnswers: vi.fn().mockResolvedValue(),
        updateEntriesAnswers: vi.fn().mockResolvedValue()
    }
}));

vi.mock('@/services/database/database-delete-service', () => ({
    databaseDeleteService: {
        deleteFormEntries: vi.fn().mockResolvedValue(),
        deleteBranchEntry: vi.fn().mockResolvedValue(),
        deleteEntryMedia: vi.fn().mockResolvedValue()
    }
}));

vi.mock('@/services/filesystem/delete-file-service', () => ({
    deleteFileService: { removeFiles: vi.fn().mockResolvedValue() }
}));

vi.mock('@/services/download-file-service', () => ({
    downloadFileService: { downloadProjectLogo: vi.fn().mockResolvedValue() }
}));

vi.mock('@/services/utilities/utils-service', () => ({
    utilsService: {
        hasInternetConnection: vi.fn()
    }
}));

vi.mock('@/services/entry/answer-service', () => ({
    answerService: {
        createDefaultAnswer: vi.fn().mockReturnValue({ answer: '' })
    }
}));

vi.mock('@/services/web-service', () => ({
    webService: {
        getProject: vi.fn(),
        getProjectVersion: vi.fn()
    }
}));

vi.mock('@/config', () => ({
    PARAMETERS: {
        DEFAULT_LANGUAGE: 'en',
        ENTRIES_TABLE: 'entries',
        BRANCH_ENTRIES_TABLE: 'branch_entries',
        ENTRIES_UPDATE_CHUNK_SIZE: 2
    }
}));

vi.mock('@/config/strings', () => ({
    STRINGS: {
        en: {
            labels: { not_available: 'N/A' },
            status_codes: {
                ec5_116: 'Project not found or not available'
            }
        }
    }
}));

describe('versioningService.updateProject()', () => {

    beforeEach(() => {
        setActivePinia(createPinia());
        const rootStore = useRootStore();
        rootStore.language = 'en';
        projectModel.destroy();
        vi.clearAllMocks();
        //clearAllMocks keeps implementations (and queued once values) from
        //earlier tests: reset the mocks tests customise, then restore the
        //shared defaults
        databaseSelectService.selectEntriesForUpdate.mockReset();
        databaseSelectService.selectBranchEntriesForUpdate.mockReset();
        databaseSelectService.countEntriesForUpdate.mockReset();
        databaseSelectService.countBranchEntriesForUpdate.mockReset();
        databaseSelectService.selectEntriesForUpdate.mockResolvedValue({ rows: { length: 0 } });
        databaseSelectService.selectBranchEntriesForUpdate.mockResolvedValue({ rows: { length: 0 } });
        databaseSelectService.countEntriesForUpdate.mockResolvedValue({ rows: { length: 1, item: () => ({ total: 0 }) } });
        databaseSelectService.countBranchEntriesForUpdate.mockResolvedValue({ rows: { length: 1, item: () => ({ total: 0 }) } });
        databaseSelectService.selectEntryUuids.mockResolvedValue({ rows: { length: 0 } });
        databaseSelectService.selectBranchEntryUuids.mockResolvedValue({ rows: { length: 0 } });
        utilsService.hasInternetConnection.mockResolvedValue(true);
    });

    it('rejects cleanly instead of crashing when no project is loaded', async () => {
        await expect(versioningService.updateProject()).rejects.toMatchObject({
            data: {
                errors: [{ code: 'ec5_116' }]
            }
        });
        // Must not call the web service with an empty slug
        expect(webService.getProject).not.toHaveBeenCalled();
    });

    it('fetches and updates the loaded project when a project is present', async () => {
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: []
            },
            forms: {},
            inputs: {}
        });

        webService.getProject.mockResolvedValue({
            data: {
                meta: {
                    project_extra: {
                        project: {
                            details: { slug: 'test-project', ref: 'test-ref' },
                            forms: []
                        },
                        forms: {},
                        inputs: {}
                    },
                    project_mapping: {},
                    project_stats: { structure_last_updated: '2024-01-01' }
                }
            }
        });

        await expect(versioningService.updateProject()).resolves.toBe(false);
        expect(webService.getProject).toHaveBeenCalledWith('test-project');
        expect(databaseUpdateService.updateProject).toHaveBeenCalledWith(
            'test-ref',
            expect.any(String),
            expect.any(String),
            '2024-01-01'
        );
        //no form has been removed, so no cleanup is needed
        expect(databaseDeleteService.deleteFormEntries).not.toHaveBeenCalled();
        expect(downloadFileService.downloadProjectLogo).toHaveBeenCalledWith('test-project', 'test-ref');
    });

    it('uses update-specific selectors for local form and branch entries', async () => {
        versioningService.previousProjectStructure = { inputs: {} };
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_a']
            },
            forms: {
                form_ref_a: {
                    details: { name: 'Form A' },
                    inputs: [],
                    group: [],
                    branch: { branch_input_ref: ['branch_child_input'] }
                }
            },
            inputs: {}
        });
        databaseSelectService.selectEntriesForUpdate.mockResolvedValue({
            rows: {
                length: 1,
                item: () => ({ id: 1, answers: '{}' })
            }
        });

        await expect(versioningService.selectAndUpdateEntries('form_ref_a')).resolves.toBeUndefined();

        expect(databaseSelectService.selectEntriesForUpdate).toHaveBeenCalledWith('test-ref', 'form_ref_a', 0, 2);
        expect(databaseSelectService.selectBranchEntriesForUpdate).toHaveBeenCalledWith('test-ref', 'form_ref_a', 'branch_input_ref', 0, 2);
        expect(databaseSelectService.selectEntries).not.toHaveBeenCalled();
        expect(databaseSelectService.selectBranchEntries).not.toHaveBeenCalled();
    });

    it('reports per-chunk entry progress alongside forms progress', async () => {
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: []
            },
            forms: {},
            inputs: {}
        });

        webService.getProject.mockResolvedValue({
            data: {
                meta: {
                    project_extra: {
                        project: {
                            details: { slug: 'test-project', ref: 'test-ref' },
                            forms: ['form_ref_a']
                        },
                        forms: {
                            form_ref_a: {
                                details: { name: 'Form A' },
                                inputs: [],
                                group: [],
                                branch: { branch_input_ref: ['branch_child_input'] }
                            }
                        },
                        inputs: {}
                    },
                    project_mapping: {},
                    project_stats: { structure_last_updated: '2024-01-01' }
                }
            }
        });
        databaseSelectService.countEntriesForUpdate.mockResolvedValue({
            rows: { length: 1, item: () => ({ total: 5 }) }
        });
        databaseSelectService.countBranchEntriesForUpdate.mockResolvedValue({
            rows: { length: 1, item: () => ({ total: 1 }) }
        });
        //full chunk (length === chunk size 2) then exhausted, one branch entry
        databaseSelectService.selectEntriesForUpdate
            .mockResolvedValueOnce({
                rows: {
                    length: 2,
                    item: (i) => [{ id: 1, answers: '{}' }, { id: 2, answers: '{}' }][i]
                }
            })
            .mockResolvedValueOnce({ rows: { length: 0 } });
        databaseSelectService.selectBranchEntriesForUpdate.mockResolvedValueOnce({
            rows: {
                length: 1,
                item: () => ({ id: 7, answers: '{}' })
            }
        });

        const progressCalls = [];
        await versioningService.updateProject({
            onProgress: (progress) => progressCalls.push({ ...progress })
        });

        expect(databaseSelectService.countEntriesForUpdate).toHaveBeenCalledWith('test-ref', 'form_ref_a');
        expect(databaseSelectService.countBranchEntriesForUpdate).toHaveBeenCalledWith('test-ref', 'form_ref_a', 'branch_input_ref');

        //initial tick renders the full modal ui at load (form name and
        //totals), then per-chunk ticks while the form migrates (forms line
        //stays on the form in progress), then the forms-completed tick
        //closes the form
        expect(progressCalls).toEqual([
            { formIndex: 0, formsTotal: 1, formRef: 'form_ref_a', formName: 'Form A', entriesDone: 0, entriesTotal: 0 },
            { formIndex: 0, formsTotal: 1, formRef: 'form_ref_a', formName: 'Form A', entriesDone: 2, entriesTotal: 6 },
            { formIndex: 0, formsTotal: 1, formRef: 'form_ref_a', formName: 'Form A', entriesDone: 3, entriesTotal: 6 },
            { formIndex: 1, formsTotal: 1, formRef: 'form_ref_a', formName: 'Form A', entriesDone: 3, entriesTotal: 6 }
        ]);
    });

    it('credits unchanged-branch entries as checked so the form finishes at its full total', async () => {
        //the update adds a top-level input (new_input) but the existing
        //branch keeps only refs that already exist: its 100 branch entries
        //are counted in the total, never scanned, and must still be credited
        //as done — without hiding a skipped parent migration
        const oldStructure = {
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_a']
            },
            forms: {
                form_ref_a: {
                    details: { name: 'Form A' },
                    inputs: ['old_input'],
                    group: [],
                    branch: { branch_input_ref: ['old_branch_input'] }
                }
            },
            inputs: {
                old_input: { data: { ref: 'old_input', type: 'text' } },
                old_branch_input: { data: { ref: 'old_branch_input', type: 'text' } }
            }
        };
        //the model holds the old structure: updateProject captures
        //previousProjectStructure from it, like the real flow
        projectModel.loadExtraStructure(oldStructure);

        const newStructure = {
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_a']
            },
            forms: {
                form_ref_a: {
                    details: { name: 'Form A' },
                    inputs: ['old_input', 'new_input'],
                    group: [],
                    branch: { branch_input_ref: ['old_branch_input'] }
                }
            },
            inputs: {
                old_input: { data: { ref: 'old_input', type: 'text' } },
                old_branch_input: { data: { ref: 'old_branch_input', type: 'text' } },
                new_input: { data: { ref: 'new_input', type: 'text' } }
            }
        };
        webService.getProject.mockResolvedValue({
            data: {
                meta: {
                    project_extra: newStructure,
                    project_mapping: {},
                    project_stats: { structure_last_updated: '2024-01-02' }
                }
            }
        });
        databaseSelectService.countEntriesForUpdate.mockResolvedValue({
            rows: { length: 1, item: () => ({ total: 1 }) }
        });
        databaseSelectService.countBranchEntriesForUpdate.mockResolvedValue({
            rows: { length: 1, item: () => ({ total: 100 }) }
        });
        databaseSelectService.selectEntriesForUpdate
            .mockResolvedValueOnce({
                rows: {
                    length: 1,
                    item: () => ({ id: 1, answers: '{}' })
                }
            })
            .mockResolvedValueOnce({ rows: { length: 0 } });

        const progressCalls = [];
        await versioningService.updateProject({
            onProgress: (progress) => progressCalls.push({ ...progress })
        });

        //the unchanged branch is never scanned
        expect(databaseSelectService.selectBranchEntriesForUpdate).not.toHaveBeenCalled();

        //the parent entry did get migrated: its write holds the default
        //answer for the new input, so 101/101 is not hiding a skipped scan
        expect(databaseUpdateService.updateEntriesAnswers).toHaveBeenCalledWith(
            'entries',
            [{ id: 1, answers: JSON.stringify({ new_input: { answer: '' } }) }]
        );

        //the branch rows are credited upfront: the form closes at 101/101
        //instead of finishing at 1/101 with the modal stuck below 100%
        const lastTick = progressCalls[progressCalls.length - 1];
        expect(lastTick.entriesTotal).toBe(101);
        expect(lastTick.entriesDone).toBe(101);
    });

    it('skips the entry scan for forms with no new inputs and reports them as checked', async () => {
        //new structure identical to the previous one: no ref is new, so no
        //entry can change and the scan would be pure waste
        const structure = {
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_a']
            },
            forms: {
                form_ref_a: {
                    details: { name: 'Form A' },
                    inputs: ['old_input'],
                    group: [],
                    branch: {}
                }
            },
            inputs: {
                old_input: { data: { ref: 'old_input', type: 'text' } }
            }
        };
        projectModel.loadExtraStructure(structure);
        webService.getProject.mockResolvedValue({
            data: {
                meta: {
                    project_extra: structure,
                    project_mapping: {},
                    project_stats: { structure_last_updated: '2024-01-02' }
                }
            }
        });
        databaseSelectService.countEntriesForUpdate.mockResolvedValue({
            rows: { length: 1, item: () => ({ total: 3 }) }
        });

        const progressCalls = [];
        await versioningService.updateProject({
            onProgress: (progress) => progressCalls.push({ ...progress })
        });

        //no scan, no writes for the unchanged form
        expect(databaseSelectService.selectEntriesForUpdate).not.toHaveBeenCalled();
        expect(databaseUpdateService.updateEntriesAnswers).not.toHaveBeenCalled();
        //its rows are reported as checked so the progress bar completes
        expect(progressCalls).toEqual([
            { formIndex: 0, formsTotal: 1, formRef: 'form_ref_a', formName: 'Form A', entriesDone: 0, entriesTotal: 0 },
            { formIndex: 1, formsTotal: 1, formRef: 'form_ref_a', formName: 'Form A', entriesDone: 3, entriesTotal: 3 }
        ]);
    });

    it('rejects a structure whose question regex is malformed', async () => {
        const currentStructure = {
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: []
            },
            forms: {},
            inputs: {}
        };
        projectModel.loadExtraStructure(currentStructure);

        webService.getProject.mockResolvedValue({
            data: {
                meta: {
                    project_extra: {
                        project: {
                            details: { slug: 'test-project', ref: 'test-ref' },
                            forms: []
                        },
                        forms: {},
                        inputs: {
                            input_1: {
                                data: {
                                    ref: 'input_1',
                                    question: 'How many?',
                                    //malformed in both engines
                                    regex: '('
                                }
                            }
                        }
                    },
                    project_mapping: {},
                    project_stats: { structure_last_updated: '2024-01-01' }
                }
            }
        });

        await expect(versioningService.updateProject()).rejects.toMatchObject({
            isInvalidRegexError: true,
            project: { slug: 'test-project', ref: 'test-ref' },
            //the pattern itself is malformed, not merely unverifiable here: without
            //the reason this would also pass on the engine-unavailable path
            invalidRegexes: [expect.objectContaining({ regex: '(', reason: null })]
        });

        expect(databaseUpdateService.updateProject).not.toHaveBeenCalled();
        expect(downloadFileService.downloadProjectLogo).not.toHaveBeenCalled();
        //the in-memory structure is left untouched
        expect(projectModel.getProjectExtra()).toEqual(currentStructure);
    });

    it('keeps the in-memory mapping in sync with the updated structure', async () => {
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: []
            },
            forms: {},
            inputs: {}
        });
        projectModel.loadMappings({
            forms: { old_form_ref: [] }
        });

        const newMapping = {
            forms: { 'new_form_ref_6a75fca832beb': { inputs: {} } }
        };

        webService.getProject.mockResolvedValue({
            data: {
                meta: {
                    project_extra: {
                        project: {
                            details: { slug: 'test-project', ref: 'test-ref' },
                            forms: []
                        },
                        forms: {},
                        inputs: {}
                    },
                    project_mapping: newMapping,
                    project_stats: { structure_last_updated: '2024-01-01' }
                }
            }
        });

        await expect(versioningService.updateProject()).resolves.toBe(false);
        expect(projectModel.getProjectMappings()).toEqual(newMapping);
    });

    it('removes the entries and media of branches removed from the project', async () => {
        //previous structure: form with two branches (branch_a, branch_b)
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_1']
            },
            forms: {
                form_ref_1: {
                    details: { name: 'Form' },
                    inputs: [],
                    branch: {
                        branch_a: ['input_a'],
                        branch_b: ['input_b']
                    }
                }
            },
            inputs: {}
        });

        //new structure: branch_b has been removed
        webService.getProject.mockResolvedValue({
            data: {
                meta: {
                    project_extra: {
                        project: {
                            details: { slug: 'test-project', ref: 'test-ref' },
                            forms: ['form_ref_1']
                        },
                        forms: {
                            form_ref_1: {
                                details: { name: 'Form' },
                                inputs: [],
                                branch: {
                                    branch_a: ['input_a']
                                }
                            }
                        },
                        inputs: {}
                    },
                    project_mapping: {},
                    project_stats: { structure_last_updated: '2024-01-01' }
                }
            }
        });

        //stored branch entries reference the removed branch_b
        databaseSelectService.selectDistinctBranchRefsIncludingTemp.mockResolvedValue([
            { formRef: 'form_ref_1', branchRef: 'branch_b' }
        ]);

        const branchEntries = [
            { entry_uuid: 'branch-entry-1' },
            { entry_uuid: 'branch-entry-2' }
        ];

        databaseSelectService.selectBranchEntryUuids.mockResolvedValue({
            rows: {
                length: branchEntries.length,
                item: (i) => branchEntries[i]
            }
        });

        databaseSelectService.selectProjectMedia.mockImplementation((options) => {
            if (options.entry_uuid[0] === 'branch-entry-1') {
                return Promise.resolve({
                    audios: [],
                    photos: [{ name: 'photo-1.jpg' }],
                    videos: []
                });
            }
            return Promise.resolve({ audios: [], photos: [], videos: [] });
        });

        await expect(versioningService.updateProject()).resolves.toBe(false);

        //cleanup only targets the removed branch
        expect(databaseSelectService.selectBranchEntryUuids).toHaveBeenCalledWith(
            'test-ref', 'form_ref_1', 'branch_b'
        );
        expect(databaseSelectService.selectBranchEntryUuids).not.toHaveBeenCalledWith(
            'test-ref', 'form_ref_1', 'branch_a'
        );

        //media files are removed before the rows
        expect(databaseDeleteService.deleteEntryMedia).toHaveBeenCalledWith('branch-entry-1');
        expect(databaseDeleteService.deleteEntryMedia).toHaveBeenCalledWith('branch-entry-2');
        expect(databaseDeleteService.deleteBranchEntry).toHaveBeenCalledWith('branch-entry-1');
        expect(databaseDeleteService.deleteBranchEntry).toHaveBeenCalledWith('branch-entry-2');
        expect(deleteFileService.removeFiles).toHaveBeenCalledWith([
            { name: 'photo-1.jpg' }
        ]);
        expect(downloadFileService.downloadProjectLogo).toHaveBeenCalledWith('test-project', 'test-ref');
    });

    it('removes the entries and media of forms removed from the project', async () => {
        //previous structure: two forms (parent A, child B)
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_a', 'form_ref_b']
            },
            forms: {
                form_ref_a: {
                    details: { name: 'Form A' },
                    inputs: [],
                    branch: {}
                },
                form_ref_b: {
                    details: { name: 'Form B' },
                    inputs: [],
                    branch: {}
                }
            },
            inputs: {}
        });

        //new structure: form B has been removed on the server
        webService.getProject.mockResolvedValue({
            data: {
                meta: {
                    project_extra: {
                        project: {
                            details: { slug: 'test-project', ref: 'test-ref' },
                            forms: ['form_ref_a']
                        },
                        forms: {
                            form_ref_a: {
                                details: { name: 'Form A' },
                                inputs: [],
                                branch: {}
                            }
                        },
                        inputs: {}
                    },
                    project_mapping: {},
                    project_stats: { structure_last_updated: '2024-01-01' }
                }
            }
        });

        //form B has entries and media on the device
        databaseSelectService.selectDistinctFormRefs.mockResolvedValue(['form_ref_b']);
        databaseSelectService.selectEntryUuids.mockImplementation((projectRef, formRef) => {
            if (formRef === 'form_ref_b') {
                return Promise.resolve({
                    rows: {
                        length: 2,
                        item: (i) => [
                            { entry_uuid: 'entry-1' },
                            { entry_uuid: 'entry-2' }
                        ][i]
                    }
                });
            }
            return Promise.resolve({ rows: { length: 0 } });
        });
        databaseSelectService.selectBranchEntryUuids.mockImplementation((projectRef, formRef) => {
            if (formRef === 'form_ref_b') {
                return Promise.resolve({
                    rows: {
                        length: 1,
                        item: () => ({ entry_uuid: 'branch-entry-1' })
                    }
                });
            }
            return Promise.resolve({ rows: { length: 0 } });
        });
        databaseSelectService.selectProjectMedia.mockImplementation((options) => {
            if (options.entry_uuid[0] === 'entry-1') {
                return Promise.resolve({
                    audios: [],
                    photos: [{ name: 'photo-1.jpg' }],
                    videos: []
                });
            }
            return Promise.resolve({ audios: [], photos: [], videos: [] });
        });

        await expect(versioningService.updateProject()).resolves.toBe(false);

        //cleanup only targets the removed form
        expect(databaseDeleteService.deleteFormEntries).toHaveBeenCalledWith('test-ref', ['form_ref_b']);
        //media is fetched one entry at a time (selectProjectMedia only supports a single entry_uuid)
        expect(databaseSelectService.selectProjectMedia).toHaveBeenCalledWith({
            project_ref: 'test-ref',
            synced: null,
            entry_uuid: ['entry-1']
        });
        expect(databaseSelectService.selectProjectMedia).toHaveBeenCalledWith({
            project_ref: 'test-ref',
            synced: null,
            entry_uuid: ['branch-entry-1']
        });
        //media files are removed before the rows
        expect(deleteFileService.removeFiles).toHaveBeenCalledWith([
            { name: 'photo-1.jpg' }
        ]);
        expect(downloadFileService.downloadProjectLogo).toHaveBeenCalledWith('test-project', 'test-ref');
    });

    it('rejects when the cleanup of removed forms fails', async () => {
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_a', 'form_ref_b']
            },
            forms: {
                form_ref_a: {
                    details: { name: 'Form A' },
                    inputs: [],
                    branch: {}
                },
                form_ref_b: {
                    details: { name: 'Form B' },
                    inputs: [],
                    branch: {}
                }
            },
            inputs: {}
        });
        projectModel.setLastUpdated('2023-01-01');

        webService.getProject.mockResolvedValue({
            data: {
                meta: {
                    project_extra: {
                        project: {
                            details: { slug: 'test-project', ref: 'test-ref' },
                            forms: ['form_ref_a']
                        },
                        forms: {
                            form_ref_a: {
                                details: { name: 'Form A' },
                                inputs: [],
                                branch: {}
                            }
                        },
                        inputs: {}
                    },
                    project_mapping: {},
                    project_stats: { structure_last_updated: '2024-01-01' }
                }
            }
        });

        //stale entries of the removed form are still stored locally
        databaseSelectService.selectDistinctFormRefs.mockResolvedValue(['form_ref_b']);
        //no stale branches
        databaseSelectService.selectDistinctBranchRefsIncludingTemp.mockResolvedValue([]);

        //cleanup failure must block the project update
        databaseDeleteService.deleteFormEntries.mockRejectedValue(new Error('db error'));

        await expect(versioningService.updateProject()).rejects.toMatchObject({ isStaleCleanupError: true });
        expect(databaseDeleteService.deleteFormEntries).toHaveBeenCalledWith('test-ref', ['form_ref_b']);
        expect(downloadFileService.downloadProjectLogo).not.toHaveBeenCalled();
        //model and database were never persisted, so only the in-memory
        //model is restored — no second DB write is needed and cannot fail
        expect(projectModel.getLastUpdated()).toBe('2023-01-01');
        expect(projectModel.getProjectExtra().project.forms).toEqual(['form_ref_a', 'form_ref_b']);
        expect(databaseUpdateService.updateProject).not.toHaveBeenCalled();
    });

    it('restores the in-memory model when stale-entry cleanup fails (no DB rollback needed)', async () => {
        const previousMapping = { forms: { old_form: [] } };
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_a', 'form_ref_b']
            },
            forms: {
                form_ref_a: {
                    details: { name: 'Form A' },
                    inputs: [],
                    branch: {}
                },
                form_ref_b: {
                    details: { name: 'Form B' },
                    inputs: [],
                    branch: {}
                }
            },
            inputs: {}
        });
        projectModel.loadMappings(previousMapping);
        projectModel.setLastUpdated('2023-01-01');

        webService.getProject.mockResolvedValue({
            data: {
                meta: {
                    project_extra: {
                        project: {
                            details: { slug: 'test-project', ref: 'test-ref' },
                            forms: ['form_ref_a']
                        },
                        forms: {
                            form_ref_a: {
                                details: { name: 'Form A' },
                                inputs: [],
                                branch: {}
                            }
                        },
                        inputs: {}
                    },
                    project_mapping: {},
                    project_stats: { structure_last_updated: '2024-01-01' }
                }
            }
        });

        //stale entries of the removed form are still stored locally
        databaseSelectService.selectDistinctFormRefs.mockResolvedValue(['form_ref_b']);
        //no stale branches
        databaseSelectService.selectDistinctBranchRefsIncludingTemp.mockResolvedValue([]);

        const cleanupError = new Error('cleanup db error');
        databaseDeleteService.deleteFormEntries.mockRejectedValue(cleanupError);

        await expect(versioningService.updateProject()).rejects.toBe(cleanupError);
        //in-memory model is restored without touching the database
        expect(projectModel.getProjectExtra().project.forms).toEqual(['form_ref_a', 'form_ref_b']);
        expect(projectModel.getProjectMappings()).toEqual(previousMapping);
        expect(projectModel.getLastUpdated()).toBe('2023-01-01');
        expect(databaseUpdateService.updateProject).not.toHaveBeenCalled();
        expect(downloadFileService.downloadProjectLogo).not.toHaveBeenCalled();
    });

    it('restores the in-memory model when the entry count queries fail', async () => {
        const previousMapping = { forms: { old_form: [] } };
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_a']
            },
            forms: {
                form_ref_a: {
                    details: { name: 'Form A' },
                    inputs: [],
                    branch: {}
                }
            },
            inputs: {}
        });
        projectModel.loadMappings(previousMapping);
        projectModel.setLastUpdated('2023-01-01');

        webService.getProject.mockResolvedValue({
            data: {
                meta: {
                    //the replacement structure differs from the old one (it
                    //adds new_input): a regression that skips the structure
                    //restore would leave the new input loaded and fail below
                    project_extra: {
                        project: {
                            details: { slug: 'test-project', ref: 'test-ref' },
                            forms: ['form_ref_a']
                        },
                        forms: {
                            form_ref_a: {
                                details: { name: 'Form A' },
                                inputs: ['new_input'],
                                branch: {}
                            }
                        },
                        inputs: {
                            new_input: { data: { ref: 'new_input', type: 'text' } }
                        }
                    },
                    project_mapping: {},
                    project_stats: { structure_last_updated: '2024-01-01' }
                }
            }
        });

        //the count runs after the in-memory model was swapped to the new
        //structure: without a restore the new last_updated would make
        //checkProjectVersion() skip the retry for the whole session
        const countError = new Error('count db error');
        databaseSelectService.countEntriesForUpdate.mockRejectedValueOnce(countError);

        await expect(versioningService.updateProject()).rejects.toBe(countError);
        //the complete old structure is restored, not just mappings/last_updated
        expect(projectModel.getProjectExtra()).toEqual({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_a']
            },
            forms: {
                form_ref_a: {
                    details: { name: 'Form A' },
                    inputs: [],
                    branch: {}
                }
            },
            inputs: {}
        });
        expect(projectModel.getProjectMappings()).toEqual(previousMapping);
        expect(projectModel.getLastUpdated()).toBe('2023-01-01');
        expect(databaseUpdateService.updateProject).not.toHaveBeenCalled();
        expect(downloadFileService.downloadProjectLogo).not.toHaveBeenCalled();
    });

    it('keeps cleanup retryable after media is removed but database cleanup fails', async () => {
        const mediaFile = {
            file_path: 'file:///data/photos/',
            project_ref: 'test-ref',
            file_name: 'photo-1.jpg'
        };

        databaseSelectService.selectEntryUuids.mockResolvedValue({
            rows: {
                length: 1,
                item: () => ({ entry_uuid: 'entry-1' })
            }
        });
        databaseSelectService.selectBranchEntryUuids.mockResolvedValue({ rows: { length: 0 } });
        databaseSelectService.selectProjectMedia.mockResolvedValue({
            audios: [],
            photos: [mediaFile],
            videos: []
        });
        databaseDeleteService.deleteFormEntries.mockRejectedValue(new Error('db error'));

        await expect(
            versioningService._removeStaleFormsEntries('test-ref', ['form_ref_b'])
        ).rejects.toThrow('db error');

        expect(deleteFileService.removeFiles).toHaveBeenCalledWith([mediaFile]);
        expect(deleteFileService.removeFiles.mock.invocationCallOrder[0])
            .toBeLessThan(databaseDeleteService.deleteFormEntries.mock.invocationCallOrder[0]);
    });

    it('rejects when the cleanup of removed branches fails', async () => {
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_1']
            },
            forms: {
                form_ref_1: {
                    details: { name: 'Form' },
                    inputs: [],
                    branch: {
                        branch_b: ['input_b']
                    }
                }
            },
            inputs: {}
        });
        projectModel.setLastUpdated('2023-01-01');

        webService.getProject.mockResolvedValue({
            data: {
                meta: {
                    project_extra: {
                        project: {
                            details: { slug: 'test-project', ref: 'test-ref' },
                            forms: ['form_ref_1']
                        },
                        forms: {
                            form_ref_1: {
                                details: { name: 'Form' },
                                inputs: [],
                                branch: {}
                            }
                        },
                        inputs: {}
                    },
                    project_mapping: {},
                    project_stats: { structure_last_updated: '2024-01-01' }
                }
            }
        });

        //stored branch entries reference the removed branch_b
        databaseSelectService.selectDistinctBranchRefsIncludingTemp.mockResolvedValue([
            { formRef: 'form_ref_1', branchRef: 'branch_b' }
        ]);
        //no stale forms
        databaseSelectService.selectDistinctFormRefs.mockResolvedValue([]);
        databaseDeleteService.deleteFormEntries.mockResolvedValue();

        databaseSelectService.selectBranchEntryUuids.mockResolvedValue({
            rows: {
                length: 1,
                item: (i) => [{ entry_uuid: 'branch-entry-1' }][i]
            }
        });

        //cleanup failure must block the project update
        databaseDeleteService.deleteBranchEntry.mockRejectedValue(new Error('db error'));

        await expect(versioningService.updateProject()).rejects.toMatchObject({ isStaleCleanupError: true });
        expect(databaseDeleteService.deleteBranchEntry).toHaveBeenCalledWith('branch-entry-1');
        expect(downloadFileService.downloadProjectLogo).not.toHaveBeenCalled();
        //model and database were never persisted, so only the in-memory
        //model is restored — no second DB write is needed and cannot fail
        expect(projectModel.getLastUpdated()).toBe('2023-01-01');
        expect(projectModel.getProjectExtra().project.forms).toEqual(['form_ref_1']);
        expect(projectModel.getProjectExtra().forms.form_ref_1.branch).toEqual({ branch_b: ['input_b'] });
        expect(databaseUpdateService.updateProject).not.toHaveBeenCalled();
    });

    it('retries the cleanup of a form already absent from the persisted structure', async () => {
        //the persisted structure already omits form B (a previous update persisted it
        //without form B, but its cleanup failed and left stale entries behind)
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_a']
            },
            forms: {
                form_ref_a: {
                    details: { name: 'Form A' },
                    inputs: [],
                    branch: {}
                }
            },
            inputs: {}
        });

        webService.getProject.mockResolvedValue({
            data: {
                meta: {
                    project_extra: {
                        project: {
                            details: { slug: 'test-project', ref: 'test-ref' },
                            forms: ['form_ref_a']
                        },
                        forms: {
                            form_ref_a: {
                                details: { name: 'Form A' },
                                inputs: [],
                                branch: {}
                            }
                        },
                        inputs: {}
                    },
                    project_mapping: {},
                    project_stats: { structure_last_updated: '2024-01-01' }
                }
            }
        });

        //stale entries of form B are still stored locally
        databaseSelectService.selectDistinctFormRefs.mockResolvedValue(['form_ref_b']);
        //no stale branches
        databaseSelectService.selectDistinctBranchRefsIncludingTemp.mockResolvedValue([]);
        databaseDeleteService.deleteFormEntries.mockResolvedValue();
        databaseDeleteService.deleteBranchEntry.mockResolvedValue();
        databaseSelectService.selectEntryUuids.mockImplementation((projectRef, formRef) => {
            if (formRef === 'form_ref_b') {
                return Promise.resolve({
                    rows: {
                        length: 1,
                        item: () => ({ entry_uuid: 'entry-1' })
                    }
                });
            }
            return Promise.resolve({ rows: { length: 0 } });
        });

        await expect(versioningService.updateProject()).resolves.toBe(false);

        //the cleanup is retried even though both structures omit form B
        expect(databaseSelectService.selectDistinctFormRefs).toHaveBeenCalledWith('test-ref');
        expect(databaseDeleteService.deleteFormEntries).toHaveBeenCalledWith('test-ref', ['form_ref_b']);
        expect(downloadFileService.downloadProjectLogo).toHaveBeenCalledWith('test-project', 'test-ref');
    });

    it('keeps the previous structure in the model when the persistence fails', async () => {
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_a', 'form_ref_b']
            },
            forms: {
                form_ref_a: {
                    details: { name: 'Form A' },
                    inputs: [],
                    branch: {}
                },
                form_ref_b: {
                    details: { name: 'Form B' },
                    inputs: [],
                    branch: {}
                }
            },
            inputs: {}
        });
        projectModel.setLastUpdated('2023-01-01');

        webService.getProject.mockResolvedValue({
            data: {
                meta: {
                    project_extra: {
                        project: {
                            details: { slug: 'test-project', ref: 'test-ref' },
                            forms: ['form_ref_a']
                        },
                        forms: {
                            form_ref_a: {
                                details: { name: 'Form A' },
                                inputs: [],
                                branch: {}
                            }
                        },
                        inputs: {}
                    },
                    project_mapping: {},
                    project_stats: { structure_last_updated: '2024-01-01' }
                }
            }
        });

        //persistence of the new structure fails (after cleanup has succeeded)
        databaseUpdateService.updateProject.mockRejectedValue(new Error('db error'));

        await expect(versioningService.updateProject()).rejects.toThrow('db error');

        //model and database stay consistent with the previous structure
        expect(projectModel.getProjectExtra().project.forms).toEqual(['form_ref_a', 'form_ref_b']);
        expect(projectModel.getLastUpdated()).toBe('2023-01-01');
        //cleanup runs before the persisting write, so it is invoked even though the write fails
        expect(databaseSelectService.selectDistinctFormRefs).toHaveBeenCalled();
        expect(downloadFileService.downloadProjectLogo).not.toHaveBeenCalled();
    });

    it('restores the model and keeps the previous version when a chunk write fails', async () => {
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_a']
            },
            forms: {
                form_ref_a: {
                    details: { name: 'Form A' },
                    inputs: ['old_input'],
                    group: [],
                    branch: {}
                }
            },
            inputs: {
                old_input: { data: { ref: 'old_input', type: 'text' } }
            }
        });
        projectModel.setLastUpdated('2023-01-01');

        webService.getProject.mockResolvedValue({
            data: {
                meta: {
                    project_extra: {
                        project: {
                            details: { slug: 'test-project', ref: 'test-ref' },
                            forms: ['form_ref_a']
                        },
                        forms: {
                            form_ref_a: {
                                details: { name: 'Form A' },
                                inputs: ['old_input', 'new_input'],
                                group: [],
                                branch: {}
                            }
                        },
                        inputs: {
                            old_input: { data: { ref: 'old_input', type: 'text' } },
                            new_input: { data: { ref: 'new_input', type: 'text' } }
                        }
                    },
                    project_mapping: {},
                    project_stats: { structure_last_updated: '2024-01-01' }
                }
            }
        });
        databaseSelectService.selectEntriesForUpdate.mockResolvedValueOnce({
            rows: {
                length: 1,
                item: () => ({ id: 1, answers: '{}' })
            }
        });

        const writeError = new Error('write db error');
        databaseUpdateService.updateEntriesAnswers.mockRejectedValueOnce(writeError);

        await expect(versioningService.updateProject()).rejects.toBe(writeError);

        //the old structure/mapping/version stay in the model, so the next
        //checkProjectVersion() sees the mismatch and retries
        expect(projectModel.getProjectExtra().forms.form_ref_a.inputs).toEqual(['old_input']);
        expect(projectModel.getLastUpdated()).toBe('2023-01-01');
        //the new version is never persisted, and cleanup is not attempted
        expect(databaseUpdateService.updateProject).not.toHaveBeenCalled();
        expect(databaseSelectService.selectDistinctFormRefs).not.toHaveBeenCalled();
        expect(downloadFileService.downloadProjectLogo).not.toHaveBeenCalled();
    });

    it('restores the model and keeps the previous version when a branch chunk write fails', async () => {
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_a']
            },
            forms: {
                form_ref_a: {
                    details: { name: 'Form A' },
                    inputs: [],
                    group: [],
                    branch: { branch_input_ref: ['old_branch_input'] }
                }
            },
            inputs: {
                old_branch_input: { data: { ref: 'old_branch_input', type: 'text' } }
            }
        });
        projectModel.setLastUpdated('2023-01-01');

        webService.getProject.mockResolvedValue({
            data: {
                meta: {
                    project_extra: {
                        project: {
                            details: { slug: 'test-project', ref: 'test-ref' },
                            forms: ['form_ref_a']
                        },
                        forms: {
                            form_ref_a: {
                                details: { name: 'Form A' },
                                inputs: [],
                                group: [],
                                branch: { branch_input_ref: ['old_branch_input', 'new_branch_input'] }
                            }
                        },
                        inputs: {
                            old_branch_input: { data: { ref: 'old_branch_input', type: 'text' } },
                            new_branch_input: { data: { ref: 'new_branch_input', type: 'text' } }
                        }
                    },
                    project_mapping: {},
                    project_stats: { structure_last_updated: '2024-01-01' }
                }
            }
        });
        //no parent entries: the flow moves straight to the branch chunks
        databaseSelectService.selectEntriesForUpdate.mockResolvedValueOnce({ rows: { length: 0 } });
        databaseSelectService.selectBranchEntriesForUpdate.mockResolvedValueOnce({
            rows: {
                length: 1,
                item: () => ({ id: 9, answers: '{}' })
            }
        });

        const writeError = new Error('branch write db error');
        databaseUpdateService.updateEntriesAnswers.mockRejectedValueOnce(writeError);

        await expect(versioningService.updateProject()).rejects.toBe(writeError);

        expect(projectModel.getProjectExtra().forms.form_ref_a.branch.branch_input_ref).toEqual(['old_branch_input']);
        expect(projectModel.getLastUpdated()).toBe('2023-01-01');
        expect(databaseUpdateService.updateProject).not.toHaveBeenCalled();
    });
});

describe('versioningService.selectAndUpdateEntries()', () => {

    beforeEach(() => {
        setActivePinia(createPinia());
        vi.clearAllMocks();
        versioningService.previousProjectStructure = { inputs: {} };
        //default: no local entries and no local branch entries (reset first:
        //clearAllMocks keeps implementations and queued once values)
        databaseSelectService.selectEntriesForUpdate.mockReset();
        databaseSelectService.selectBranchEntriesForUpdate.mockReset();
        databaseSelectService.selectEntriesForUpdate.mockResolvedValue({ rows: { length: 0 } });
        databaseSelectService.selectBranchEntriesForUpdate.mockResolvedValue({ rows: { length: 0 } });
    });

    function loadStructure(branch) {
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_a']
            },
            forms: {
                form_ref_a: {
                    details: { name: 'Form A' },
                    inputs: [],
                    group: [],
                    branch
                }
            },
            inputs: {
                branch_child_input: { data: { ref: 'branch_child_input', type: 'text' } },
                branch_child_input_a: { data: { ref: 'branch_child_input_a', type: 'text' } },
                branch_child_input_b: { data: { ref: 'branch_child_input_b', type: 'text' } }
            }
        });
    }

    it('migrates branch entries when the form only has downloaded parent entries', async () => {
        loadStructure({ branch_input_ref: ['branch_child_input'] });
        //no parent entries: the form only holds downloads
        databaseSelectService.selectEntriesForUpdate.mockResolvedValue({ rows: { length: 0 } });
        //a locally created branch entry hangs off a downloaded parent
        databaseSelectService.selectBranchEntriesForUpdate.mockResolvedValue({
            rows: {
                length: 1,
                item: () => ({ id: 7, answers: '{}' })
            }
        });

        await expect(versioningService.selectAndUpdateEntries('form_ref_a')).resolves.toBeUndefined();

        expect(databaseSelectService.selectBranchEntriesForUpdate).toHaveBeenCalledWith(
            'test-ref', 'form_ref_a', 'branch_input_ref', 0, 2
        );
        expect(databaseUpdateService.updateEntriesAnswers).toHaveBeenCalledWith(
            'branch_entries',
            [{ id: 7, answers: JSON.stringify({ branch_child_input: { answer: '' } }) }]
        );
    });

    it('keeps migrating later branch inputs when an earlier one has no local entries', async () => {
        loadStructure({
            branch_empty: ['branch_child_input_a'],
            branch_populated: ['branch_child_input_b']
        });
        databaseSelectService.selectEntriesForUpdate.mockResolvedValue({
            rows: {
                length: 1,
                item: () => ({ id: 9, answers: '{}' })
            }
        });
        databaseSelectService.selectBranchEntriesForUpdate.mockImplementation((projectRef, formRef, ownerInputRef) => {
            if (ownerInputRef === 'branch_populated') {
                return Promise.resolve({
                    rows: {
                        length: 1,
                        item: () => ({ id: 2, answers: '{}' })
                    }
                });
            }
            return Promise.resolve({ rows: { length: 0 } });
        });

        await expect(versioningService.selectAndUpdateEntries('form_ref_a')).resolves.toBeUndefined();

        //the empty branch input must not stop the walk
        expect(databaseSelectService.selectBranchEntriesForUpdate).toHaveBeenCalledWith(
            'test-ref', 'form_ref_a', 'branch_empty', 0, 2
        );
        expect(databaseSelectService.selectBranchEntriesForUpdate).toHaveBeenCalledWith(
            'test-ref', 'form_ref_a', 'branch_populated', 0, 2
        );
        expect(databaseUpdateService.updateEntriesAnswers).toHaveBeenCalledTimes(1);
        expect(databaseUpdateService.updateEntriesAnswers).toHaveBeenCalledWith(
            'branch_entries',
            [{ id: 2, answers: JSON.stringify({ branch_child_input_b: { answer: '' } }) }]
        );
    });

    it('migrates downloaded entries instead of skipping them', async () => {
        loadStructure({});
        //previousProjectStructure has no inputs, so any answer gains the new one
        versioningService.previousProjectStructure = { inputs: {} };
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_a']
            },
            forms: {
                form_ref_a: {
                    details: { name: 'Form A' },
                    inputs: ['new_input'],
                    group: [],
                    branch: {}
                }
            },
            inputs: {
                new_input: { data: { ref: 'new_input', type: 'text' } }
            }
        });
        //single short chunk: is_remote rows included, migration walks to the end
        databaseSelectService.selectEntriesForUpdate.mockResolvedValue({
            rows: {
                length: 1,
                item: () => ({ id: 5, answers: '{}' })
            }
        });

        await expect(versioningService.selectAndUpdateEntries('form_ref_a')).resolves.toBeUndefined();

        //chunked cursor read from the start, then branches (none here)
        expect(databaseSelectService.selectEntriesForUpdate).toHaveBeenCalledTimes(1);
        expect(databaseSelectService.selectEntriesForUpdate).toHaveBeenCalledWith('test-ref', 'form_ref_a', 0, 2);
        expect(databaseUpdateService.updateEntriesAnswers).toHaveBeenCalledWith(
            'entries',
            [{ id: 5, answers: JSON.stringify({ new_input: { answer: '' } }) }]
        );
    });

    it('skips branches whose inputs the update did not introduce', async () => {
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_a']
            },
            forms: {
                form_ref_a: {
                    details: { name: 'Form A' },
                    inputs: ['new_input'],
                    group: [],
                    branch: { old_branch: ['old_branch_input'] }
                }
            },
            inputs: {
                new_input: { data: { ref: 'new_input', type: 'text' } },
                old_branch_input: { data: { ref: 'old_branch_input', type: 'text' } }
            }
        });
        //the previous structure already knows the branch input: only new_input is new
        versioningService.previousProjectStructure = {
            inputs: { old_branch_input: { data: { ref: 'old_branch_input' } } }
        };
        databaseSelectService.selectEntriesForUpdate.mockResolvedValue({
            rows: {
                length: 1,
                item: () => ({ id: 3, answers: '{}' })
            }
        });

        await expect(versioningService.selectAndUpdateEntries('form_ref_a')).resolves.toBeUndefined();

        //parent entries are migrated, the untouched branch is not scanned
        expect(databaseSelectService.selectEntriesForUpdate).toHaveBeenCalledTimes(1);
        expect(databaseSelectService.selectBranchEntriesForUpdate).not.toHaveBeenCalled();
        expect(databaseUpdateService.updateEntriesAnswers).toHaveBeenCalledWith(
            'entries',
            [{ id: 3, answers: JSON.stringify({ new_input: { answer: '' } }) }]
        );
    });

    it('keeps scanning the chunk when an entry already holds every new ref', async () => {
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_a']
            },
            forms: {
                form_ref_a: {
                    details: { name: 'Form A' },
                    inputs: ['new_input'],
                    group: [],
                    branch: {}
                }
            },
            inputs: {
                new_input: { data: { ref: 'new_input', type: 'text' } }
            }
        });
        //first entry was migrated by a previous (failed) attempt, second was not;
        //then the chunk walk exhausts
        databaseSelectService.selectEntriesForUpdate
            .mockResolvedValueOnce({
                rows: {
                    length: 2,
                    item: (i) => [
                        { id: 1, answers: JSON.stringify({ new_input: { answer: 'kept' } }) },
                        { id: 2, answers: '{}' }
                    ][i]
                }
            })
            .mockResolvedValueOnce({ rows: { length: 0 } });

        await expect(versioningService.selectAndUpdateEntries('form_ref_a')).resolves.toBeUndefined();

        //entry 1 is left untouched, entry 2 is still migrated: an unchanged
        //entry must not abandon the rest of the chunk
        expect(databaseUpdateService.updateEntriesAnswers).toHaveBeenCalledTimes(1);
        expect(databaseUpdateService.updateEntriesAnswers).toHaveBeenCalledWith(
            'entries',
            [{ id: 2, answers: JSON.stringify({ new_input: { answer: '' } }) }]
        );
    });

    it('pages entry chunks with the last id as cursor', async () => {
        loadStructure({});
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_a']
            },
            forms: {
                form_ref_a: {
                    details: { name: 'Form A' },
                    inputs: ['new_input'],
                    group: [],
                    branch: {}
                }
            },
            inputs: {
                new_input: { data: { ref: 'new_input', type: 'text' } }
            }
        });
        //first chunk is full (length === chunk size 2), second is short: done
        const fullChunk = {
            rows: {
                length: 2,
                item: (i) => [{ id: 1, answers: '{}' }, { id: 2, answers: '{}' }][i]
            }
        };
        const shortChunk = {
            rows: {
                length: 1,
                item: () => ({ id: 3, answers: '{}' })
            }
        };
        databaseSelectService.selectEntriesForUpdate
            .mockResolvedValueOnce(fullChunk)
            .mockResolvedValueOnce(shortChunk);

        await expect(versioningService.selectAndUpdateEntries('form_ref_a')).resolves.toBeUndefined();

        expect(databaseSelectService.selectEntriesForUpdate).toHaveBeenCalledTimes(2);
        expect(databaseSelectService.selectEntriesForUpdate).toHaveBeenNthCalledWith(1, 'test-ref', 'form_ref_a', 0, 2);
        expect(databaseSelectService.selectEntriesForUpdate).toHaveBeenNthCalledWith(2, 'test-ref', 'form_ref_a', 2, 2);
        //all three rows migrated: one batched write per chunk
        expect(databaseUpdateService.updateEntriesAnswers).toHaveBeenCalledTimes(2);
        expect(databaseUpdateService.updateEntriesAnswers).toHaveBeenNthCalledWith(
            1,
            'entries',
            [
                { id: 1, answers: JSON.stringify({ new_input: { answer: '' } }) },
                { id: 2, answers: JSON.stringify({ new_input: { answer: '' } }) }
            ]
        );
        expect(databaseUpdateService.updateEntriesAnswers).toHaveBeenNthCalledWith(
            2,
            'entries',
            [{ id: 3, answers: JSON.stringify({ new_input: { answer: '' } }) }]
        );
    });

    it('rejects with the select error so the caller can stop the update', async () => {
        loadStructure({});
        const selectError = new Error('select db error');
        databaseSelectService.selectEntriesForUpdate.mockRejectedValueOnce(selectError);

        await expect(versioningService.selectAndUpdateEntries('form_ref_a')).rejects.toBe(selectError);
    });

    it('skips a row with invalid answers JSON and migrates the rest of the chunk', async () => {
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_a']
            },
            forms: {
                form_ref_a: {
                    details: { name: 'Form A' },
                    inputs: ['new_input'],
                    group: [],
                    branch: {}
                }
            },
            inputs: {
                new_input: { data: { ref: 'new_input', type: 'text' } }
            }
        });
        databaseSelectService.selectEntriesForUpdate
            .mockResolvedValueOnce({
                rows: {
                    length: 2,
                    item: (i) => [
                        { id: 1, answers: 'not json' },
                        { id: 2, answers: '{}' }
                    ][i]
                }
            })
            .mockResolvedValueOnce({ rows: { length: 0 } });

        await expect(versioningService.selectAndUpdateEntries('form_ref_a')).resolves.toBeUndefined();

        //the malformed row does not abort the chunk: the valid one is written
        expect(databaseUpdateService.updateEntriesAnswers).toHaveBeenCalledTimes(1);
        expect(databaseUpdateService.updateEntriesAnswers).toHaveBeenCalledWith(
            'entries',
            [{ id: 2, answers: JSON.stringify({ new_input: { answer: '' } }) }]
        );
    });

    it('skips a row whose answers parse to an array', async () => {
        //array answers pass an object check, but refs added to them are
        //non-index properties that JSON.stringify drops: the row must be
        //skipped instead of being written back unchanged as "migrated"
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_a']
            },
            forms: {
                form_ref_a: {
                    details: { name: 'Form A' },
                    inputs: ['new_input'],
                    group: [],
                    branch: {}
                }
            },
            inputs: {
                new_input: { data: { ref: 'new_input', type: 'text' } }
            }
        });
        databaseSelectService.selectEntriesForUpdate.mockResolvedValueOnce({
            rows: {
                length: 1,
                item: () => ({ id: 5, answers: '[]' })
            }
        });

        await expect(versioningService.selectAndUpdateEntries('form_ref_a')).resolves.toBeUndefined();

        expect(databaseUpdateService.updateEntriesAnswers).not.toHaveBeenCalled();
    });

    it('skips a row whose answers parse to null', async () => {
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_a']
            },
            forms: {
                form_ref_a: {
                    details: { name: 'Form A' },
                    inputs: ['new_input'],
                    group: [],
                    branch: {}
                }
            },
            inputs: {
                new_input: { data: { ref: 'new_input', type: 'text' } }
            }
        });
        databaseSelectService.selectEntriesForUpdate.mockResolvedValueOnce({
            rows: {
                length: 1,
                item: () => ({ id: 4, answers: 'null' })
            }
        });

        await expect(versioningService.selectAndUpdateEntries('form_ref_a')).resolves.toBeUndefined();

        expect(databaseUpdateService.updateEntriesAnswers).not.toHaveBeenCalled();
    });
});

describe('versioningService.checkProjectVersion()', () => {

    beforeEach(() => {
        setActivePinia(createPinia());
        const rootStore = useRootStore();
        rootStore.language = 'en';
        projectModel.destroy();
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: []
            },
            forms: {},
            inputs: {}
        });
        vi.clearAllMocks();
        utilsService.hasInternetConnection.mockResolvedValue(true);
    });

    it('resolves true when the remote and local versions match', async () => {
        webService.getProjectVersion.mockResolvedValue({
            data: {
                data: {
                    attributes: { structure_last_updated: projectModel.getLastUpdated() }
                }
            }
        });

        await expect(versioningService.checkProjectVersion()).resolves.toBe(true);
    });

    it('resolves false when the remote version differs from the local one', async () => {
        webService.getProjectVersion.mockResolvedValue({
            data: {
                data: {
                    attributes: { structure_last_updated: '2024-01-01' }
                }
            }
        });

        await expect(versioningService.checkProjectVersion()).resolves.toBe(false);
    });

    it('rejects when the project was trashed on the server (ec5_11)', async () => {
        const trashedError = {
            data: {
                errors: [{ code: 'ec5_11' }]
            },
            status: 400
        };
        webService.getProjectVersion.mockRejectedValue(trashedError);

        await expect(versioningService.checkProjectVersion()).rejects.toBe(trashedError);
    });

    it('resolves true on any other error to avoid blocking the user', async () => {
        webService.getProjectVersion.mockRejectedValue(new Error('Network Fail'));

        await expect(versioningService.checkProjectVersion()).resolves.toBe(true);
    });

    it('resolves true when there is no internet connection', async () => {
        utilsService.hasInternetConnection.mockResolvedValue(false);

        await expect(versioningService.checkProjectVersion()).resolves.toBe(true);
        expect(webService.getProjectVersion).not.toHaveBeenCalled();
    });
});

describe('versioningService.removeStaleEntries()', () => {

    beforeEach(() => {
        setActivePinia(createPinia());
        const rootStore = useRootStore();
        rootStore.language = 'en';
        projectModel.destroy();
        projectModel.loadExtraStructure({
            project: {
                details: { slug: 'test-project', ref: 'test-ref' },
                forms: ['form_ref_a']
            },
            forms: {
                form_ref_a: {
                    details: { name: 'Form A' },
                    inputs: [],
                    branch: {}
                }
            },
            inputs: {}
        });
        vi.clearAllMocks();
        databaseSelectService.selectEntryUuids.mockResolvedValue({ rows: { length: 0 } });
        databaseSelectService.selectBranchEntryUuids.mockResolvedValue({ rows: { length: 0 } });
    });

    it('does nothing when there are no stale forms or branches', async () => {
        databaseSelectService.selectDistinctFormRefs.mockResolvedValue([]);
        databaseSelectService.selectDistinctBranchRefsIncludingTemp.mockResolvedValue([]);

        await expect(versioningService.removeStaleEntries()).resolves.toBeUndefined();

        expect(databaseDeleteService.deleteFormEntries).not.toHaveBeenCalled();
        expect(databaseDeleteService.deleteBranchEntry).not.toHaveBeenCalled();
        expect(deleteFileService.removeFiles).not.toHaveBeenCalled();
    });

    it('removes entries and media of stale forms', async () => {
        databaseSelectService.selectDistinctFormRefs.mockResolvedValue(['form_ref_removed']);
        databaseSelectService.selectDistinctBranchRefsIncludingTemp.mockResolvedValue([]);
        databaseSelectService.selectEntryUuids.mockResolvedValue({
            rows: {
                length: 1,
                item: () => ({ entry_uuid: 'entry-1' })
            }
        });
        databaseSelectService.selectBranchEntryUuids.mockResolvedValue({ rows: { length: 0 } });
        databaseSelectService.selectProjectMedia.mockResolvedValue({
            audios: [],
            photos: [{ name: 'photo.jpg' }],
            videos: []
        });
        databaseDeleteService.deleteFormEntries.mockResolvedValue();

        await expect(versioningService.removeStaleEntries()).resolves.toBeUndefined();

        expect(databaseDeleteService.deleteFormEntries).toHaveBeenCalledWith('test-ref', ['form_ref_removed']);
        expect(deleteFileService.removeFiles).toHaveBeenCalledWith([{ name: 'photo.jpg' }]);
    });

    it('removes entries of stale branches', async () => {
        databaseSelectService.selectDistinctFormRefs.mockResolvedValue([]);
        databaseSelectService.selectDistinctBranchRefsIncludingTemp.mockResolvedValue([
            { formRef: 'form_ref_a', branchRef: 'branch_removed' }
        ]);
        databaseSelectService.selectBranchEntryUuids.mockResolvedValue({
            rows: {
                length: 1,
                item: () => ({ entry_uuid: 'branch-entry-1' })
            }
        });
        databaseSelectService.selectProjectMedia.mockResolvedValue({
            audios: [],
            photos: [],
            videos: [{ name: 'video.mp4' }]
        });

        await expect(versioningService.removeStaleEntries()).resolves.toBeUndefined();

        expect(databaseDeleteService.deleteEntryMedia).toHaveBeenCalledWith('branch-entry-1');
        expect(databaseDeleteService.deleteBranchEntry).toHaveBeenCalledWith('branch-entry-1');
        expect(deleteFileService.removeFiles).toHaveBeenCalledWith([{ name: 'video.mp4' }]);
    });

    it('throws with isStaleCleanupError when form cleanup fails', async () => {
        databaseSelectService.selectDistinctFormRefs.mockResolvedValue(['form_ref_removed']);
        databaseSelectService.selectDistinctBranchRefsIncludingTemp.mockResolvedValue([]);
        databaseSelectService.selectEntryUuids.mockResolvedValue({ rows: { length: 0 } });
        databaseSelectService.selectBranchEntryUuids.mockResolvedValue({ rows: { length: 0 } });
        databaseDeleteService.deleteFormEntries.mockRejectedValue(new Error('db error'));

        await expect(versioningService.removeStaleEntries()).rejects.toMatchObject({
            message: 'db error',
            isStaleCleanupError: true
        });
    });

    it('throws with isStaleCleanupError when branch cleanup fails', async () => {
        databaseSelectService.selectDistinctFormRefs.mockResolvedValue([]);
        databaseSelectService.selectDistinctBranchRefsIncludingTemp.mockResolvedValue([
            { formRef: 'form_ref_a', branchRef: 'branch_removed' }
        ]);
        databaseSelectService.selectBranchEntryUuids.mockResolvedValue({
            rows: {
                length: 1,
                item: () => ({ entry_uuid: 'branch-entry-1' })
            }
        });
        databaseSelectService.selectProjectMedia.mockResolvedValue({
            audios: [],
            photos: [],
            videos: []
        });
        databaseDeleteService.deleteBranchEntry.mockRejectedValue(new Error('db error'));

        await expect(versioningService.removeStaleEntries()).rejects.toMatchObject({
            message: 'db error',
            isStaleCleanupError: true
        });
    });
});
