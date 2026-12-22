import { PARAMETERS } from '@/config';
import { STRINGS } from '@/config/strings';
import { projectModel } from '@/models/project-model.js';
import { databaseSelectService } from '@/services/database/database-select-service';

export const entriesListService = {

    async getFilterCounts(projectRef, formRef, parentEntryUuid, activeFilters) {
        // Clone: date seeding below must not leak into the caller's object.
        const workingFilters = { ...activeFilters };

        // COUNT(*) always returns exactly one row: trust the query contract.
        const resultWithoutFilters = await databaseSelectService.countEntries(
            projectRef,
            formRef,
            parentEntryUuid,
            { ...PARAMETERS.FILTERS_DEFAULT },
            PARAMETERS.STATUS.ALL
        );
        const countNoFilters = resultWithoutFilters.rows.item(0).total;

        const result = await databaseSelectService.countEntries(
            projectRef,
            formRef,
            parentEntryUuid,
            workingFilters,
            workingFilters.status
        );

        const total = result.rows.item(0).total;
        if (total > 0) {
            const oldestDateISO = result.rows.item(0).oldest.split('T')[0];
            const newestDateISO = result.rows.item(0).newest.split('T')[0];
            // Seed the date bounds once so the toolbar can reset them later.
            if (workingFilters.oldest === null && workingFilters.newest === null) {
                workingFilters.oldest = oldestDateISO;
                workingFilters.newest = newestDateISO;
                workingFilters.from = oldestDateISO;
                workingFilters.to = newestDateISO;
            }
        }

        return {
            countNoFilters,
            countWithFilters: total,
            filters: workingFilters
        };
    },

    setActiveForm(params) {
        const { projectRef, formRef, hierarchyNavigation, language, bookmarks } = params;
        const navigation = hierarchyNavigation;
        const labels = STRINGS[language].labels;

        let currentFormRef = formRef;
        let form = projectModel.getExtraForm(currentFormRef);
        let resetHierarchy = false;
        if (currentFormRef === ''  || !form.details) {
            // The project is guaranteed to hold at least one form (checked
            // at cold init), so the first form always exists here.
            currentFormRef = projectModel.getFirstFormRef();
            form = projectModel.getExtraForm(currentFormRef);
            resetHierarchy = true;
        }

        // The guarantee above only holds for an initialised model: a model
        // destroyed mid-flight (back press during the post-update reload)
        // makes getFirstFormRef() return '' and getExtraForm() resolve to
        // {}, so fail with a typed error instead of a TypeError on
        // form.details.name — the caller's catch handles it and redirects
        // to the projects page
        if (!form.details) {
            const loadedProjectRef = projectModel.hasInitialised() ? projectModel.getProjectRef() : '';
            const error = new Error(`Cannot resolve active form: unknown formRef '${formRef}' (fallback '${currentFormRef}') for project '${loadedProjectRef}'`);
            error.formRef = formRef;
            error.projectRef = loadedProjectRef;
            throw error;
        }

        const lastItem = navigation[navigation.length - 1];
        let parentEntryUuid = lastItem ? lastItem.parentEntryUuid : '';
        let parentEntryName = '';
        if (lastItem) {
            parentEntryName = '"' + lastItem.parentEntryName + '"';
        }
        if (resetHierarchy) {
            parentEntryUuid = '';
            parentEntryName = '';
        }
        const nextFormRef = projectModel.getNextFormRef(currentFormRef) || '';
        const parentFormRef = projectModel.getParentFormRef(currentFormRef) || '';
        let parentFormName = '';
        let backLabel = labels.projects;
        if (parentFormRef) {
            parentFormName = projectModel.getFormName(parentFormRef);
            backLabel = parentFormName;
        }

        let bookmarkId = null;
        const list = bookmarks;
        for (let i = 0; i < list.length; i++) {
            const bookmark = list[i];
            if (bookmark.projectRef === projectRef && bookmark.formRef === currentFormRef) {
                const hierarchy = bookmark.hierarchyNavigation || [];
                if (hierarchy.length === 0 || hierarchy[hierarchy.length - 1].parentEntryUuid === parentEntryUuid) {
                    bookmarkId = bookmark.id;
                }
            }
        }

        return {
            formRef: currentFormRef,
            parentEntryUuid,
            parentEntryName,
            currentFormName: form.details.name,
            nextFormRef,
            parentFormRef,
            parentFormName,
            backLabel,
            bookmarkId,
            resetHierarchy
        };
    }
};
