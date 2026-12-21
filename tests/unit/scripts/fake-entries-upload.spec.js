import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
    buildEntryTitle,
    classifyUploadResponse,
    createTokenBucket,
    generateAnswer,
    generateAnswersForForm,
    generateRoots,
    main,
    makeJsonEntry,
    mulberry32,
    parseArgs,
    parseRetryAfter,
    rateFromEnvironment,
    runPool,
    uploadWithRetry
} from '../../../scripts/fake-entries-upload.js';

import { fakeAnswerService } from '@/services/entry/fake-answer-service';
import { useRootStore } from '@/stores/root-store';

// The app's fake answer generator reads randomness from Math.random and from
// utilsService helpers: both pull from this holder in the parity tests, so one
// seeded stream drives the whole app path.
const { randomHolder } = vi.hoisted(() => ({ randomHolder: { random: Math.random } }));

vi.mock('@/services/database/database-insert-service', () => ({
    databaseInsertService: { insertMedia: vi.fn(() => Promise.resolve('ok')) }
}));
vi.mock('@/services/filesystem/fake-file-photo-service', () => ({
    fakeFilePhotoService: { createFile: vi.fn(() => Promise.resolve('photo.jpg')) }
}));
vi.mock('@/services/filesystem/fake-file-audio-service', () => ({
    fakeFileAudioService: { createFile: vi.fn(() => Promise.resolve('audio.mp3')) }
}));
vi.mock('@/services/filesystem/fake-file-video-service', () => ({
    fakeFileVideoService: { createFile: vi.fn(() => Promise.resolve('video.mp4')) }
}));
vi.mock('@/services/utilities/utils-service', () => ({
    utilsService: {
        getRandomInt: vi.fn((max) => Math.floor(randomHolder.random() * max)),
        getRandomInRange: vi.fn((from, to, fixed) => (randomHolder.random() * (to - from) + from).toFixed(fixed) * 1),
        getRandomLocation: vi.fn((lat, long) => {
            const normish = (mean, range) => ((randomHolder.random() + randomHolder.random() + randomHolder.random() + randomHolder.random() - 2) / 2) * range + mean;
            const x = normish(0, 0.01);
            const y = normish(0, 0.01);
            return {
                longitude: ((x * 0.1) + long).toFixed(6),
                latitude: ((y * 0.1) + lat).toFixed(6),
                accuracy: (randomHolder.random() * (100 - 3) + 3).toFixed(0) * 1
            };
        }),
        trunc: vi.fn((str, desiredLength) => (str.length <= desiredLength ? str : str.slice(0, desiredLength))),
        getHeapMemoryUsage: vi.fn(() => '')
    }
}));

// Same project shape the app downloads: project.forms in hierarchy order,
// forms[formRef].inputs/branch/group, and inputs[inputRef].data.
function makeProjectExtra () {
    const formRef = 'form-1';
    const textRef = 'input-text';
    const branchRef = 'input-branch';
    const groupRef = 'input-group';
    const groupTextRef = 'input-group-text';
    const mediaRef = 'input-photo';
    const branchTextRef = 'branch-text';
    return {
        project: {
            forms: [formRef],
            details: { ref: 'project-ref', name: 'Test project', slug: 'test-project' }
        },
        forms: {
            [formRef]: {
                details: { ref: formRef, name: 'Form 1' },
                inputs: [textRef, branchRef, groupRef, mediaRef],
                branch: { [branchRef]: [branchTextRef] },
                group: { [groupRef]: [groupTextRef] }
            }
        },
        inputs: {
            [textRef]: { data: { ref: textRef, type: 'text', is_title: true, regex: null, possible_answers: [] } },
            [branchRef]: { data: { ref: branchRef, type: 'branch', possible_answers: [] } },
            [groupRef]: { data: { ref: groupRef, type: 'group', possible_answers: [] } },
            [groupTextRef]: { data: { ref: groupTextRef, type: 'text', regex: null, possible_answers: [] } },
            [mediaRef]: { data: { ref: mediaRef, type: 'photo', possible_answers: [] } },
            [branchTextRef]: { data: { ref: branchTextRef, type: 'text', regex: null, possible_answers: [] } }
        }
    };
}

