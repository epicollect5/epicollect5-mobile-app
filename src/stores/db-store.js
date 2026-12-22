import { defineStore } from 'pinia';
import { PARAMETERS } from '@/config';

export const useDBStore = defineStore('DBStore', {
    state: () => {
        return {
            db: {},
            dbVersion: 0,
            //diagnostics only (iOS): the iosDatabaseLocation the open was
            //requested with ('default' or the 'Documents' fallback), read by
            //db-diagnostics-service for reports fired after the open
            dbLocationRequested: '',
            dbEntriesOrder: {
                field: PARAMETERS.DEFAULT_ORDERING_COLUMN,
                sortType: PARAMETERS.DEFAULT_ORDERING
            }
        };
    },
    getters: {

    },
    actions: {}
});