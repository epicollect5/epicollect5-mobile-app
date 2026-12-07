import { vi, describe, it, expect, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';

const dbDiagnosticsMock = vi.hoisted(() => ({
    markAppMounted: vi.fn(),
    attachStatement: vi.fn(),
    reportOpenFailure: vi.fn(),
    reportMigrationFailure: vi.fn(),
    reportIntegrityFailure: vi.fn(),
    reportBootMigrateFailure: vi.fn(),
    reportSqlFailure: vi.fn()
}));

vi.mock('@/services/utilities/db-diagnostics-service', () => ({
    dbDiagnosticsService: dbDiagnosticsMock
}));

vi.mock('@/stores/root-store', () => ({
    useRootStore: vi.fn(() => ({
        device: { platform: 'ios' }
    }))
}));

import { databaseSelectService } from '@/services/database/database-select-service';
import { databaseInsertService } from '@/services/database/database-insert-service';
import { useDBStore } from '@/stores/db-store';

//a db handle whose statements fail with the plugin's error shape
function failingDb(error) {
    return {
        transaction: vi.fn((cb, onError) => {
            cb({
                executeSql: vi.fn((query, params, onSuccess, onErrorStatement) => {
                    onErrorStatement(undefined, error);
                })
            });
        })
    };
}

function failingTransactionDb(error) {
    return {
        transaction: vi.fn((cb, onError) => {
            onError(error);
        })
    };
}

describe('db statement diagnostics in getRows/insertRows', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        setActivePinia(createPinia());
    });

    it('getRows attaches the failing statement and reports the sql failure', async () => {
        const error = { code: 0, message: 'unable to open database file' };
        useDBStore().db = failingDb(error);
        const query = 'SELECT entry_uuid FROM entries WHERE project_ref = ?';

        await expect(databaseSelectService.getRows(query, ['ref'])).rejects.toBe(error);

        expect(dbDiagnosticsMock.attachStatement).toHaveBeenCalledWith(error, query);
        expect(dbDiagnosticsMock.reportSqlFailure).toHaveBeenCalledWith(error, query);
    });

    it('insertRows attaches the failing statement and reports the sql failure', async () => {
        const error = { code: 0, message: 'database not open' };
        useDBStore().db = failingDb(error);
        const query = 'INSERT OR REPLACE INTO temp_branch_entries (entry_uuid) VALUES (?)';

        await expect(databaseInsertService.insertRows(query, ['uuid'])).rejects.toBe(error);

        expect(dbDiagnosticsMock.attachStatement).toHaveBeenCalledWith(error, query);
        expect(dbDiagnosticsMock.reportSqlFailure).toHaveBeenCalledWith(error, query);
    });

    it('getRows attaches and reports an error raised by the transaction', async () => {
        const error = { code: 0, message: 'unable to open database file' };
        useDBStore().db = failingTransactionDb(error);
        const query = 'SELECT entry_uuid FROM entries WHERE project_ref = ?';

        await expect(databaseSelectService.getRows(query, ['ref'])).rejects.toBe(error);

        expect(dbDiagnosticsMock.attachStatement).toHaveBeenCalledWith(error, query);
        expect(dbDiagnosticsMock.reportSqlFailure).toHaveBeenCalledWith(error, query);
    });

    it('insertRows attaches and reports an error raised by the transaction', async () => {
        const error = { code: 0, message: 'database not open' };
        useDBStore().db = failingTransactionDb(error);
        const query = 'INSERT OR REPLACE INTO temp_branch_entries (entry_uuid) VALUES (?)';

        await expect(databaseInsertService.insertRows(query, ['uuid'])).rejects.toBe(error);

        expect(dbDiagnosticsMock.attachStatement).toHaveBeenCalledWith(error, query);
        expect(dbDiagnosticsMock.reportSqlFailure).toHaveBeenCalledWith(error, query);
    });
});