function makeBucket (rate = 4) {
    return {
        take: vi.fn(async () => {}),
        pause: vi.fn(),
        setRate: vi.fn(),
        getRate: vi.fn(() => rate)
    };
}

const okResponse = { ok: true, status: 201, body: { data: {} }, retryAfter: null };

describe('fake answer parity with the app', () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-06-01T10:00:00.000Z'));
        useRootStore().device = { platform: 'web' };
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        randomHolder.random = Math.random;
    });

    async function expectParity (inputDetails, entryIndex = 3) {
        randomHolder.random = mulberry32(1234);
        const mathRandom = vi.spyOn(Math, 'random').mockImplementation(() => randomHolder.random());
        const appAnswer = await fakeAnswerService.createFakeAnswer(inputDetails, { entryUuid: 'entry-uuid' }, entryIndex);
        mathRandom.mockRestore();

        const scriptRandom = mulberry32(1234);
        const scriptAnswer = await generateAnswer(inputDetails, entryIndex, { random: scriptRandom });
        expect(scriptAnswer).toEqual(appAnswer);
    }

    const possibleAnswers = [
        { answer_ref: 'a', answer: 'A' },
        { answer_ref: 'b', answer: 'B' }
    ];
    const cases = [
        ['text', { type: 'text', regex: null, possible_answers: [] }],
        ['textarea', { type: 'textarea', possible_answers: [] }],
        ['integer with min/max', { type: 'integer', min: 50, max: 60, possible_answers: [] }],
        ['integer with min only', { type: 'integer', min: 5, max: null, possible_answers: [] }],
        ['integer with max only', { type: 'integer', min: null, max: 900, possible_answers: [] }],
        ['integer plain', { type: 'integer', min: null, max: null, possible_answers: [] }],
        ['phone plain', { type: 'phone', possible_answers: [] }],
        ['decimal with min', { type: 'decimal', min: 1.5, possible_answers: [] }],
        ['decimal with max', { type: 'decimal', max: 3.5, possible_answers: [] }],
        ['decimal plain', { type: 'decimal', possible_answers: [] }],
        ['radio', { type: 'radio', possible_answers: possibleAnswers }],
        ['dropdown', { type: 'dropdown', possible_answers: possibleAnswers }],
        ['checkbox', { type: 'checkbox', possible_answers: possibleAnswers }],
        ['searchsingle', { type: 'searchsingle', possible_answers: possibleAnswers }],
        ['searchmultiple', { type: 'searchmultiple', possible_answers: possibleAnswers }],
        ['barcode', { type: 'barcode', possible_answers: [] }],
        ['location', { type: 'location', possible_answers: [] }],
        ['date', { type: 'date', possible_answers: [] }],
        ['time', { type: 'time', possible_answers: [] }],
        ['photo (no media)', { type: 'photo', possible_answers: [] }],
        ['audio (no media)', { type: 'audio', possible_answers: [] }],
        ['video (no media)', { type: 'video', possible_answers: [] }],
        ['group', { type: 'group', possible_answers: [] }],
        ['branch', { type: 'branch', possible_answers: [] }],
        ['readme', { type: 'readme', possible_answers: [] }],
        ['unknown type', { type: 'something', possible_answers: [] }]
    ];

    it.each(cases)('matches the app for %s', async (label, inputDetails) => {
        await expectParity(inputDetails);
    });
});

