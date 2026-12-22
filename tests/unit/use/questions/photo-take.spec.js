import { describe, beforeEach, it, expect, vi } from 'vitest';
import { photoTake } from '@/use/questions/photo-take';
import { PARAMETERS } from '@/config';
import { useRootStore } from '@/stores/root-store';
import { Camera } from '@epicollect5/capacitor-native-camera';
import { moveFileService } from '@/services/filesystem/move-file-service';

const nMock = vi.hoisted(() => ({
    showProgressDialog: vi.fn().mockResolvedValue(),
    hideProgressDialog: vi.fn().mockResolvedValue(),
    startForegroundService: vi.fn().mockResolvedValue('open_settings'),
    stopForegroundService: vi.fn().mockResolvedValue(),
    showAlert: vi.fn()
}));

const modalMock = vi.hoisted(() => ({
    create: vi.fn(),
    present: vi.fn(),
    onDidDismiss: vi.fn()
}));

const resizeMock = vi.hoisted(() => ({
    resizeToTempDir: vi.fn().mockResolvedValue('photo_gen.jpg')
}));

const cameraPreviewMock = vi.hoisted(() => ({
    deleteFile: vi.fn().mockResolvedValue({ success: true })
}));

const fsMock = vi.hoisted(() => ({
    readFile: vi.fn(),
    writeFile: vi.fn()
}));

const utilsMock = vi.hoisted(() => ({
    generateMediaFilename: vi.fn().mockReturnValue('photo_gen.jpg'),
    generateTimestamp: vi.fn().mockReturnValue('123'),
    //same pick-rules as the real resolvePhotoFilename, delegating generation
    //to the mocked generateMediaFilename so the assertions on it keep their
    //meaning (the real helper is covered in utils-service.spec.js)
    resolvePhotoFilename: vi.fn((mediaFile, entryUuid) => {
        if (mediaFile.cached !== '') {
            return mediaFile.cached;
        }
        if (mediaFile.stored !== '') {
            return mediaFile.stored;
        }
        return utilsMock.generateMediaFilename(entryUuid, 'photo');
    })
}));

const moveMock = vi.hoisted(() => ({
    moveToAppTemporaryDir: vi.fn().mockResolvedValue()
}));

const rollbarMock = vi.hoisted(() => ({ critical: vi.fn(), criticalWithContext: vi.fn() }));

vi.mock('@/stores/root-store', () => ({ useRootStore: vi.fn() }));
vi.mock('@/config', () => ({
    PARAMETERS: {
        ANDROID: 'android',
        IOS: 'ios',
        WEB: 'web',
        QUESTION_TYPES: { PHOTO: 'photo' },
        IN_APP_CAMERA_DOCS_URL: 'https://docs.example/in-app-camera'
    }
}));
vi.mock('@/config/strings', () => ({ STRINGS: { en: { labels: { wait: 'wait', saving: 'saving', unknown_error: 'unknown error', error: 'error' } } } }));
vi.mock('@capacitor/core', () => ({ Capacitor: { convertFileSrc: vi.fn((s) => s) } }));
vi.mock('@capacitor/filesystem', () => ({ Filesystem: fsMock }));
vi.mock('@epicollect5/capacitor-native-camera', () => ({ Camera: { getPhoto: vi.fn() }, CameraResultType: { Uri: 'uri' }, CameraSource: { Photos: 'photos', Camera: 'camera' } }));
vi.mock('@capgo/camera-preview', () => ({ CameraPreview: cameraPreviewMock }));
vi.mock('@ionic/vue', () => ({ modalController: modalMock }));
vi.mock('@/services/notification-service', () => ({ notificationService: nMock }));
vi.mock('@/services/utilities/utils-service', () => ({ utilsService: utilsMock }));
vi.mock('@/services/filesystem/move-file-service', () => ({ moveFileService: moveMock }));
vi.mock('@/services/filesystem/resize-photo-service', () => ({ resizePhotoService: resizeMock }));
vi.mock('@/services/utilities/rollbar-service', () => ({ rollbarService: rollbarMock }));
vi.mock('@/components/modals/ModalCameraPreview.vue', () => ({ default: { name: 'ModalCameraPreview' } }));

function setupRootStore({ platform = PARAMETERS.ANDROID, inAppCamera = false } = {}) {
    useRootStore.mockReturnValue({
        device: { platform },
        language: 'en',
        tempDir: '/tmp/',
        inAppCamera,
        isCameraPreviewModalActive: false
    });
}

function makeArgs(action = 'camera') {
    const entryUuid = 'entry1';
    const ref = 'q1';
    const media = { [entryUuid]: { [ref]: { cached: '', stored: '' } } };
    const state = { answer: { answer: '' }, inputDetails: { ref }, imageSource: '', fileSource: '' };
    return { media, entryUuid, state, filename: '', action };
}

