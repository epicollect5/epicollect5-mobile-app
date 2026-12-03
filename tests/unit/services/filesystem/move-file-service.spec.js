import { vi, describe, it, expect, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useRootStore } from '@/stores/root-store';
import { moveFileService } from '@/services/filesystem/move-file-service';
import { PARAMETERS } from '@/config';

describe('moveFileService.moveToAppTemporaryDir', () => {
    const sourceUrl = 'file:///data/user/0/uk.ac.imperial.epicollect.five/cache/1001.jpeg';
    const dataDirectory = 'file:///data/user/0/uk.ac.imperial.epicollect.five/files/';
    const filename = 'uuid_12345.jpg';

    beforeEach(() => {
        setActivePinia(createPinia());
        const rootStore = useRootStore();
        rootStore.device = { platform: PARAMETERS.ANDROID };
        global.cordova = {
            file: {
                dataDirectory
            }
        };
        delete global.window.resolveLocalFileSystemURL;
    });

    it('resolves when source, tempDir, and moveTo succeed on Android', async () => {
        const tempFs = { name: 'temp' };
        const fileEntry = {
            moveTo: vi.fn((fs, name, success) => success({ name }))
        };

        global.window.resolveLocalFileSystemURL = vi.fn((url, success) => {
            if (url === sourceUrl) {
                success(fileEntry);
            } else if (url === dataDirectory + PARAMETERS.TEMP_DIR) {
                success(tempFs);
            }
        });

        await expect(moveFileService.moveToAppTemporaryDir(sourceUrl, filename)).resolves.toBeUndefined();
        expect(global.window.resolveLocalFileSystemURL).toHaveBeenNthCalledWith(
            1,
            sourceUrl,
            expect.any(Function),
            expect.any(Function)
        );
        expect(global.window.resolveLocalFileSystemURL).toHaveBeenNthCalledWith(
            2,
            dataDirectory + PARAMETERS.TEMP_DIR,
            expect.any(Function),
            expect.any(Function)
        );
        expect(fileEntry.moveTo).toHaveBeenCalledWith(
            tempFs,
            filename,
            expect.any(Function),
            expect.any(Function)
        );
    });

    it('prepends file:// protocol on iOS when missing', async () => {
        const rootStore = useRootStore();
        rootStore.device = { platform: PARAMETERS.IOS };
        const iosPath = '/var/mobile/Containers/Data/Application/tmp/photo.jpg';
        const fileEntry = {
            moveTo: vi.fn((fs, name, success) => success({ name }))
        };

        global.window.resolveLocalFileSystemURL = vi.fn((url, success) => {
            if (url === 'file://' + iosPath) {
                success(fileEntry);
            } else {
                success({ name: 'temp' });
            }
        });

        await moveFileService.moveToAppTemporaryDir(iosPath, filename);
        expect(global.window.resolveLocalFileSystemURL).toHaveBeenNthCalledWith(
            1,
            'file://' + iosPath,
            expect.any(Function),
            expect.any(Function)
        );
    });

    it('rejects with resolveSource step and preserves code when source resolution fails', async () => {
        global.window.resolveLocalFileSystemURL = vi.fn((_url, _success, error) => {
            error({ code: 1 });
        });

        let caught;
        try {
            await moveFileService.moveToAppTemporaryDir(sourceUrl, filename);
        } catch (err) {
            caught = err;
        }

        expect(caught).toBeInstanceOf(Error);
        expect(caught.message).toBe('moveToAppTemporaryDir resolveSource failed (code 1)');
        expect(caught.code).toBe(1);
        expect(caught.moveContext).toEqual({
            step: 'resolveSource',
            sourcePathURL: sourceUrl,
            tempDir: dataDirectory + PARAMETERS.TEMP_DIR,
            filename
        });
    });

    it('rejects with resolveTempDir step and preserves code when temp directory resolution fails', async () => {
        const fileEntry = { moveTo: vi.fn() };

        global.window.resolveLocalFileSystemURL = vi.fn((url, success, error) => {
            if (url === sourceUrl) {
                success(fileEntry);
            } else {
                error({ code: 1 });
            }
        });

        let caught;
        try {
            await moveFileService.moveToAppTemporaryDir(sourceUrl, filename);
        } catch (err) {
            caught = err;
        }

        expect(caught).toBeInstanceOf(Error);
        expect(caught.message).toBe('moveToAppTemporaryDir resolveTempDir failed (code 1)');
        expect(caught.code).toBe(1);
        expect(caught.moveContext).toEqual({
            step: 'resolveTempDir',
            sourcePathURL: sourceUrl,
            tempDir: dataDirectory + PARAMETERS.TEMP_DIR,
            filename
        });
        expect(fileEntry.moveTo).not.toHaveBeenCalled();
    });

    it('rejects with moveTo step and preserves code when moveTo fails', async () => {
        const fileEntry = {
            moveTo: vi.fn((_fs, _name, _success, error) => error({ code: 1 }))
        };

        global.window.resolveLocalFileSystemURL = vi.fn((url, success) => {
            if (url === sourceUrl) {
                success(fileEntry);
            } else {
                success({ name: 'temp' });
            }
        });

        let caught;
        try {
            await moveFileService.moveToAppTemporaryDir(sourceUrl, filename);
        } catch (err) {
            caught = err;
        }

        expect(caught).toBeInstanceOf(Error);
        expect(caught.message).toBe('moveToAppTemporaryDir moveTo failed (code 1)');
        expect(caught.code).toBe(1);
        expect(caught.moveContext).toEqual({
            step: 'moveTo',
            sourcePathURL: sourceUrl,
            tempDir: dataDirectory + PARAMETERS.TEMP_DIR,
            filename
        });
    });
});