describe('makeJsonEntry()', () => {
    const baseEntry = {
        entry_uuid: 'uuid-1',
        form_ref: 'form-1',
        created_at: '2026-01-01T00:00:00.000Z',
        title: 'Title',
        answers: { 'input-1': { answer: 'x', was_jumped: false } }
    };

    it('builds a top level entry payload', () => {
        expect(makeJsonEntry('entry', baseEntry, '2026-01-01 00:00:00')).toEqual({
            type: 'entry',
            id: 'uuid-1',
            attributes: { form: { ref: 'form-1', type: 'hierarchy' } },
            relationships: { parent: {}, branch: {} },
            entry: {
                entry_uuid: 'uuid-1',
                created_at: '2026-01-01T00:00:00.000Z',
                device_id: '',
                platform: 'WEB',
                title: 'Title',
                answers: { 'input-1': { answer: 'x', was_jumped: false } },
                project_version: '2026-01-01 00:00:00'
            }
        });
    });

    it('adds the parent relationship for a child entry', () => {
        const payload = makeJsonEntry('entry', { ...baseEntry, parent_entry_uuid: 'parent-uuid', parent_form_ref: 'parent-form' }, 'v1');
        expect(payload.relationships.parent).toEqual({ data: { parent_form_ref: 'parent-form', parent_entry_uuid: 'parent-uuid' } });
    });

    it('adds the branch relationship for a branch entry', () => {
        const payload = makeJsonEntry('branch_entry', { ...baseEntry, owner_entry_uuid: 'owner-uuid', owner_input_ref: 'branch-input' }, 'v1');
        expect(payload.type).toBe('branch_entry');
        expect(payload.relationships).toEqual({ parent: {}, branch: { data: { owner_input_ref: 'branch-input', owner_entry_uuid: 'owner-uuid' } } });
        expect(payload.branch_entry.entry_uuid).toBe('uuid-1');
    });
});

describe('entry generation', () => {
    it('answers every form input, expands groups and leaves media empty', async () => {
        const projectExtra = makeProjectExtra();
        const answers = await generateAnswersForForm({
            projectExtra,
            formRef: 'form-1',
            entryIndex: 1,
            options: { random: mulberry32(7) }
        });
        expect(Object.keys(answers).sort()).toEqual(['input-branch', 'input-group', 'input-group-text', 'input-photo', 'input-text'].sort());
        expect(answers['input-photo']).toEqual({ answer: '', was_jumped: false });
        expect(answers['input-group']).toEqual({ answer: '', was_jumped: false });
        expect(answers['input-group-text'].answer).not.toBe('');
        expect(answers['input-text'].answer).toContain('1');
    });

    it('streams one root at a time with its branch entries', async () => {
        const projectExtra = makeProjectExtra();
        const roots = generateRoots({
            projectExtra,
            formRef: 'form-1',
            count: 3,
            branchCount: 2,
            options: { random: mulberry32(7), now: () => new Date('2026-06-01T10:00:00.000Z') }
        });
        const first = await roots.next();
        expect(first.done).toBe(false);
        expect(first.value.index).toBe(1);
        expect(first.value.entry.entry_uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
        expect(first.value.branches).toHaveLength(2);
        expect(first.value.branches[0].owner_input_ref).toBe('input-branch');
        expect(first.value.branches[0].owner_entry_uuid).toBe(first.value.entry.entry_uuid);
        const second = await roots.next();
        expect(second.value.index).toBe(2);
    });

    it('builds a title from the first title answer, falling back to the uuid', () => {
        const projectExtra = makeProjectExtra();
        const answers = {
            'input-text': { answer: 'hello', was_jumped: false },
            'input-photo': { answer: '', was_jumped: false }
        };
        expect(buildEntryTitle({ answers, projectExtra, formRef: 'form-1', entryUuid: 'uuid-1' })).toBe('hello');
        expect(buildEntryTitle({ answers: {}, projectExtra, formRef: 'form-1', entryUuid: 'uuid-1' })).toBe('uuid-1');
    });
});

describe('runPool()', () => {
    it('keeps at most concurrency tasks in flight', async () => {
        let active = 0;
        let peak = 0;
        const processed = [];
        async function * source () {
            for (let index = 0; index < 20; index++) {
                yield index;
            }
        }
        await runPool({
            source: source(),
            concurrency: 3,
            worker: async (item) => {
                active++;
                peak = Math.max(peak, active);
                await new Promise((resolve) => setTimeout(resolve, 1));
                processed.push(item);
                active--;
            }
        });
        expect(peak).toBeLessThanOrEqual(3);
        expect(processed).toHaveLength(20);
    });

    it('reads the source lazily instead of materialising it', async () => {
        let yielded = 0;
        async function * source () {
            for (let index = 0; index < 1000; index++) {
                yielded++;
                yield index;
            }
        }
        let release;
        const gate = new Promise((resolve) => {
            release = resolve;
        });
        const run = runPool({ source: source(), concurrency: 2, worker: () => gate });
        await new Promise((resolve) => setTimeout(resolve, 5));
        expect(yielded).toBeLessThanOrEqual(3);
        release();
        await run;
    });
});

describe('createTokenBucket()', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('allows the burst immediately, then paces at the rate', async () => {
        const bucket = createTokenBucket({ rate: 4, burst: 2 });
        await bucket.take();
        await bucket.take();
        expect(bucket.getTokens()).toBe(0);

        let third = false;
        const pending = bucket.take().then(() => {
            third = true;
        });
        await vi.advanceTimersByTimeAsync(200);
        expect(third).toBe(false);
        await vi.advanceTimersByTimeAsync(60);
        await pending;
        expect(third).toBe(true);
    });

    it('honours pause()', async () => {
        const bucket = createTokenBucket({ rate: 100, burst: 100 });
        bucket.pause(1000);
        let done = false;
        const pending = bucket.take().then(() => {
            done = true;
        });
        await vi.advanceTimersByTimeAsync(999);
        expect(done).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        await pending;
        expect(done).toBe(true);
    });
});