function setupModalPresent({ sourcePath = '/source.jpg', gpsFallback = false } = {}) {
    const dismissPromise = Promise.resolve({ data: sourcePath ? { sourcePath, gpsFallback } : undefined });
    modalMock.create.mockResolvedValue({
        present: modalMock.present.mockResolvedValue(undefined),
        onDidDismiss: modalMock.onDidDismiss.mockReturnValue(dismissPromise)
    });
}

describe('photoTake tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('does not launch the camera or set an answer when the user opens settings', async () => {
        setupRootStore();
        nMock.startForegroundService.mockResolvedValue('open_settings');
        const { media, entryUuid, state, filename, action } = makeArgs();

        await photoTake({ media, entryUuid, state, filename, action });

        expect(Camera.getPhoto).not.toHaveBeenCalled();
        expect(modalMock.create).not.toHaveBeenCalled();
        expect(state.answer.answer).toBe('');
        //leaving to settings/docs dismisses the entry dialog, no camera opens
        expect(nMock.hideProgressDialog).toHaveBeenCalledWith(0);
    });

    it('triggers the notification flow when picking from the gallery', async () => {
        setupRootStore();
        nMock.startForegroundService.mockResolvedValue('open_settings');
        const { media, entryUuid, state, filename } = makeArgs('gallery');
        await photoTake({ media, entryUuid, state, filename, action: 'gallery' });

        expect(nMock.startForegroundService).toHaveBeenCalled();
        expect(Camera.getPhoto).not.toHaveBeenCalled();
        expect(modalMock.create).not.toHaveBeenCalled();
    });

    it('keeps the dialog up across a successful gallery pick', async () => {
        setupRootStore();
        nMock.startForegroundService.mockResolvedValue('granted');
        Camera.getPhoto.mockResolvedValueOnce({ path: '/tmp/picked.jpg' });
        const { media, entryUuid, state, filename } = makeArgs('gallery');

        await photoTake({ media, entryUuid, state, filename, action: 'gallery' });

        //same single-dialog lifecycle as the camera: entry dialog never
        //dismissed at launch, no second show on return, removed after thumbnail
        expect(nMock.showProgressDialog).toHaveBeenCalledTimes(1);
        expect(nMock.showProgressDialog).toHaveBeenCalledWith('wait');
        expect(moveMock.moveToAppTemporaryDir).toHaveBeenCalledWith('/tmp/picked.jpg', 'photo_gen.jpg');
        expect(media[entryUuid]['q1'].cached).toBe('photo_gen.jpg');
        expect(state.answer.answer).toBe('photo_gen.jpg');
        expect(state.imageSource).toContain('/tmp/photo_gen.jpg');
        expect(nMock.hideProgressDialog).toHaveBeenLastCalledWith(0);
    });

    it('leaves media empty when the user cancels a fresh photo capture', async () => {
        setupRootStore();
        nMock.startForegroundService.mockResolvedValue('granted');
        Camera.getPhoto.mockRejectedValue(new Error('User cancelled photos app'));
        const { media, entryUuid, state, filename, action } = makeArgs();

        await photoTake({ media, entryUuid, state, filename, action });

        expect(Camera.getPhoto).toHaveBeenCalled();
        expect(media[entryUuid]['q1'].cached).toBe('');
        expect(state.answer.answer).toBe('');
        //the kept-up entry dialog is removed on return with no alert
        expect(nMock.hideProgressDialog).toHaveBeenCalled();
        expect(nMock.showAlert).not.toHaveBeenCalled();
    });

    it('preserves an existing photo when the user cancels the capture', async () => {
        setupRootStore();
        nMock.startForegroundService.mockResolvedValue('granted');
        Camera.getPhoto.mockRejectedValue(new Error('User cancelled photos app'));
        const { media, entryUuid, state, filename, action } = makeArgs();
        media[entryUuid]['q1'].cached = 'existing.jpg';
        media[entryUuid]['q1'].stored = 'existing.jpg';
        state.answer.answer = 'existing.jpg';

        await photoTake({ media, entryUuid, state, filename, action });

        expect(media[entryUuid]['q1'].cached).toBe('existing.jpg');
        expect(state.answer.answer).toBe('existing.jpg');
        //the kept-up entry dialog is removed on return with no alert
        expect(nMock.hideProgressDialog).toHaveBeenCalled();
        expect(nMock.showAlert).not.toHaveBeenCalled();
    });

    it('surfaces a camera permission denial to the user and reports the original message', async () => {
        setupRootStore();
        nMock.startForegroundService.mockResolvedValue('granted');
        Camera.getPhoto.mockRejectedValueOnce(new Error('User denied access to camera'));
        const { media, entryUuid, state, filename, action } = makeArgs();

        await photoTake({ media, entryUuid, state, filename, action });

        //the report reaches rollbar and is dropped there by the central
        //ignoredMessages list (asserted in rollbar-service.spec), so this
        //caller stays unconditional
        expect(rollbarMock.criticalWithContext).toHaveBeenCalledWith(
            'photoTake capture failed',
            expect.objectContaining({ message: 'User denied access to camera' })
        );
        expect(nMock.showAlert).toHaveBeenCalledWith('User denied access to camera');
        expect(media[entryUuid]['q1'].cached).toBe('');
        expect(state.answer.answer).toBe('');
    });

    it('reports a photos permission denial the same way as a camera one', async () => {
        setupRootStore();
        nMock.startForegroundService.mockResolvedValue('granted');
        Camera.getPhoto.mockRejectedValueOnce(new Error('User denied access to photos'));
        const { media, entryUuid, state, filename } = makeArgs('gallery');

        await photoTake({ media, entryUuid, state, filename, action: 'gallery' });

        expect(rollbarMock.criticalWithContext).toHaveBeenCalledWith(
            'photoTake capture failed',
            expect.objectContaining({ message: 'User denied access to photos' })
        );
        expect(nMock.showAlert).toHaveBeenCalledWith('User denied access to photos');
    });

    it('opens the in-app modal on Android when inAppCamera flag is on and action is camera', async () => {
        setupRootStore({ platform: PARAMETERS.ANDROID, inAppCamera: true });
        setupModalPresent({ sourcePath: '/capture.jpg' });
        const { media, entryUuid, state, filename, action } = makeArgs('camera');

        await photoTake({ media, entryUuid, state, filename, action });

        expect(modalMock.create).toHaveBeenCalledWith(
            expect.objectContaining({
                cssClass: 'modal-camera-preview',
                //required so Ionic closes the camera via the Android back button
                backdropDismiss: true
            })
        );
        expect(Camera.getPhoto).not.toHaveBeenCalled();
        expect(nMock.startForegroundService).not.toHaveBeenCalled();		expect(resizeMock.resizeToTempDir).toHaveBeenCalledWith('/capture.jpg', 'photo_gen.jpg', { stripGps: false });
		expect(media[entryUuid]['q1'].cached).toBe('photo_gen.jpg');
		expect(state.answer.answer).toBe('photo_gen.jpg');
		expect(state.imageSource).toContain('/tmp/photo_gen.jpg');
		//the modal hands the capture over; photo-take removes it once it has been resized
		expect(cameraPreviewMock.deleteFile).toHaveBeenCalledWith({ path: '/capture.jpg' });
	});

	it('covers the in-app resize with a dialog and hides it when the thumbnail lands', async () => {
		setupRootStore({ platform: PARAMETERS.ANDROID, inAppCamera: true });
		setupModalPresent({ sourcePath: '/capture.jpg' });
		const { media, entryUuid, state, filename, action } = makeArgs('camera');

		await photoTake({ media, entryUuid, state, filename, action });

		//resize dialog shown with the existing labels, hiding the slow decode
		const dialogCall = nMock.showProgressDialog.mock.calls.findIndex((args) => args[0] === 'saving' && args[1] === 'wait');
		expect(dialogCall).toBeGreaterThanOrEqual(0);
		//shown before the resize starts, hidden after the thumbnail state is set
		const dialogOrder = nMock.showProgressDialog.mock.invocationCallOrder[dialogCall];
		const resizeOrder = resizeMock.resizeToTempDir.mock.invocationCallOrder[0];
		expect(dialogOrder).toBeLessThan(resizeOrder);
		const hideOrders = nMock.hideProgressDialog.mock.invocationCallOrder;
		expect(hideOrders[hideOrders.length - 1]).toBeGreaterThan(resizeOrder);
		expect(nMock.hideProgressDialog).toHaveBeenLastCalledWith(0);
		expect(state.imageSource).toContain('/tmp/photo_gen.jpg');
	});

	it('hides the resize dialog before alerting when the in-app resize fails', async () => {
		setupRootStore({ platform: PARAMETERS.ANDROID, inAppCamera: true });
		setupModalPresent({ sourcePath: '/capture.jpg' });
		resizeMock.resizeToTempDir.mockRejectedValueOnce(new Error('resize boom'));
		const { media, entryUuid, state, filename, action } = makeArgs('camera');

		await photoTake({ media, entryUuid, state, filename, action });

		expect(nMock.showAlert).toHaveBeenCalledWith('resize boom');
		//hide-then-alert ordering, same as the native branch
		const hideOrders = nMock.hideProgressDialog.mock.invocationCallOrder;
		const alertOrder = nMock.showAlert.mock.invocationCallOrder[0];
		expect(hideOrders[hideOrders.length - 1]).toBeLessThan(alertOrder);
	});

	it('never shows the resize dialog when the in-app modal is dismissed without a capture', async () => {
		setupRootStore({ platform: PARAMETERS.ANDROID, inAppCamera: true });
		setupModalPresent({ sourcePath: null });
		const { media, entryUuid, state, filename, action } = makeArgs('camera');

		await photoTake({ media, entryUuid, state, filename, action });

		expect(resizeMock.resizeToTempDir).not.toHaveBeenCalled();
		const dialogCall = nMock.showProgressDialog.mock.calls.findIndex((args) => args[0] === 'saving');
		expect(dialogCall).toBe(-1);
	});

	it('alerts when the in-app camera fails to start instead of closing silently', async () => {
		setupRootStore({ platform: PARAMETERS.ANDROID, inAppCamera: true });
		modalMock.create.mockResolvedValue({
			present: modalMock.present.mockResolvedValue(undefined),
			onDidDismiss: modalMock.onDidDismiss.mockReturnValue(Promise.resolve({ data: { startError: 'camera denied' } }))
		});
		const rootStore = useRootStore();
		const { media, entryUuid, state, filename, action } = makeArgs('camera');

		await photoTake({ media, entryUuid, state, filename, action });

		//a failed start tells the user; a back-button cancel stays silent
		expect(nMock.showAlert).toHaveBeenCalledWith('camera denied', 'error');
		expect(resizeMock.resizeToTempDir).not.toHaveBeenCalled();
		expect(cameraPreviewMock.deleteFile).not.toHaveBeenCalled();
		expect(media[entryUuid]['q1'].cached).toBe('');
		expect(state.answer.answer).toBe('');
		expect(rootStore.isCameraPreviewModalActive).toBe(false);
	});

	it('resets the answer and cleans up the capture when the in-app resize fails', async () => {
		setupRootStore({ platform: PARAMETERS.ANDROID, inAppCamera: true });
		setupModalPresent({ sourcePath: '/capture.jpg' });
		resizeMock.resizeToTempDir.mockRejectedValueOnce(new Error('resize boom'));
		const { media, entryUuid, state, filename, action } = makeArgs('camera');

		await photoTake({ media, entryUuid, state, filename, action });

		expect(resizeMock.resizeToTempDir).toHaveBeenCalledWith('/capture.jpg', 'photo_gen.jpg', { stripGps: false });
		expect(media[entryUuid]['q1'].cached).toBe('');
		expect(state.answer.answer).toBe('');
		expect(nMock.showAlert).toHaveBeenCalledWith('resize boom');
		expect(rollbarMock.criticalWithContext).toHaveBeenCalledWith('photoTake resize failed', expect.any(Error));
		expect(cameraPreviewMock.deleteFile).toHaveBeenCalledWith({ path: '/capture.jpg' });
	});

	it('restores the existing photo when the in-app resize fails on a retake', async () => {
		setupRootStore({ platform: PARAMETERS.ANDROID, inAppCamera: true });
		setupModalPresent({ sourcePath: '/capture.jpg' });
		resizeMock.resizeToTempDir.mockRejectedValueOnce(new Error('resize boom'));
		const { media, entryUuid, state, filename, action } = makeArgs('camera');
		media[entryUuid]['q1'].cached = 'existing.jpg';
		media[entryUuid]['q1'].stored = 'existing.jpg';
		state.answer.answer = 'existing.jpg';

		await photoTake({ media, entryUuid, state, filename, action });

		expect(nMock.showAlert).toHaveBeenCalledWith('resize boom');
		//the failed replacement keeps the previous references, not ''
		expect(media[entryUuid]['q1'].cached).toBe('existing.jpg');
		expect(state.answer.answer).toBe('existing.jpg');
		//the lost replacement capture is tracked as critical
		expect(rollbarMock.criticalWithContext).toHaveBeenCalledWith('photoTake resize failed', expect.any(Error));
		//the unconsumed capture is still discarded from the plugin cache
		expect(cameraPreviewMock.deleteFile).toHaveBeenCalledWith({ path: '/capture.jpg' });
	});

	it('restores the previous file bytes when the in-app resize fails on a retake', async () => {
		setupRootStore({ platform: PARAMETERS.ANDROID, inAppCamera: true });
		setupModalPresent({ sourcePath: '/capture.jpg' });
		fsMock.readFile.mockResolvedValueOnce({ data: 'prev-bytes' });
		fsMock.writeFile.mockResolvedValueOnce();
		resizeMock.resizeToTempDir.mockRejectedValueOnce(new Error('resize boom'));
		const { media, entryUuid, state, filename, action } = makeArgs('camera');
		media[entryUuid]['q1'].cached = 'existing.jpg';
		media[entryUuid]['q1'].stored = 'existing.jpg';
		state.answer.answer = 'existing.jpg';

		await photoTake({ media, entryUuid, state, filename, action });

		//the retake target is backed up before the write and restored after it fails
		expect(fsMock.readFile).toHaveBeenCalledWith({ path: '/tmp/existing.jpg' });
		expect(fsMock.writeFile).toHaveBeenCalledWith({ path: '/tmp/existing.jpg', data: 'prev-bytes', recursive: true });
		expect(media[entryUuid]['q1'].cached).toBe('existing.jpg');
		expect(state.answer.answer).toBe('existing.jpg');
		expect(nMock.showAlert).toHaveBeenCalledWith('resize boom');
	});

	it('skips the byte restore when the backup read fails on a retake', async () => {
		setupRootStore({ platform: PARAMETERS.ANDROID, inAppCamera: true });
		setupModalPresent({ sourcePath: '/capture.jpg' });
		fsMock.readFile.mockRejectedValueOnce(new Error('read boom'));
		resizeMock.resizeToTempDir.mockRejectedValueOnce(new Error('resize boom'));
		const { media, entryUuid, state, filename, action } = makeArgs('camera');
		media[entryUuid]['q1'].cached = 'existing.jpg';
		media[entryUuid]['q1'].stored = 'existing.jpg';
		state.answer.answer = 'existing.jpg';

		await photoTake({ media, entryUuid, state, filename, action });

		//no backup means nothing to restore, but the reference rollback still holds
		expect(fsMock.writeFile).not.toHaveBeenCalled();
		expect(media[entryUuid]['q1'].cached).toBe('existing.jpg');
		expect(state.answer.answer).toBe('existing.jpg');
		expect(nMock.showAlert).toHaveBeenCalledWith('resize boom');
	});

	it('keeps the rollback when the byte restore itself fails', async () => {
		setupRootStore({ platform: PARAMETERS.ANDROID, inAppCamera: true });
		setupModalPresent({ sourcePath: '/capture.jpg' });
		fsMock.readFile.mockResolvedValueOnce({ data: 'prev-bytes' });
		fsMock.writeFile.mockRejectedValueOnce(new Error('write boom'));
		resizeMock.resizeToTempDir.mockRejectedValueOnce(new Error('resize boom'));
		const { media, entryUuid, state, filename, action } = makeArgs('camera');
		media[entryUuid]['q1'].cached = 'existing.jpg';
		media[entryUuid]['q1'].stored = 'existing.jpg';
		state.answer.answer = 'existing.jpg';

		await photoTake({ media, entryUuid, state, filename, action });

		//a double fault is swallowed: references still roll back and the user is told
		expect(fsMock.writeFile).toHaveBeenCalled();
		expect(media[entryUuid]['q1'].cached).toBe('existing.jpg');
		expect(state.answer.answer).toBe('existing.jpg');
		expect(nMock.showAlert).toHaveBeenCalledWith('resize boom');
	});

    it('restores the existing photo when the native capture errors on a retake', async () => {
        setupRootStore();
        nMock.startForegroundService.mockResolvedValue('granted');
        Camera.getPhoto.mockRejectedValue(new Error('camera busy'));
        const { media, entryUuid, state, filename, action } = makeArgs();
        media[entryUuid]['q1'].cached = 'existing.jpg';
        media[entryUuid]['q1'].stored = 'existing.jpg';
        state.answer.answer = 'existing.jpg';

        await photoTake({ media, entryUuid, state, filename, action });

        expect(Camera.getPhoto).toHaveBeenCalled();
        expect(nMock.showAlert).toHaveBeenCalledWith('camera busy');
        expect(media[entryUuid]['q1'].cached).toBe('existing.jpg');
        expect(state.answer.answer).toBe('existing.jpg');
    });

    it('native capture moves the file before persisting the filename', async () => {
        setupRootStore();
        nMock.startForegroundService.mockResolvedValue('granted');
        Camera.getPhoto.mockResolvedValueOnce({ path: '/tmp/orig.jpg' });
        const { media, entryUuid, state, filename, action } = makeArgs();

        await photoTake({ media, entryUuid, state, filename, action });

        expect(moveFileService.moveToAppTemporaryDir).toHaveBeenCalledWith('/tmp/orig.jpg', 'photo_gen.jpg');
        expect(media[entryUuid]['q1'].cached).toBe('photo_gen.jpg');
        expect(state.answer.answer).toBe('photo_gen.jpg');
        expect(state.imageSource).toContain('/tmp/photo_gen.jpg');
    });

    it('keeps a single wait dialog up across the native camera', async () => {
        setupRootStore();
        nMock.startForegroundService.mockResolvedValue('granted');
        Camera.getPhoto.mockResolvedValueOnce({ path: '/tmp/orig.jpg' });
        const { media, entryUuid, state, filename, action } = makeArgs();

        await photoTake({ media, entryUuid, state, filename, action });

        //exactly one dialog for the whole flow: shown at entry, never
        //dismissed at launch, no second show on return (a swap would flash)
        expect(nMock.showProgressDialog).toHaveBeenCalledTimes(1);
        expect(nMock.showProgressDialog).toHaveBeenCalledWith('wait');
        const bridgeCall = nMock.hideProgressDialog.mock.calls.findIndex((args) => args[0] === 2000);
        expect(bridgeCall).toBe(-1);
        //teardown and move run under its cover, removed after the thumbnail
        const stopOrder = nMock.stopForegroundService.mock.invocationCallOrder[0];
        const moveOrder = moveMock.moveToAppTemporaryDir.mock.invocationCallOrder[0];
        const hideOrders = nMock.hideProgressDialog.mock.invocationCallOrder;
        expect(stopOrder).toBeLessThan(moveOrder);
        expect(hideOrders[hideOrders.length - 1]).toBeGreaterThan(moveOrder);
        expect(nMock.hideProgressDialog).toHaveBeenLastCalledWith(0);
    });

    it('covers the native move with the kept-up dialog and hides it when the thumbnail lands', async () => {
        setupRootStore();
        nMock.startForegroundService.mockResolvedValue('granted');
        Camera.getPhoto.mockResolvedValueOnce({ path: '/tmp/orig.jpg' });
        const { media, entryUuid, state, filename, action } = makeArgs();

        await photoTake({ media, entryUuid, state, filename, action });

        //the single entry dialog covers the file move: no second show
        expect(nMock.showProgressDialog).toHaveBeenCalledTimes(1);
        expect(nMock.showProgressDialog).toHaveBeenCalledWith('wait');
        //hidden after the thumbnail state is set
        const moveOrder = moveMock.moveToAppTemporaryDir.mock.invocationCallOrder[0];
        const hideOrders = nMock.hideProgressDialog.mock.invocationCallOrder;
        expect(hideOrders[hideOrders.length - 1]).toBeGreaterThan(moveOrder);
        expect(nMock.hideProgressDialog).toHaveBeenLastCalledWith(0);
        expect(state.imageSource).toContain('/tmp/photo_gen.jpg');
    });

    it('hides the dialog before alerting when the native move fails', async () => {
        setupRootStore();
        nMock.startForegroundService.mockResolvedValue('granted');
        Camera.getPhoto.mockResolvedValueOnce({ path: '/tmp/orig.jpg' });
        moveFileService.moveToAppTemporaryDir.mockRejectedValueOnce(new Error('move boom'));
        const { media, entryUuid, state, filename, action } = makeArgs();

        await photoTake({ media, entryUuid, state, filename, action });

        expect(nMock.showAlert).toHaveBeenCalledWith('move boom');
        //hide-then-alert ordering, same as the in-app branch
        const hideOrders = nMock.hideProgressDialog.mock.invocationCallOrder;
        const alertOrder = nMock.showAlert.mock.invocationCallOrder[0];
        expect(hideOrders[hideOrders.length - 1]).toBeLessThan(alertOrder);
    });

    it('never shows a second dialog when the native capture is cancelled', async () => {
        setupRootStore();
        nMock.startForegroundService.mockResolvedValue('granted');
        Camera.getPhoto.mockRejectedValue(new Error('User cancelled photos app'));
        const { media, entryUuid, state, filename, action } = makeArgs();

        await photoTake({ media, entryUuid, state, filename, action });

        expect(moveMock.moveToAppTemporaryDir).not.toHaveBeenCalled();
        const dialogCall = nMock.showProgressDialog.mock.calls.findIndex((args) => args[0] === 'saving');
        expect(dialogCall).toBe(-1);
    });

    it('restores the existing photo when the native move fails on a retake', async () => {
        setupRootStore();
        nMock.startForegroundService.mockResolvedValue('granted');
        Camera.getPhoto.mockResolvedValueOnce({ path: '/tmp/orig.jpg' });
        moveFileService.moveToAppTemporaryDir.mockRejectedValueOnce(new Error('move boom'));
        const { media, entryUuid, state, filename, action } = makeArgs();
        media[entryUuid]['q1'].cached = 'existing.jpg';
        media[entryUuid]['q1'].stored = 'existing.jpg';
        state.answer.answer = 'existing.jpg';

        await photoTake({ media, entryUuid, state, filename, action });

        expect(rollbarMock.criticalWithContext).toHaveBeenCalledWith('photoTake capture failed', expect.any(Error));
        expect(nMock.showAlert).toHaveBeenCalledWith('move boom');
        expect(media[entryUuid]['q1'].cached).toBe('existing.jpg');
        expect(state.answer.answer).toBe('existing.jpg');
        expect(state.imageSource).toBe('');
    });

    it('leaves the entry empty when the native move fails on a fresh capture', async () => {
        setupRootStore();
        nMock.startForegroundService.mockResolvedValue('granted');
        Camera.getPhoto.mockResolvedValueOnce({ path: '/tmp/orig.jpg' });
        moveFileService.moveToAppTemporaryDir.mockRejectedValueOnce(new Error('move boom'));
        const { media, entryUuid, state, filename, action } = makeArgs();

        await photoTake({ media, entryUuid, state, filename, action });

        //no phantom filename: refs stay empty and the alert is shown
        expect(media[entryUuid]['q1'].cached).toBe('');
        expect(state.answer.answer).toBe('');
        expect(nMock.showAlert).toHaveBeenCalledWith('move boom');
    });

    it('does not open the in-app modal on iOS even when inAppCamera flag is on', async () => {
        setupRootStore({ platform: PARAMETERS.IOS, inAppCamera: true });
        nMock.startForegroundService.mockResolvedValue('open_settings');
        const { media, entryUuid, state, filename, action } = makeArgs('camera');

        await photoTake({ media, entryUuid, state, filename, action });

        expect(modalMock.create).not.toHaveBeenCalled();
        expect(nMock.startForegroundService).toHaveBeenCalled();
    });

    it('does not open the in-app modal for gallery action even when flag is on', async () => {
        setupRootStore({ platform: PARAMETERS.ANDROID, inAppCamera: true });
        nMock.startForegroundService.mockResolvedValue('open_settings');
        const { media, entryUuid, state, filename } = makeArgs('gallery');

        await photoTake({ media, entryUuid, state, filename, action: 'gallery' });

        expect(modalMock.create).not.toHaveBeenCalled();
        expect(nMock.startForegroundService).toHaveBeenCalled();
    });

    it('resets media when the in-app modal is cancelled', async () => {        setupRootStore({ platform: PARAMETERS.ANDROID, inAppCamera: true });
        setupModalPresent({ sourcePath: '' });
        const { media, entryUuid, state, filename, action } = makeArgs('camera');

        await photoTake({ media, entryUuid, state, filename, action });

        expect(modalMock.create).toHaveBeenCalled();
        expect(resizeMock.resizeToTempDir).not.toHaveBeenCalled();
        expect(media[entryUuid]['q1'].cached).toBe('');
        expect(state.answer.answer).toBe('');
    });

    it('preserves the existing photo when the in-app modal is dismissed without a capture', async () => {
        setupRootStore({ platform: PARAMETERS.ANDROID, inAppCamera: true });
        setupModalPresent({ sourcePath: '' });
        const { media, entryUuid, state, filename, action } = makeArgs('camera');
        media[entryUuid]['q1'].cached = 'existing.jpg';
        media[entryUuid]['q1'].stored = 'existing.jpg';
        state.answer.answer = 'existing.jpg';

        await photoTake({ media, entryUuid, state, filename, action });

        expect(modalMock.create).toHaveBeenCalled();
        expect(resizeMock.resizeToTempDir).not.toHaveBeenCalled();
        expect(cameraPreviewMock.deleteFile).not.toHaveBeenCalled();
        expect(media[entryUuid]['q1'].cached).toBe('existing.jpg');
        expect(state.answer.answer).toBe('existing.jpg');
    });

    it('reuses the cached filename on an in-app retake instead of generating a new file', async () => {
        setupRootStore({ platform: PARAMETERS.ANDROID, inAppCamera: true });
        setupModalPresent({ sourcePath: '/capture2.jpg' });
        const { media, entryUuid, state, filename, action } = makeArgs('camera');
        media[entryUuid]['q1'].cached = 'cached1.jpg';
        media[entryUuid]['q1'].stored = '';

        await photoTake({ media, entryUuid, state, filename, action });

        expect(utilsMock.generateMediaFilename).not.toHaveBeenCalled();
        expect(resizeMock.resizeToTempDir).toHaveBeenCalledWith('/capture2.jpg', 'cached1.jpg', { stripGps: false });
        expect(media[entryUuid]['q1'].cached).toBe('cached1.jpg');
        expect(state.answer.answer).toBe('cached1.jpg');
    });

    it('strips GPS downstream when the modal hands off a location-denied capture', async () => {
        setupRootStore({ platform: PARAMETERS.ANDROID, inAppCamera: true });
        setupModalPresent({ sourcePath: '/capture.jpg', gpsFallback: true });
        const { media, entryUuid, state, filename, action } = makeArgs('camera');

        await photoTake({ media, entryUuid, state, filename, action });

        //denied location: no GPS in the output, every other tag kept by the service
        expect(resizeMock.resizeToTempDir).toHaveBeenCalledWith('/capture.jpg', 'photo_gen.jpg', { stripGps: true });
        expect(media[entryUuid]['q1'].cached).toBe('photo_gen.jpg');
        expect(state.answer.answer).toBe('photo_gen.jpg');
    });

    it('guards the EntriesAdd back handler while the camera modal is open', async () => {
        setupRootStore({ platform: PARAMETERS.ANDROID, inAppCamera: true });
        setupModalPresent({ sourcePath: '' });
        //keep the modal open until we have checked the guard flag
        let resolveDismiss = null;
        modalMock.onDidDismiss.mockReturnValue(new Promise((resolve) => {
            resolveDismiss = resolve;
        }));
        const rootStore = useRootStore();
        const { media, entryUuid, state, filename, action } = makeArgs('camera');

        const pendingPhotoTake = photoTake({ media, entryUuid, state, filename, action });
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();

        //while the modal is presented the flag is set, so EntriesAdd ignores back
        //(Ionic's overlay handler then dismisses the camera instead of navigating)
        expect(rootStore.isCameraPreviewModalActive).toBe(true);

        resolveDismiss({ data: undefined });
        await pendingPhotoTake;

        expect(rootStore.isCameraPreviewModalActive).toBe(false);
        expect(media[entryUuid]['q1'].cached).toBe('');
    });

    it('unguards the back handler when modal presentation fails', async () => {
        setupRootStore({ platform: PARAMETERS.ANDROID, inAppCamera: true });
        setupModalPresent({ sourcePath: '/capture.jpg' });
        modalMock.present.mockRejectedValueOnce(new Error('present boom'));
        const rootStore = useRootStore();
        const { media, entryUuid, state, filename, action } = makeArgs('camera');

        await expect(photoTake({ media, entryUuid, state, filename, action })).rejects.toThrow('present boom');

        expect(rootStore.isCameraPreviewModalActive).toBe(false);
        expect(resizeMock.resizeToTempDir).not.toHaveBeenCalled();
    });

    it('ignores a second tap while a capture is already in flight', async () => {
        setupRootStore({ platform: PARAMETERS.ANDROID, inAppCamera: false });
        const rootStore = useRootStore();
        rootStore.isPhotoCaptureActive = true;
        const { media, entryUuid, state, filename, action } = makeArgs('camera');

        await photoTake({ media, entryUuid, state, filename, action });

        expect(Camera.getPhoto).not.toHaveBeenCalled();
        expect(modalMock.create).not.toHaveBeenCalled();
    });

    it('releases the capture guard after a successful native capture', async () => {
        setupRootStore({ platform: PARAMETERS.ANDROID, inAppCamera: false });
        nMock.startForegroundService.mockResolvedValue('dismiss');
        const { Camera: CameraMock } = await import('@epicollect5/capacitor-native-camera');
        CameraMock.getPhoto.mockResolvedValueOnce({ path: '/capture.jpg' });
        const rootStore = useRootStore();
        const { media, entryUuid, state, filename, action } = makeArgs('camera');

        await photoTake({ media, entryUuid, state, filename, action });

        expect(rootStore.isPhotoCaptureActive).toBe(false);
        expect(media[entryUuid]['q1'].cached).toBe('photo_gen.jpg');
    });

    it('opens the camera when the foreground service fails to start', async () => {
        setupRootStore();
        nMock.startForegroundService.mockRejectedValue(new Error('fs boom'));
        Camera.getPhoto.mockResolvedValueOnce({ path: '/tmp/orig.jpg' });
        const { media, entryUuid, state, filename, action } = makeArgs();

        await photoTake({ media, entryUuid, state, filename, action });

        //the failure is logged and the capture proceeds without the service
        expect(Camera.getPhoto).toHaveBeenCalled();
        expect(media[entryUuid]['q1'].cached).toBe('photo_gen.jpg');
        expect(state.answer.answer).toBe('photo_gen.jpg');
    });

    it('swallows a temp capture cleanup failure after a successful in-app capture', async () => {
        setupRootStore({ platform: PARAMETERS.ANDROID, inAppCamera: true });
        setupModalPresent({ sourcePath: '/capture.jpg' });
        cameraPreviewMock.deleteFile.mockRejectedValueOnce(new Error('delete boom'));
        const { media, entryUuid, state, filename, action } = makeArgs('camera');

        await photoTake({ media, entryUuid, state, filename, action });

        //the photo already landed: a failed cache cleanup never surfaces
        expect(cameraPreviewMock.deleteFile).toHaveBeenCalledWith({ path: '/capture.jpg' });
        expect(media[entryUuid]['q1'].cached).toBe('photo_gen.jpg');
        expect(state.answer.answer).toBe('photo_gen.jpg');
        expect(state.imageSource).toContain('/tmp/photo_gen.jpg');
        expect(nMock.showAlert).not.toHaveBeenCalled();
    });

    it('hides the entry dialog on PWA without launching any camera', async () => {
        setupRootStore({ platform: PARAMETERS.WEB });
        const { media, entryUuid, state, filename, action } = makeArgs();

        await photoTake({ media, entryUuid, state, filename, action });

        expect(Camera.getPhoto).not.toHaveBeenCalled();
        expect(modalMock.create).not.toHaveBeenCalled();
        expect(nMock.hideProgressDialog).toHaveBeenCalledWith();
        expect(state.answer.answer).toBe('');
    });

    it('falls back to the unknown-error label when the native failure has no message', async () => {
        setupRootStore();
        nMock.startForegroundService.mockResolvedValue('granted');
        Camera.getPhoto.mockRejectedValue(new Error());
        const { media, entryUuid, state, filename, action } = makeArgs();

        await photoTake({ media, entryUuid, state, filename, action });

        expect(nMock.showAlert).toHaveBeenCalledWith('unknown error');
    });

    it('falls back to the unknown-error label when the in-app resize has no message', async () => {
        setupRootStore({ platform: PARAMETERS.ANDROID, inAppCamera: true });
        setupModalPresent({ sourcePath: '/capture.jpg' });
        resizeMock.resizeToTempDir.mockRejectedValueOnce(new Error());
        const { media, entryUuid, state, filename, action } = makeArgs('camera');

        await photoTake({ media, entryUuid, state, filename, action });

        expect(nMock.showAlert).toHaveBeenCalledWith('unknown error');
    });
});
