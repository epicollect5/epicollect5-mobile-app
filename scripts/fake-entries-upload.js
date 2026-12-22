// Generate dummy hierarchy entries for a public Epicollect5 project and
// upload them straight to the server, one entry per request.
//
// This is dev tooling: it lives in scripts/, is never imported by the app and
// is not bundled. It talks to the same endpoints the app uses:
//   GET  /api/project/{slug}  project structure (anonymous, public project)
//   POST /api/upload/{slug}   one entry or branch entry per request
//
// Answer generation mirrors src/services/entry/fake-answer-service.js and the
// upload payload mirrors JSONTransformerService.makeJsonEntry() from
// src/services/utilities/json-transformer-service.js. The parity spec in
// tests/unit/scripts/fake-entries-upload.spec.js keeps the copy honest.
//
// Only the first form (index 0) is targeted, and media questions are always
// left empty: no file is generated or uploaded.
//
// Usage:
//   node scripts/fake-entries-upload.js --project <slug> [options]
//   npm run fake:upload -- --project <slug> [options]
//
// Exit codes: 0 ok, 1 some entries failed or the run stopped, 2 unusable input.

import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';

import RandExp from 'randexp';
import { v4 as uuidv4 } from 'uuid';

export const DEFAULT_SERVER_URL = 'https://five.epicollect.net';
export const DEFAULT_COUNT = 100;
export const DEFAULT_BRANCHES = 1;
export const DEFAULT_CONCURRENCY = 4;
export const DEFAULT_RATE = 4;
export const DEFAULT_BURST = 8;
export const DEFAULT_TIMEOUT_MS = 30000;
export const EPOCH_CREATED_AT = '1970-01-01T12:24:27.000Z';
export const SPREAD_DAYS = 90;
export const EPOCH_EVERY_N = 10;
export const MAX_ATTEMPTS = 5;

// Copy of PARAMETERS.UPLOAD_STOPPING_ERROR_CODES (src/config/index.js): a
// script cannot import src/ (the `@` alias, Rollbar and Capacitor do not
// resolve under plain node), and these are the codes that must stop the run.
export const UPLOAD_STOPPING_ERROR_CODES = [
    'ec5_11',
    'ec5_50',
    'ec5_51',
    'ec5_70',
    'ec5_71',
    'ec5_77',
    'ec5_78',
    'ec5_116',
    'ec5_103',
    'ec5_201',
    'ec5_202',
    'ec5_255',
    'ec5_252'
];

// Same pools of words and symbols as fake-answer-service. The word packages
// are JSON-entry modules, which plain Node ESM cannot import without an import
// attribute: require() loads them the same way Vite does in the app.
const require = createRequire(import.meta.url);
const LANGUAGES = [
    require('an-array-of-spanish-words'),
    require('an-array-of-english-words'),
    require('an-array-of-german-words')
];
const SYMBOLS = ['!', '@', '€', '£', '#', '$', '%', '^', '&', '*', '"', '\'', '\\', '{', ',', '.', '?', '|', '<', '>', '~', '`'];

// Mirrors utils-service.ts random helpers so the parity spec can compare
// values call for call, using an injected random source.
export function getRandomInt (random, max) {
    return Math.floor(random() * max);
}

export function getRandomInRange (random, from, to, fixed) {
    return (random() * (to - from) + from).toFixed(fixed) * 1;
}

export function getRandomLocation (random, lat, long) {
    function normish (mean, range) {
        return ((random() + random() + random() + random() - 2) / 2) * range + mean;
    }
    const x = normish(0, 0.01);
    const y = normish(0, 0.01);
    return {
        longitude: ((x * 0.1) + long).toFixed(6),
        latitude: ((y * 0.1) + lat).toFixed(6),
        accuracy: getRandomInRange(random, 3, 100, 0)
    };
}

// Same truncation as utilsService.trunc(str, len, false).
export function truncate (str, desiredLength) {
    if (typeof str !== 'string') {
        return '';
    }
    return str.length <= desiredLength ? str : str.slice(0, desiredLength);
}