describe('upload retries', () => {
    it('retries rate limited uploads and slows the bucket down', async () => {
        const send = vi.fn()
            .mockResolvedValueOnce({ ok: false, status: 429, body: null, retryAfter: '1' })
            .mockResolvedValueOnce(okResponse);
        const bucket = makeBucket(8);
        const result = await uploadWithRetry({ send, bucket, sleep: vi.fn(async () => {}) });
        expect(result.verdict.kind).toBe('ok');
        expect(send).toHaveBeenCalledTimes(2);
        expect(bucket.pause).toHaveBeenCalledWith(1000);
        expect(bucket.setRate).toHaveBeenCalledWith(4);
    });

    it('retries transient server errors', async () => {
        const send = vi.fn()
            .mockResolvedValueOnce({ ok: false, status: 500, body: null, retryAfter: null })
            .mockResolvedValueOnce(okResponse);
        const bucket = makeBucket();
        const result = await uploadWithRetry({ send, bucket, sleep: vi.fn(async () => {}) });
        expect(result.verdict.kind).toBe('ok');
        expect(send).toHaveBeenCalledTimes(2);
    });

    it('gives up after max attempts', async () => {
        const send = vi.fn().mockResolvedValue({ ok: false, status: 500, body: null, retryAfter: null });
        const bucket = makeBucket();
        const result = await uploadWithRetry({ send, bucket, sleep: vi.fn(async () => {}), maxAttempts: 3 });
        expect(send).toHaveBeenCalledTimes(3);
        expect(result.verdict.kind).toBe('transient');
    });

    it('does not retry stopping or validation errors', async () => {
        const stopping = vi.fn().mockResolvedValue({ ok: false, status: 200, body: { errors: [{ code: 'ec5_70' }] }, retryAfter: null });
        const validation = vi.fn().mockResolvedValue({ ok: false, status: 200, body: { errors: [{ code: 'ec5_102' }] }, retryAfter: null });
        const bucket = makeBucket();
        expect((await uploadWithRetry({ send: stopping, bucket, sleep: vi.fn(async () => {}) })).verdict.kind).toBe('stopping');
        expect((await uploadWithRetry({ send: validation, bucket, sleep: vi.fn(async () => {}) })).verdict.kind).toBe('validation');
        expect(stopping).toHaveBeenCalledTimes(1);
        expect(validation).toHaveBeenCalledTimes(1);
    });

    it('retries dropped connections and then throws', async () => {
        const send = vi.fn().mockRejectedValue(new Error('socket hang up'));
        const bucket = makeBucket();
        await expect(uploadWithRetry({ send, bucket, sleep: vi.fn(async () => {}), maxAttempts: 2 })).rejects.toThrow('after 2 attempts');
        expect(send).toHaveBeenCalledTimes(2);
    });
});

