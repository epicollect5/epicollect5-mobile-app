import { describe, it, expect, vi } from 'vitest';
import { errorsService } from '@/services/errors-service';

vi.mock('@/config', () => ({
    DB_ERRORS: {
        0: 'ec5_109',
        1: 'ec5_104',
        2: 'ec5_105',
        3: 'ec5_106',
        4: 'ec5_107',
        5: 'ec5_108',
        6: 'ec5_109',
        7: 'ec5_110'
    }
}));

describe('errorsService.getWebErrorCode()', () => {

    it('maps the database quota error (full storage) to the quota status code', () => {
        //the native plugins map SQLITE_FULL to WebSQL code 4, same as the browser
        expect(errorsService.getWebErrorCode({
            code: 4,
            message: 'there was not enough remaining storage space'
        })).toBe('ec5_107');
    });

    it('maps other database error codes to their database status code', () => {
        expect(errorsService.getWebErrorCode({ code: 1, message: 'unknown' })).toBe('ec5_104');
        expect(errorsService.getWebErrorCode({ code: 6, message: 'constraint' })).toBe('ec5_109');
    });

    it('keeps the generic server error for codes the database map does not know', () => {
        expect(errorsService.getWebErrorCode({ code: 42, message: 'boom' })).toBe('ec5_116');
        expect(errorsService.getWebErrorCode({ message: 'no code' })).toBe('ec5_116');
        expect(errorsService.getWebErrorCode(null)).toBe('ec5_116');
        expect(errorsService.getWebErrorCode(undefined)).toBe('ec5_116');
    });

    it('still prefers an ec5 error payload', () => {
        expect(errorsService.getWebErrorCode({ data: { errors: [{ code: 'ec5_77' }] } })).toBe('ec5_77');
    });

    it('still maps http statuses when no ec5 error is present', () => {
        expect(errorsService.getWebErrorCode({ status: 404 })).toBe('ec5_142');
        expect(errorsService.getWebErrorCode({ status: 500 })).toBe('ec5_116');
    });
});
