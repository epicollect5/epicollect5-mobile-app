import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useRootStore } from '@/stores/root-store';
import { projectModel } from '@/models/project-model.js';

const rollbarInstance = vi.hoisted(() => ({
    critical: vi.fn(),
    configure: vi.fn()
}));

//captured once at import time, before beforeEach clears the mock call history:
//the SDK options are only passed to the constructor during module evaluation
const rollbarCtorOptions = vi.hoisted(() => ({ value: null }));

vi.mock('rollbar', () => ({
    default: vi.fn(function (options) {
        rollbarCtorOptions.value = options;
        return rollbarInstance;
    })
}));

import { rollbarService } from '@/services/utilities/rollbar-service';

describe('rollbarService.criticalWithContext', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('prefixes the operation context and preserves the original stack', () => {
        const error = new Error('boom');

        rollbarService.criticalWithContext('op failed', error);

        const reported = rollbarInstance.critical.mock.calls[0][0];
        const custom = rollbarInstance.critical.mock.calls[0][1];
        expect(reported).toBeInstanceOf(Error);
        expect(reported.message).toBe('op failed: boom');
        expect(reported.stack).toBe(error.stack);
        expect(custom).toMatchObject({ context: 'op failed' });
    });

    it('wraps plain error objects with the context so Rollbar gets a usable report', () => {
        rollbarService.criticalWithContext('op failed', { code: 5 });

        const reported = rollbarInstance.critical.mock.calls[0][0];
        const custom = rollbarInstance.critical.mock.calls[0][1];
        expect(reported).toBeInstanceOf(Error);
        expect(reported.message).toBe('op failed: {"code":5}');
        expect(custom).toMatchObject({ context: 'op failed', code: 5 });
    });

    it('never throws on circular values, so reporting cannot hide the original failure', () => {
        const circular = { code: 5 };
        circular.self = circular;

        expect(() => rollbarService.criticalWithContext('op failed', circular)).not.toThrow();

        const reported = rollbarInstance.critical.mock.calls[0][0];
        expect(reported).toBeInstanceOf(Error);
        expect(reported.message).toContain('op failed: ');
    });

    it('never throws on BigInt values', () => {
        expect(() => rollbarService.criticalWithContext('op failed', 10n)).not.toThrow();

        const reported = rollbarInstance.critical.mock.calls[0][0];
        expect(reported.message).toBe('op failed: 10');
    });

    it('never throws when toJSON throws', () => {
        const evil = { toJSON() { throw new Error('nope'); } };

        expect(() => rollbarService.criticalWithContext('op failed', evil)).not.toThrow();

        expect(rollbarInstance.critical).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'op failed' }));
    });

    it('caps functions to a short tag instead of serializing their source', () => {
        function namedFn() {}

        expect(() => rollbarService.criticalWithContext('op failed', namedFn)).not.toThrow();

        const reported = rollbarInstance.critical.mock.calls[0][0];
        expect(reported.message).toBe('op failed: [Function namedFn]');
    });

    it('never throws on symbols, undefined, or anonymous functions', () => {
        expect(() => rollbarService.criticalWithContext('op failed', Symbol('s'))).not.toThrow();
        expect(() => rollbarService.criticalWithContext('op failed', undefined)).not.toThrow();
        expect(() => rollbarService.criticalWithContext('op failed', () => {})).not.toThrow();

        expect(rollbarInstance.critical).toHaveBeenCalledTimes(3);
    });
});