describe('classifyUploadResponse()', () => {
    it.each([
        [{ ok: true, status: 201, body: {}, retryAfter: null }, 'ok'],
        [{ ok: false, status: 429, body: null, retryAfter: null }, 'rate'],
        [{ ok: false, status: 200, body: { errors: [{ code: 'ec5_255' }] }, retryAfter: null }, 'rate'],
        [{ ok: false, status: 200, body: { errors: [{ code: 'ec5_70' }] }, retryAfter: null }, 'stopping'],
        [{ ok: false, status: 401, body: null, retryAfter: null }, 'stopping'],
        [{ ok: false, status: 500, body: null, retryAfter: null }, 'transient'],
        [{ ok: false, status: 200, body: { errors: [{ code: 'ec5_102', source: 'input-1' }] }, retryAfter: null }, 'validation']
    ])('classifies %j as %s', (response, kind) => {
        expect(classifyUploadResponse(response).kind).toBe(kind);
    });
});

describe('options', () => {
    it('derives the default rate from the server limits', () => {
        expect(rateFromEnvironment({ API_EXTERNAL_RATE_LIMIT_UPLOAD_SECONDS: '10', API_EXTERNAL_RATE_LIMIT_UPLOAD_MINUTES: '300' })).toBe(4);
        expect(rateFromEnvironment({ API_EXTERNAL_RATE_LIMIT_UPLOAD_SECONDS: '2', API_EXTERNAL_RATE_LIMIT_UPLOAD_MINUTES: '600' })).toBeCloseTo(1.6);
        expect(rateFromEnvironment({})).toBe(4);
    });

    it('parses retry-after in seconds or as a date', () => {
        expect(parseRetryAfter('2')).toBe(2000);
        expect(parseRetryAfter(null)).toBeNull();
        expect(parseRetryAfter('not a date')).toBeNull();
        expect(parseRetryAfter('Thu, 01 Jan 2026 00:00:10 GMT', new Date('2026-01-01T00:00:00.000Z').getTime())).toBe(10000);
    });

    it('parses the CLI options', () => {
        expect(parseArgs(['--project', 'demo'])).toMatchObject({
            project: 'demo',
            count: 100,
            branches: 1,
            yes: false,
            rate: null
        });
        expect(parseArgs(['--project', 'demo', '--count', '5', '--branches', '0', '--yes', '--rate', '2'])).toMatchObject({
            count: 5,
            branches: 0,
            yes: true,
            rate: 2
        });
        expect(parseArgs(['--help']).help).toBe(true);
        expect(() => parseArgs([])).toThrow('--project is required');
        expect(() => parseArgs(['--project', 'demo', '--count', '0'])).toThrow('--count');
        expect(() => parseArgs(['--project', 'demo', '--nope'])).toThrow('unknown option');
    });
});