export function mulberry32 (seed) {
    let state = seed >>> 0;
    return function random () {
        state = (state + 0x6D2B79F5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * REGEX ANSWERS (same translation as fake-answer-service)
 */
export function translatePcrePatternForRandExp (pattern) {
    if (typeof pattern !== 'string') {
        return null;
    }
    if (/\(\?(\(|[0-9]|&|P[=>]|C)/.test(pattern) || /\(\?(R|DEFINE)/.test(pattern) || /\(\?\([0-9<]/.test(pattern) || /\(\?\|/.test(pattern) || /\(\*[A-Z]/.test(pattern) || /\\g[{<]/.test(pattern)) {
        return null;
    }
    let flags = '';
    let jsPattern = pattern;
    jsPattern = jsPattern.replace(/\(\?([imsx]+):/g, (match, groupFlags) => {
        flags += groupFlags;
        return '(?:';
    });
    jsPattern = jsPattern.replace(/\(\?([imsx-]+)\)/g, (match, groupFlags) => {
        flags += groupFlags.replace(/-/g, '');
        return '';
    });
    jsPattern = jsPattern.replace(/\(\?P<[^>]+>/g, '(?:');
    jsPattern = jsPattern.replace(/\(\?<([A-Za-z_][A-Za-z0-9_]*)>/g, '(?:');
    jsPattern = jsPattern.replace(/\(\?>/g, '(?:');
    jsPattern = jsPattern.replace(/\{(\d+(?:,\d*)?)\}\+/g, '{$1}');
    jsPattern = jsPattern.replace(/([*+?])\+/g, '$1');
    jsPattern = jsPattern.replace(/\\A/g, '^');
    jsPattern = jsPattern.replace(/\\G/g, '^');
    jsPattern = jsPattern.replace(/\\z/g, '$');
    jsPattern = jsPattern.replace(/\\Z/g, '$');
    jsPattern = jsPattern.replace(/\\K/g, '');
    jsPattern = jsPattern.replace(/\\Q([\s\S]*?)\\E/g, (match, quoted) => quoted.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    jsPattern = jsPattern.replace(/\\Q([\s\S]*)$/, (match, quoted) => quoted.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    jsPattern = jsPattern.replace(/\\h/g, '[ \\t]');
    jsPattern = jsPattern.replace(/\\H/g, '[^ \\t]');
    jsPattern = jsPattern.replace(/\\R/g, '\\n');
    jsPattern = jsPattern.replace(/\\p\{L\}/g, '[A-Za-z]');
    jsPattern = jsPattern.replace(/\\p\{N\}/g, '[0-9]');
    jsPattern = jsPattern.replace(/\[\[:alpha:\]\]/g, '[A-Za-z]');
    jsPattern = jsPattern.replace(/\[\[:digit:\]\]/g, '[0-9]');
    jsPattern = jsPattern.replace(/\[\[:alnum:\]\]/g, '[A-Za-z0-9]');
    jsPattern = jsPattern.replace(/\[\[:space:\]\]/g, '[\\s]');
    if (/\\p\{/.test(jsPattern) || /\\x\{/.test(jsPattern) || /\(\?/.test(jsPattern)) {
        return null;
    }
    const randexpFlags = (flags.indexOf('i') !== -1 ? 'i' : '') + (flags.indexOf('m') !== -1 ? 'm' : '');
    return { jsPattern, flags: randexpFlags };
}

// Builds a validator with the same PCRE2 engine and UTF flag the app uses
// (src/services/validation/regex-service.js). Compiled patterns are cached.
export async function createRegexValidator () {
    const { createPCRE2, FLAGS } = await import('pcre2-wasm');
    const engine = await createPCRE2();
    const compiled = new Map();
    return function validate (pattern, value) {
        let compiledPattern = compiled.get(pattern);
        if (!compiledPattern) {
            compiledPattern = engine.compile(pattern, FLAGS.UTF);
            compiled.set(pattern, compiledPattern);
        }
        return compiledPattern.test(String(value));
    };
}

export async function generateFromRegex (pattern, digitOnly, validate) {
    // without a validator there is no way to know the candidate is accepted
    // by the server, so leave the answer empty like the app does
    if (typeof validate !== 'function') {
        return null;
    }
    const translated = translatePcrePatternForRandExp(pattern);
    if (!translated) {
        return null;
    }
    let randexp;
    try {
        randexp = new RandExp(translated.jsPattern, translated.flags);
    } catch (error) {
        return null;
    }
    if (digitOnly) {
        randexp.defaultRange.subtract(32, 126);
        randexp.defaultRange.add(48, 57);
    } else {
        // remove invalid chars (for epicollect5 validation): <, >, =
        randexp.defaultRange.subtract(60, 62);
    }
    for (let attempt = 0; attempt < 10; attempt++) {
        let candidate;
        try {
            candidate = randexp.gen();
        } catch (error) {
            return null;
        }
        try {
            if (await validate(pattern, candidate)) {
                return candidate;
            }
        } catch (error) {
            return null;
        }
    }
    return null;
}

/**
 * ANSWER GENERATION (mirrors fakeAnswerService.createFakeAnswer, no media)
 */
async function generateTextAnswer (inputDetails, answer, entryIndex, options) {
    if (inputDetails.regex) {
        const generated = await generateFromRegex(inputDetails.regex, false, options.validateRegex);
        answer.answer = generated === null ? '' : generated;
        return;
    }
    const numberOfWords = getRandomInt(options.random, 10);
    let randomPhrase = '';
    for (let index = 0; index < numberOfWords; index++) {
        const language = LANGUAGES[getRandomInt(options.random, LANGUAGES.length)];
        randomPhrase += ' ' + language[getRandomInt(options.random, language.length)];
    }
    randomPhrase += ' ' + SYMBOLS[getRandomInt(options.random, SYMBOLS.length)];
    // sanitise < and > replacing by Unicode (this is here for testing)
    randomPhrase = randomPhrase.replaceAll('>', '\ufe65');
    randomPhrase = randomPhrase.replaceAll('<', '\ufe64');
    answer.answer = (entryIndex + randomPhrase).trim();
}

export async function generateAnswer (inputDetails, entryIndex, options = {}) {
    const random = options.random ?? Math.random;
    const now = options.now ?? (() => new Date());
    const validateRegex = options.validateRegex ?? null;
    const settings = { random, now, validateRegex };
    const answer = { was_jumped: false };
    const randomIntegerInRange = (min, max) => Math.floor((random() * (max - min + 1))) + min;

    switch (inputDetails.type) {
        case 'text':
            await generateTextAnswer(inputDetails, answer, entryIndex, settings);
            // truncate to 255 as per epicollect limits
            answer.answer = truncate(answer.answer, 255);
            break;
        case 'textarea':
            await generateTextAnswer(inputDetails, answer, entryIndex, settings);
            break;
        case 'integer':
        case 'phone':
            if (inputDetails.min && inputDetails.max) {
                answer.answer = randomIntegerInRange(+inputDetails.min, +inputDetails.max);
            } else if (inputDetails.min) {
                answer.answer = randomIntegerInRange(+inputDetails.min, +inputDetails.min + 1000);
            } else if (inputDetails.max) {
                answer.answer = randomIntegerInRange(+inputDetails.max - 1000, +inputDetails.max);
            } else if (inputDetails.regex) {
                // allow to pick only from digits
                const generated = await generateFromRegex(inputDetails.regex, true, validateRegex);
                answer.answer = generated === null ? '' : generated;
            } else {
                answer.answer = Math.floor((random() * 25000) + 1);
            }
            break;
        case 'decimal':
            if (inputDetails.min) {
                answer.answer = inputDetails.min;
            } else if (inputDetails.max) {
                answer.answer = inputDetails.max;
            } else {
                answer.answer = (random() * (10.120 - 0.0200) + 0.0200).toFixed(4);
            }
            break;
        case 'radio':
        case 'dropdown': {
            const possibleAnswers = inputDetails.possible_answers ?? [];
            answer.answer = possibleAnswers.length === 0
                ? ''
                : possibleAnswers[getRandomInt(random, possibleAnswers.length)].answer_ref;
            break;
        }
        case 'checkbox':
        case 'searchsingle':
        case 'searchmultiple': {
            const possibleAnswers = inputDetails.possible_answers ?? [];
            answer.answer = possibleAnswers.length === 0
                ? []
                : [possibleAnswers[getRandomInt(random, possibleAnswers.length)].answer_ref];
            break;
        }
        case 'barcode':
            answer.answer = 'xxxxx-xxxx-xxx'.replace(/[xy]/g, (character) => {
                const r = Math.floor(random() * 16);
                const v = character === 'x' ? r : (r & 0x3 | 0x8);
                return v.toString(16);
            });
            break;
        case 'location': {
            const lat = getRandomInRange(random, -80, 80, 5);
            const long = getRandomInRange(random, -160, 160, 5);
            answer.answer = getRandomLocation(random, lat, long);
            break;
        }
        case 'date':
        case 'time': {
            const date = new Date(now().getTime());
            const daysBack = Math.floor((random() * 365) + 1);
            date.setDate(date.getDate() - daysBack);
            answer.answer = date.toISOString();
            break;
        }
        // no media is generated or uploaded: the answer stays empty on every
        // platform, whatever the project structure asks for
        case 'photo':
        case 'audio':
        case 'video':
            answer.answer = '';
            break;
        default:
            answer.answer = '';
    }
    return answer;
}

// Expand one input list (form, branch or group members) into an answers map.
export async function generateAnswersForInputs (params) {
    const { projectExtra, inputs, group, entryIndex, options } = params;
    const answers = {};
    for (const inputRef of inputs) {
        const inputDetails = projectExtra.inputs?.[inputRef]?.data ?? {};
        answers[inputDetails.ref ?? inputRef] = await generateAnswer(inputDetails, entryIndex, options);
        if (inputDetails.type === 'group') {
            for (const groupInputRef of group?.[inputDetails.ref] ?? []) {
                const groupDetails = projectExtra.inputs?.[groupInputRef]?.data ?? {};
                answers[groupDetails.ref ?? groupInputRef] = await generateAnswer(groupDetails, entryIndex, options);
            }
        }
    }
    return answers;
}

export async function generateAnswersForForm (params) {
    const formStructure = params.projectExtra.forms?.[params.formRef] ?? {};
    return generateAnswersForInputs({
        projectExtra: params.projectExtra,
        inputs: formStructure.inputs ?? [],
        group: formStructure.group ?? {},
        entryIndex: params.entryIndex,
        options: params.options
    });
}

export async function generateAnswersForBranch (params) {
    const formStructure = params.projectExtra.forms?.[params.formRef] ?? {};
    return generateAnswersForInputs({
        projectExtra: params.projectExtra,
        inputs: formStructure.branch?.[params.ownerInputRef] ?? [],
        group: formStructure.group ?? {},
        entryIndex: params.entryIndex,
        options: params.options
    });
}

/**
 * ENTRY PAYLOADS (mirrors JSONTransformerService.makeJsonEntry)
 */
export function makeJsonEntry (entryType, entry, projectVersion) {
    const entryJson = {
        type: entryType,
        id: entry.entry_uuid,
        attributes: { form: { ref: entry.form_ref, type: 'hierarchy' } },
        relationships: {
            parent: entry.parent_entry_uuid
                ? { data: { parent_form_ref: entry.parent_form_ref, parent_entry_uuid: entry.parent_entry_uuid } }
                : {},
            branch: entry.owner_entry_uuid
                ? { data: { owner_input_ref: entry.owner_input_ref, owner_entry_uuid: entry.owner_entry_uuid } }
                : {}
        }
    };
    entryJson[entryType] = {
        entry_uuid: entry.entry_uuid,
        created_at: entry.created_at,
        device_id: '',
        platform: 'WEB',
        title: entry.title,
        answers: entry.answers,
        project_version: projectVersion
    };
    return entryJson;
}

function parseAnswerForTitle (inputDetails, answer) {
    switch (inputDetails.type) {
        case 'radio':
        case 'dropdown': {
            const match = (inputDetails.possible_answers ?? []).find((possible) => possible.answer_ref === answer);
            return match ? match.answer : answer;
        }
        case 'checkbox':
        case 'searchsingle':
        case 'searchmultiple': {
            if (!Array.isArray(answer)) {
                return '';
            }
            return answer
                .map((answerRef) => (inputDetails.possible_answers ?? []).find((possible) => possible.answer_ref === answerRef)?.answer)
                .filter(Boolean)
                .join(', ');
        }
        case 'photo':
        case 'audio':
        case 'video':
            return answer ? 'file' : '';
        case 'branch':
            return '';
        default:
            return answer === null || answer === undefined ? '' : String(answer).trim();
    }
}

export function buildEntryTitle (params) {
    const { answers, projectExtra, formRef, entryUuid } = params;
    const formStructure = projectExtra.forms?.[formRef] ?? {};
    const inputRefs = params.isBranch
        ? formStructure.branch?.[params.ownerInputRef] ?? []
        : formStructure.inputs ?? [];
    const group = formStructure.group ?? {};
    const titles = [];

    function collect (inputRef) {
        const inputDetails = projectExtra.inputs?.[inputRef]?.data ?? {};
        const entryAnswer = answers[inputDetails.ref ?? inputRef];
        if (!entryAnswer || entryAnswer.was_jumped === true) {
            return;
        }
        if (inputDetails.type === 'group') {
            for (const groupInputRef of group[inputDetails.ref] ?? []) {
                collect(groupInputRef);
            }
            return;
        }
        if (inputDetails.type === 'readme' || !inputDetails.is_title) {
            return;
        }
        const title = parseAnswerForTitle(inputDetails, entryAnswer.answer);
        if (title !== '') {
            titles.push(title);
        }
    }

    for (const inputRef of inputRefs) {
        collect(inputRef);
    }
    return titles.length > 0 ? titles.join(' ') : entryUuid;
}

// Spread created_at over the last 90 days, epoch every Nth entry, like the
// app's fake flow does so date filters can be exercised.
export function getEntryCreatedAt (index, total, options = {}) {
    if (index % EPOCH_EVERY_N === 0) {
        return EPOCH_CREATED_AT;
    }
    const now = options.now ?? (() => new Date());
    const denominator = Math.max(total - 1, 1);
    const dayOffset = ((index - 1) / denominator) * SPREAD_DAYS;
    const date = new Date(now().getTime() - dayOffset * 24 * 60 * 60 * 1000);
    return date.toISOString();
}

// One hierarchy root at a time, so a 10K run keeps a flat memory profile:
// callers upload what the generator yields before advancing it.
export async function * generateRoots (params) {
    const { projectExtra, formRef, count, branchCount, options } = params;
    const formStructure = projectExtra.forms?.[formRef] ?? {};
    const branchOwners = Object.keys(formStructure.branch ?? {});

    for (let index = 1; index <= count; index++) {
        if (params.shouldStop?.()) {
            return;
        }
        const createdAt = getEntryCreatedAt(index, count, options);
        const entryUuid = uuidv4();
        const answers = await generateAnswersForForm({
            projectExtra,
            formRef,
            entryIndex: index,
            options
        });
        const entry = {
            entry_uuid: entryUuid,
            form_ref: formRef,
            created_at: createdAt,
            title: buildEntryTitle({ answers, projectExtra, formRef, entryUuid }),
            answers
        };

        const branches = [];
        for (const ownerInputRef of branchOwners) {
            for (let branchIndex = 1; branchIndex <= branchCount; branchIndex++) {
                const branchUuid = uuidv4();
                const branchAnswers = await generateAnswersForBranch({
                    projectExtra,
                    formRef,
                    ownerInputRef,
                    entryIndex: index,
                    options
                });
                branches.push({
                    entry_uuid: branchUuid,
                    form_ref: formRef,
                    owner_input_ref: ownerInputRef,
                    owner_entry_uuid: entryUuid,
                    created_at: createdAt,
                    title: buildEntryTitle({
                        answers: branchAnswers,
                        projectExtra,
                        formRef,
                        entryUuid: branchUuid,
                        isBranch: true,
                        ownerInputRef
                    }),
                    answers: branchAnswers
                });
            }
        }

        yield { index, entry, branches };
    }
}

/**
 * RATE LIMITING
 */
export function createTokenBucket (params = {}) {
    let rate = params.rate ?? DEFAULT_RATE;
    const burst = params.burst ?? DEFAULT_BURST;
    const now = params.now ?? (() => Date.now());
    const sleep = params.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    let tokens = burst;
    let last = now();
    let pausedUntil = 0;

    function refill () {
        const current = now();
        if (current <= last) {
            return;
        }
        tokens = Math.min(burst, tokens + ((current - last) / 1000) * rate);
        last = current;
    }

    return {
        async take () {
            for (;;) {
                refill();
                const current = now();
                if (current < pausedUntil) {
                    await sleep(pausedUntil - current);
                    continue;
                }
                if (tokens >= 1) {
                    tokens -= 1;
                    return;
                }
                await sleep(((1 - tokens) / rate) * 1000);
            }
        },
        pause (ms) {
            pausedUntil = Math.max(pausedUntil, now() + ms);
        },
        setRate (value) {
            refill();
            rate = value;
        },
        getRate () {
            return rate;
        },
        getTokens () {
            refill();
            return tokens;
        }
    };
}

// Default rate: 80% of the tighter server bound. The two env values are read
// as requests-per-second (10) and requests-per-minute (300), so the minute
// bound wins at 5/s -> 4/s.
export function rateFromEnvironment (env = process.env) {
    const perSecond = Number(env.API_EXTERNAL_RATE_LIMIT_UPLOAD_SECONDS);
    const perMinute = Number(env.API_EXTERNAL_RATE_LIMIT_UPLOAD_MINUTES);
    if (!Number.isFinite(perSecond) || !Number.isFinite(perMinute) || perSecond <= 0 || perMinute <= 0) {
        return DEFAULT_RATE;
    }
    return Math.max(1, Math.min(perSecond, perMinute / 60) * 0.8);
}

export function getBackoffMs (attempt) {
    return Math.min(30000, 1000 * Math.pow(2, attempt - 1));
}

export function parseRetryAfter (value, now = Date.now()) {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    if (/^\d+$/.test(String(value))) {
        return Number(value) * 1000;
    }
    const date = Date.parse(value);
    return Number.isNaN(date) ? null : Math.max(0, date - now);
}

/**
 * HTTP
 */
export async function fetchProject (params) {
    const fetchImpl = params.fetchImpl ?? fetch;
    const server = params.server.replace(/\/+$/, '');
    const url = server + '/api/project/' + encodeURIComponent(params.slug);
    const response = await fetchImpl(url, {
        method: 'GET',
        headers: { Accept: 'application/vnd.api+json' },
        signal: AbortSignal.timeout(params.timeoutMs ?? DEFAULT_TIMEOUT_MS)
    });
    if (!response.ok) {
        throw new Error('project request failed: HTTP ' + response.status + ' for ' + url);
    }
    const body = await response.json();
    const projectExtra = body?.meta?.project_extra;
    if (!projectExtra) {
        throw new Error('project response has no meta.project_extra');
    }
    return {
        projectExtra,
        projectVersion: body?.meta?.project_stats?.structure_last_updated ?? '',
        projectName: projectExtra.project?.details?.name ?? params.slug
    };
}

// One entry per request: no Authorization header, public projects need none.
export async function postEntry (params) {
    const fetchImpl = params.fetchImpl ?? fetch;
    const server = params.server.replace(/\/+$/, '');
    const url = server + '/api/upload/' + encodeURIComponent(params.slug);
    const response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/vnd.api+json' },
        body: JSON.stringify({ data: params.payload }),
        signal: AbortSignal.timeout(params.timeoutMs ?? DEFAULT_TIMEOUT_MS)
    });
    let body = null;
    const text = await response.text();
    if (text) {
        try {
            body = JSON.parse(text);
        } catch (error) {
            body = null;
        }
    }
    return {
        status: response.status,
        ok: response.ok,
        body,
        retryAfter: response.headers?.get?.('retry-after') ?? null
    };
}

export function classifyUploadResponse (response) {
    if (response.ok) {
        return { kind: 'ok' };
    }
    const error = response.body?.errors?.[0] ?? null;
    const code = error?.code ?? '';
    if (response.status === 429 || code === 'ec5_255') {
        return { kind: 'rate', code: code || 'http_429' };
    }
    if (UPLOAD_STOPPING_ERROR_CODES.includes(code) || response.status === 401 || response.status === 403) {
        return {
            kind: 'stopping',
            code: code || 'http_' + response.status,
            title: error?.title ?? ''
        };
    }
    if (response.status >= 500) {
        return { kind: 'transient', code: code || 'http_' + response.status };
    }
    return {
        kind: 'validation',
        code: code || 'http_' + response.status,
        source: error?.source ?? '',
        title: error?.title ?? ''
    };
}

export async function uploadWithRetry (params) {
    const { send, bucket } = params;
    const sleep = params.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    const maxAttempts = params.maxAttempts ?? MAX_ATTEMPTS;
    const onRateLimited = params.onRateLimited ?? null;
    let attempt = 0;

    for (;;) {
        await bucket.take();
        let response;
        try {
            response = await send();
        } catch (error) {
            attempt++;
            if (attempt >= maxAttempts) {
                throw new Error('upload request failed after ' + attempt + ' attempts: ' + error.message, { cause: error });
            }
            await sleep(getBackoffMs(attempt));
            continue;
        }
        const verdict = classifyUploadResponse(response);
        if (verdict.kind === 'ok' || verdict.kind === 'stopping' || verdict.kind === 'validation') {
            return { response, verdict };
        }
        attempt++;
        if (attempt >= maxAttempts) {
            return { response, verdict };
        }
        if (verdict.kind === 'rate') {
            const retryAfterMs = parseRetryAfter(response.retryAfter);
            bucket.pause(retryAfterMs ?? getBackoffMs(attempt));
            bucket.setRate(Math.max(1, bucket.getRate() / 2));
            if (onRateLimited) {
                onRateLimited({ attempt, retryAfterMs });
            }
        } else {
            await sleep(getBackoffMs(attempt));
        }
    }
}

/**
 * BOUNDED CONCURRENCY
 */
// Reads the source lazily and keeps at most `concurrency` tasks in flight, so
// memory does not grow with the number of roots.
export async function runPool (params) {
    const { source, concurrency } = params;
    const worker = params.worker;
    const inFlight = new Set();
    for await (const item of source) {
        while (inFlight.size >= concurrency) {
            await Promise.race(inFlight);
        }
        const task = Promise.resolve()
            .then(() => worker(item))
            .finally(() => inFlight.delete(task));
        inFlight.add(task);
    }
    await Promise.allSettled(inFlight);
}

/**
 * REPORT (NDJSON, appended as events happen: never held in memory)
 */
export async function openReport (path) {
    await mkdir(dirname(resolve(path)), { recursive: true });
    const stream = createWriteStream(path, { flags: 'a' });
    return {
        path,
        async write (event) {
            if (!stream.write(JSON.stringify(event) + '\n')) {
                await once(stream, 'drain');
            }
        },
        async close () {
            stream.end();
            await once(stream, 'finish');
        }
    };
}

export function defaultReportPath (date = new Date()) {
    return 'fake-upload-report-' + date.toISOString().replace(/[:.]/g, '-') + '.ndjson';
}

/**
 * CLI
 */
export function usage () {
    return [
        'Usage: node scripts/fake-entries-upload.js --project <slug> [options]',
        '',
        'Generates dummy hierarchy entries for form index 0 of a public project',
        'and uploads them one entry per request. Media questions stay empty.',
        '',
        '  --project <slug>   target project (required)',
        '  --count <n>        entries to create (default ' + DEFAULT_COUNT + ')',
        '  --branches <n>     branch entries per branch question (default ' + DEFAULT_BRANCHES + ', 0 disables)',
        '  --server <url>     default ' + DEFAULT_SERVER_URL,
        '  --concurrency <n>  requests in flight (default ' + DEFAULT_CONCURRENCY + ')',
        '  --rate <n>         sustained requests per second (default ' + DEFAULT_RATE + ', or 80% of the server limits)',
        '  --burst <n>        token bucket burst (default ' + DEFAULT_BURST + ')',
        '  --seed <n>         deterministic answers and timestamps',
        '  --yes              actually upload (default is a dry run)',
        '  --sample <n>       payloads printed in a dry run (default 3)',
        '  --report <path>    NDJSON report path (default fake-upload-report-<timestamp>.ndjson)',
        '  --verbose          log every retry',
        '  --help             this text',
        '',
        'Credentials are not needed: project download and upload are anonymous on',
        'public projects.',
        '',
        'Exit codes: 0 ok, 1 some entries failed or the run stopped, 2 unusable input.'
    ].join('\n');
}

function readValue (argv, index, name) {
    const value = argv[index];
    if (value === undefined) {
        throw new Error(name + ' expects a value');
    }
    return value;
}

function toInteger (name, value, min) {
    const number = Number(value);
    if (!Number.isInteger(number) || number < min) {
        throw new Error(name + ' expects an integer >= ' + min);
    }
    return number;
}

export function parseArgs (argv) {
    const options = {
        project: null,
        count: DEFAULT_COUNT,
        branches: DEFAULT_BRANCHES,
        server: DEFAULT_SERVER_URL,
        concurrency: DEFAULT_CONCURRENCY,
        rate: null,
        burst: DEFAULT_BURST,
        seed: null,
        yes: false,
        sample: 3,
        report: null,
        verbose: false,
        help: false
    };

    for (let index = 0; index < argv.length; index++) {
        const arg = argv[index];
        switch (arg) {
            case '--project':
                options.project = readValue(argv, ++index, arg);
                break;
            case '--count':
                options.count = toInteger(arg, readValue(argv, ++index, arg), 1);
                break;
            case '--branches':
                options.branches = toInteger(arg, readValue(argv, ++index, arg), 0);
                break;
            case '--server':
                options.server = readValue(argv, ++index, arg).replace(/\/+$/, '');
                if (!/^https?:\/\//.test(options.server)) {
                    throw new Error('--server expects an http(s) URL');
                }
                break;
            case '--concurrency':
                options.concurrency = toInteger(arg, readValue(argv, ++index, arg), 1);
                break;
            case '--rate':
                options.rate = Number(readValue(argv, ++index, arg));
                if (!Number.isFinite(options.rate) || options.rate <= 0) {
                    throw new Error('--rate expects a positive number');
                }
                break;
            case '--burst':
                options.burst = toInteger(arg, readValue(argv, ++index, arg), 1);
                break;
            case '--seed':
                options.seed = toInteger(arg, readValue(argv, ++index, arg), 0);
                break;
            case '--sample':
                options.sample = toInteger(arg, readValue(argv, ++index, arg), 0);
                break;
            case '--report':
                options.report = readValue(argv, ++index, arg);
                break;
            case '--yes':
                options.yes = true;
                break;
            case '--verbose':
                options.verbose = true;
                break;
            case '--help':
            case '-h':
                options.help = true;
                break;
            default:
                throw new Error('unknown option ' + arg);
        }
    }

    if (!options.help && !options.project) {
        throw new Error('--project is required');
    }
    return options;
}

function collectInputRefs (projectExtra, formRef) {
    const formStructure = projectExtra.forms?.[formRef] ?? {};
    const refs = [...(formStructure.inputs ?? [])];
    for (const branchInputs of Object.values(formStructure.branch ?? {})) {
        refs.push(...branchInputs);
    }
    for (const groupInputs of Object.values(formStructure.group ?? {})) {
        refs.push(...groupInputs);
    }
    return refs;
}

function hasRegexInputs (projectExtra, formRef) {
    return collectInputRefs(projectExtra, formRef)
        .some((inputRef) => projectExtra.inputs?.[inputRef]?.data?.regex);
}

function formatDuration (seconds) {
    if (seconds < 60) {
        return Math.ceil(seconds) + 's';
    }
    return Math.ceil(seconds / 60) + ' min';
}

export async function main (argv = process.argv.slice(2), deps = {}) {
    const options = parseArgs(argv);
    const stdout = deps.stdout ?? ((line) => console.log(line));
    const stderr = deps.stderr ?? ((line) => console.error(line));
    const sleep = deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));

    if (options.help) {
        stdout(usage());
        return 0;
    }

    const fetchImpl = deps.fetchImpl ?? fetch;
    const project = await fetchProject({
        server: options.server,
        slug: options.project,
        fetchImpl
    });
    const projectExtra = project.projectExtra;
    const formRef = projectExtra.project?.forms?.[0];
    if (!formRef) {
        throw new Error('project "' + options.project + '" has no forms');
    }
    const formStructure = projectExtra.forms?.[formRef] ?? {};
    const formName = formStructure.details?.name ?? formRef;
    const inputCount = (formStructure.inputs ?? []).length;
    const branchOwners = Object.keys(formStructure.branch ?? {});
    const requestsPerEntry = 1 + branchOwners.length * options.branches;
    const totalRequests = options.count * requestsPerEntry;
    const rate = options.rate ?? rateFromEnvironment();
    const random = options.seed === null ? Math.random : mulberry32(options.seed);

    stdout('fake-entries-upload');
    stdout('  server:  ' + options.server);
    stdout('  project: ' + project.projectName + ' (' + options.project + ')');
    stdout('  form:    ' + formName + ' (index 0, ' + inputCount + ' inputs)');
    stdout('  entries: ' + options.count + ' x ' + requestsPerEntry + ' request(s) = ' + totalRequests + ' requests');
    stdout('  rate:    ' + rate + '/s (burst ' + options.burst + ') -> ~' + formatDuration(totalRequests / rate));

    const optionsForGenerator = {
        random,
        now: () => new Date(),
        validateRegex: null
    };
    if (hasRegexInputs(projectExtra, formRef)) {
        try {
            optionsForGenerator.validateRegex = await createRegexValidator();
        } catch (error) {
            stdout('  warning: PCRE2 engine unavailable, regex answers will be left empty (' + error.message + ')');
        }
    }

    if (!options.yes) {
        stdout('  DRY RUN: nothing uploaded, pass --yes to upload');
        stdout('');
        const samples = generateRoots({
            projectExtra,
            formRef,
            count: options.sample,
            branchCount: options.branches,
            options: optionsForGenerator
        });
        for await (const root of samples) {
            stdout('--- entry ' + root.index + ' ---');
            stdout(JSON.stringify(makeJsonEntry('entry', root.entry, project.projectVersion), null, 2));
            for (const branch of root.branches) {
                stdout('--- entry ' + root.index + ' branch ' + branch.owner_input_ref + ' ---');
                stdout(JSON.stringify(makeJsonEntry('branch_entry', branch, project.projectVersion), null, 2));
            }
        }
        if (options.sample === 0) {
            stdout('(no samples printed, --sample 0)');
        }
        return 0;
    }

    const state = { stopped: null };
    const summary = {
        uploaded: 0,
        failed: 0,
        skipped: 0,
        branches: 0,
        requests: 0
    };
    const bucket = createTokenBucket({ rate, burst: options.burst, sleep });
    const report = await openReport(options.report ?? defaultReportPath());
    const startedAt = Date.now();

    function logProgress () {
        const done = summary.uploaded + summary.failed;
        if (done === 0 || done % 100 !== 0) {
            return;
        }
        const elapsed = Math.max((Date.now() - startedAt) / 1000, 0.001);
        stdout(
            '  ' + done + ' done (' + summary.uploaded + ' uploaded, ' + summary.failed + ' failed, '
            + summary.skipped + ' skipped) ' + elapsed.toFixed(1) + 's '
            + (done / elapsed).toFixed(1) + '/s heap '
            + Math.round(process.memoryUsage().heapUsed / 1024 / 1024) + ' MB'
        );
    }

    async function uploadOne (kind, entry, rootIndex) {
        const payload = makeJsonEntry(kind, entry, project.projectVersion);
        let outcome;
        try {
            outcome = await uploadWithRetry({
                send: () => postEntry({
                    server: options.server,
                    slug: options.project,
                    payload,
                    fetchImpl
                }),
                bucket,
                sleep,
                onRateLimited: ({ attempt }) => {
                    if (options.verbose) {
                        stderr('  rate limited, backing off (attempt ' + attempt + ', rate ' + bucket.getRate() + '/s)');
                    }
                }
            });
        } catch (error) {
            state.stopped = { code: 'network', title: error.message };
            summary.failed++;
            await report.write({
                event: 'failed',
                kind,
                index: rootIndex,
                uuid: entry.entry_uuid,
                formRef,
                code: 'network',
                title: error.message
            });
            return false;
        }
        summary.requests++;
        const verdict = outcome.verdict;
        if (verdict.kind === 'ok') {
            summary.uploaded++;
            if (kind === 'branch_entry') {
                summary.branches++;
            }
            await report.write({
                event: 'uploaded',
                kind,
                index: rootIndex,
                uuid: entry.entry_uuid,
                formRef
            });
            logProgress();
            return true;
        }
        if (verdict.kind === 'stopping') {
            state.stopped = verdict;
            await report.write({
                event: 'stopped',
                kind,
                index: rootIndex,
                uuid: entry.entry_uuid,
                formRef,
                code: verdict.code,
                title: verdict.title
            });
            return false;
        }
        summary.failed++;
        await report.write({
            event: 'failed',
            kind,
            index: rootIndex,
            uuid: entry.entry_uuid,
            formRef,
            code: verdict.code,
            source: verdict.source,
            title: verdict.title
        });
        logProgress();
        return false;
    }

    const roots = generateRoots({
        projectExtra,
        formRef,
        count: options.count,
        branchCount: options.branches,
        options: optionsForGenerator,
        shouldStop: () => state.stopped !== null
    });

    await runPool({
        source: roots,
        concurrency: options.concurrency,
        worker: async (root) => {
            if (state.stopped) {
                summary.skipped += requestsPerEntry;
                return;
            }
            const parentOk = await uploadOne('entry', root.entry, root.index);
            for (const branch of root.branches) {
                if (!parentOk || state.stopped) {
                    summary.skipped++;
                    continue;
                }
                await uploadOne('branch_entry', branch, root.index);
            }
        }
    });

    await report.close();
    const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
    stdout('');
    stdout(
        'done in ' + elapsed + 's: ' + summary.uploaded + ' uploaded (' + summary.branches + ' branches), '
        + summary.failed + ' failed, ' + summary.skipped + ' skipped'
    );
    stdout('report: ' + report.path);

    if (state.stopped) {
        stderr('run stopped: ' + state.stopped.code + (state.stopped.title ? ' - ' + state.stopped.title : ''));
        return 1;
    }
    return summary.failed > 0 ? 1 : 0;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
    main()
        .then((code) => {
            process.exitCode = code;
        })
        .catch((error) => {
            console.error('fake-entries-upload: ' + error.message);
            process.exitCode = 2;
        });
}