describe('rollbarService project attribution', () => {

    //init() replaces the constructor transform with the shared one that tags
    //every payload (environment, code_version, fingerprint, projectRef)
    const initTransformer = () => {
        setActivePinia(createPinia());
        const rootStore = useRootStore();
        rootStore.isPWA = false;
        rootStore.device = {
            operatingSystem: 'android',
            osVersion: '13',
            model: 'device',
            webViewVersion: '158'
        };
        rootStore.app = { version: '98.7.1' };

        rollbarService.init({ use: vi.fn() });

        const configured = rollbarInstance.configure.mock.calls.find(
            (call) => call[0] && typeof call[0].transform === 'function'
        );
        return configured[0].transform;
    };

    beforeEach(() => {
        vi.clearAllMocks();
        projectModel.destroy();
    });

    afterEach(() => {
        projectModel.destroy();
    });

    it('tags every payload with the ref of the project loaded at the time', () => {
        //the original add-entry crash could not be attributed to a project:
        //uncaught/unhandled reports have no callsite to attach one
        const transform = initTransformer();
        projectModel.loadExtraStructure({ project: { details: { ref: 'proj-123' } } });
        const payload = { body: {}, custom: { context: 'Add entry failed' } };

        transform(payload);

        expect(payload.custom.projectRef).toBe('proj-123');
        //attribution must not split the operation grouping: the fingerprint
        //still comes from custom.context alone
        expect(payload.fingerprint).toBe('cc:Add entry failed');
    });

    it('attributes early reports that fire before init()', () => {
        //bootPWA loads the project before main.js calls init(): payloads sent
        //in between still use the constructor transform
        projectModel.loadExtraStructure({ project: { details: { ref: 'proj-early' } } });
        const payload = { body: {}, custom: { context: 'boot failed' } };

        rollbarCtorOptions.value.transform(payload);

        expect(payload.custom.projectRef).toBe('proj-early');
    });

    it('creates custom when the payload has none', () => {
        const transform = initTransformer();
        projectModel.loadExtraStructure({ project: { details: { ref: 'proj-123' } } });
        const payload = { body: {} };

        transform(payload);

        expect(payload.custom.projectRef).toBe('proj-123');
    });

    it('omits the field when no project is loaded', () => {
        const transform = initTransformer();
        const payload = { body: {}, custom: { context: 'op failed' } };

        transform(payload);

        expect(payload.custom.projectRef).toBeUndefined();
    });

    it('never throws, and omits the field, on a half-parsed project model', () => {
        //the model guards only project, not details: the payload must still
        //go out, just without attribution
        const transform = initTransformer();
        projectModel.project_extra = { project: {} };
        const payload = { body: {}, custom: { context: 'op failed' } };

        expect(() => transform(payload)).not.toThrow();
        expect(payload.custom.projectRef).toBeUndefined();
        expect(payload.custom.context).toBe('op failed');
    });
});

describe('rollbarService ignoredMessages', () => {

    //replicates the SDK's messageIsIgnored predicate: each entry becomes a
    //case-insensitive RegExp tested against the reported error message
    const sdkDrops = (message) => rollbarCtorOptions.value.ignoredMessages.some(
        (pattern) => new RegExp(pattern, 'gi').test(message)
    );

    it('configures the SDK with one central suppression list', () => {
        expect(rollbarCtorOptions.value.ignoredMessages).toEqual([
            'user cancelled photos app',
            'user denied',
            'camera permission denied',
            'unable to resolve camera activity'
        ]);
    });

    it('drops deliberate user choices instead of paging us', () => {
        expect(sdkDrops('photoTake capture failed: User denied access to camera')).toBe(true);
        expect(sdkDrops('photoTake capture failed: User denied access to photos')).toBe(true);
        expect(sdkDrops('videoShoot capture failed: User denied access to camera')).toBe(true);
        expect(sdkDrops('CameraPreview.start failed: Camera permission denied')).toBe(true);
        expect(sdkDrops('CameraPreview restart failed: Camera permission denied')).toBe(true);
        //the native capgo message our own throw mirrors
        expect(sdkDrops('CameraPreview.start failed: camera permission denied. enable camera access in Settings.')).toBe(true);
        expect(sdkDrops('photoTake capture failed: User cancelled photos app')).toBe(true);
        expect(sdkDrops('photoTake capture failed: Unable to resolve camera activity')).toBe(true);
    });

    it('never drops genuine failures', () => {
        expect(sdkDrops('photoTake capture failed: move boom')).toBe(false);
        expect(sdkDrops('CameraPreview.start failed: camera in use')).toBe(false);
        //a broad "denied" would swallow a real filesystem permission error
        expect(sdkDrops('saveMedia: operation failed: EACCES: permission denied, open /tmp/photo.jpg')).toBe(false);
        expect(sdkDrops('boot: migrateDB failed: UNIQUE constraint failed')).toBe(false);
    });
});