describe('main()', () => {
    let workDir;

    beforeEach(async () => {
        workDir = await mkdtemp(join(tmpdir(), 'fake-upload-'));
    });

    afterEach(async () => {
        await rm(workDir, { recursive: true, force: true });
    });

    function makeFetchMock (projectExtra, uploads = []) {
        return vi.fn(async (url, init = {}) => {
            if ((init.method ?? 'GET') === 'GET') {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        meta: {
                            project_extra: projectExtra,
                            project_stats: { structure_last_updated: '2026-01-01 00:00:00' }
                        }
                    })
                };
            }
            const next = uploads.length > 0 ? uploads.shift() : 'ok';
            if (next === 'stop') {
                return {
                    ok: false,
                    status: 200,
                    text: async () => JSON.stringify({ errors: [{ code: 'ec5_70', title: 'Log in' }] }),
                    headers: { get: () => null }
                };
            }
            if (next === 'invalid') {
                return {
                    ok: false,
                    status: 200,
                    text: async () => JSON.stringify({ errors: [{ code: 'ec5_102', source: 'input-text', title: 'Required' }] }),
                    headers: { get: () => null }
                };
            }
            return {
                ok: true,
                status: 201,
                text: async () => JSON.stringify({ data: {} }),
                headers: { get: () => null }
            };
        });
    }

    it('dry runs by default without uploading', async () => {
        const fetchImpl = makeFetchMock(makeProjectExtra());
        const stdout = vi.fn();
        const code = await main(['--project', 'test-project', '--count', '2', '--sample', '1'], { fetchImpl, stdout });
        expect(code).toBe(0);
        expect(fetchImpl).toHaveBeenCalledTimes(1);
        expect(stdout.mock.calls.flat().join('\n')).toContain('DRY RUN');
        expect(stdout.mock.calls.flat().join('\n')).toContain('"type": "entry"');
    });

    it('uploads one entry per request without an Authorization header', async () => {
        const fetchImpl = makeFetchMock(makeProjectExtra());
        const reportPath = join(workDir, 'report.ndjson');
        const code = await main(
            ['--project', 'test-project', '--count', '2', '--branches', '1', '--yes', '--rate', '1000', '--burst', '1000', '--report', reportPath],
            { fetchImpl, stdout: vi.fn() }
        );
        expect(code).toBe(0);
        const posts = fetchImpl.mock.calls.filter(([url, init]) => (init?.method ?? 'GET') === 'POST');
        // 2 roots x (1 entry + 1 branch)
        expect(posts).toHaveLength(4);
        posts.forEach(([url, init]) => {
            expect(url).toContain('/api/upload/test-project');
            expect(init.headers).toEqual({ 'Content-Type': 'application/vnd.api+json' });
            expect(init.headers.Authorization).toBeUndefined();
        });
        const branchPost = posts.find(([url, init]) => JSON.parse(init.body).data.type === 'branch_entry');
        expect(JSON.parse(branchPost[1].body).data.relationships.branch.data.owner_input_ref).toBe('input-branch');

        const report = (await readFile(reportPath, 'utf8')).trim().split('\n').map((line) => JSON.parse(line));
        expect(report).toHaveLength(4);
        expect(report.every((event) => event.event === 'uploaded')).toBe(true);
    });

    it('stops on a stopping error code', async () => {
        const fetchImpl = makeFetchMock(makeProjectExtra(), ['stop']);
        const stderr = vi.fn();
        const code = await main(
            ['--project', 'test-project', '--count', '3', '--concurrency', '1', '--yes', '--rate', '1000', '--burst', '1000', '--report', join(workDir, 'report.ndjson')],
            { fetchImpl, stdout: vi.fn(), stderr }
        );
        expect(code).toBe(1);
        const posts = fetchImpl.mock.calls.filter(([url, init]) => (init?.method ?? 'GET') === 'POST');
        expect(posts).toHaveLength(1);
        expect(stderr.mock.calls.flat().join('\n')).toContain('ec5_70');
    });

    it('records validation errors and keeps going', async () => {
        const fetchImpl = makeFetchMock(makeProjectExtra(), ['invalid']);
        const reportPath = join(workDir, 'report.ndjson');
        const code = await main(
            ['--project', 'test-project', '--count', '2', '--concurrency', '1', '--yes', '--rate', '1000', '--burst', '1000', '--report', reportPath],
            { fetchImpl, stdout: vi.fn() }
        );
        expect(code).toBe(1);
        const posts = fetchImpl.mock.calls.filter(([url, init]) => (init?.method ?? 'GET') === 'POST');
        // root 1: failed parent, branch skipped; root 2: parent + branch
        expect(posts).toHaveLength(3);
        const report = (await readFile(reportPath, 'utf8')).trim().split('\n').map((line) => JSON.parse(line));
        expect(report.map((event) => event.event)).toEqual(['failed', 'uploaded', 'uploaded']);
        expect(report[0].code).toBe('ec5_102');
    });
});