describe('rollbarService pre-init payload context', () => {

    //reports fired before init() (a db open failure aborts the boot before
    //mount) must still carry the environment and the app version: the early
    //transform stamps them once configureNativePayloadContext() has run.
    //nativePayloadContext is module state: import the module fresh per test
    let transform;
    let freshService;

    beforeEach(async () => {
        vi.resetModules();
        freshService = (await import('@/services/utilities/rollbar-service')).rollbarService;
        transform = () => rollbarCtorOptions.value.transform;
    });

    function nativePayload() {
        return { body: { trace: { frames: [{ filename: 'file:///app.js', lineno: 91 }] } } };
    }

    it('stamps the native environment and app version into pre-init payloads', async () => {
        const { setActivePinia, createPinia } = await import('pinia');
        const { useRootStore } = await import('@/stores/root-store');
        setActivePinia(createPinia());
        const rootStore = useRootStore();
        rootStore.device = {
            platform: 'ios',
            operatingSystem: 'ios',
            osVersion: '18.0',
            model: 'iphone14,5',
            webViewVersion: '18.0'
        };
        rootStore.isPWA = false;

        freshService.configureNativePayloadContext();
        const payload = nativePayload();
        transform()(payload);
        //app info not yet known: environment yes, version still empty
        expect(payload.environment).toBe('ios 18.0 - iphone14,5 - WebView 18.0');
        expect(payload.client.javascript.code_version).toBe('');

        rootStore.app = { name: 'ec5', version: '98.6.2', build: '123' };
        freshService.configureNativePayloadContext();
        const payload2 = nativePayload();
        transform()(payload2);
        expect(payload2.client.javascript.code_version).toBe('98.6.2');
    });

    it('leaves PWA payloads untouched (tagged from construction)', async () => {
        const { setActivePinia, createPinia } = await import('pinia');
        const { useRootStore } = await import('@/stores/root-store');
        setActivePinia(createPinia());
        const rootStore = useRootStore();
        rootStore.device = { platform: 'pwa' };
        rootStore.isPWA = true;

        freshService.configureNativePayloadContext();
        const payload = nativePayload();
        transform()(payload);
        expect(payload.environment).toBeUndefined();
        expect(payload.client).toBeUndefined();
    });

    it('normalises app.js frames and fingerprints by context in pre-init payloads', () => {
        const payload = nativePayload();
        payload.custom = { context: 'boot: openDB failed' };

        transform()(payload);

        expect(payload.body.trace.frames[0].filename).toBe('file://app.js');
        expect(payload.fingerprint).toBe('cc:boot: openDB failed');
    });

    it('never throws inside the early transform', () => {
        expect(() => transform()(null)).not.toThrow();
        expect(() => transform()({ body: { trace: { frames: [null] } } })).not.toThrow();
    });
});

describe('rollbarService.criticalWithContext extraFields', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('merges structured diagnostic fields into custom', () => {
        rollbarService.criticalWithContext('boot: openDB failed', new Error('Could not open database'), {
            stage: 'ios_open',
            db_name: 'epicollect5.db'
        });

        const custom = rollbarInstance.critical.mock.calls[0][1];
        expect(custom).toMatchObject({
            context: 'boot: openDB failed',
            stage: 'ios_open',
            db_name: 'epicollect5.db'
        });
    });
});

describe('rollbarService reporting policy', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('applyReportingPolicy records the policy state and applies it', () => {
        rollbarService.applyReportingPolicy(true);

        expect(rollbarInstance.configure).toHaveBeenCalledWith({ enabled: true });

        rollbarService.applyReportingPolicy(false);

        expect(rollbarInstance.configure).toHaveBeenLastCalledWith({ enabled: false });
    });

    it('reportDiagnostic enables reporting for one report, then restores the policy state', () => {
        rollbarService.applyReportingPolicy(false);
        rollbarInstance.configure.mockClear();

        rollbarService.reportDiagnostic('boot: openDB failed', new Error('unable to open database file'), {
            stage: 'ios_open'
        });

        expect(rollbarInstance.critical).toHaveBeenCalledTimes(1);
        expect(rollbarInstance.critical.mock.calls[0][1]).toMatchObject({
            context: 'boot: openDB failed',
            stage: 'ios_open'
        });
        //enable → report → restore: the gate is checked synchronously at
        //notifier.log entry, so the report is past it before the restore
        const enabledFlags = rollbarInstance.configure.mock.calls.map((call) => call[0].enabled);
        expect(enabledFlags).toEqual([true, false]);
    });

    it('reportDiagnostic restores an enabled policy for opted-in users', () => {
        rollbarService.applyReportingPolicy(true);
        rollbarInstance.configure.mockClear();

        rollbarService.reportDiagnostic('boot: openDB failed', new Error('unable to open database file'), {});

        expect(rollbarInstance.configure.mock.lastCall[0]).toEqual({ enabled: true });
    });

    it('reportDiagnostic restores the policy state even when reporting throws', () => {
        rollbarService.applyReportingPolicy(false);
        rollbarInstance.critical.mockImplementation(() => {
            throw new Error('notifier exploded');
        });
        rollbarInstance.configure.mockClear();

        expect(() => rollbarService.reportDiagnostic('ctx', new Error('boom'), {})).not.toThrow();
        expect(rollbarInstance.configure.mock.lastCall[0]).toEqual({ enabled: false });
    });
});
