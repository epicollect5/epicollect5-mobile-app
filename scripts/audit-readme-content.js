// Audits every stored README question from a production export against the
// same decode+sanitize harness the app runs before rendering (the new
// htmlDecode in src/services/utilities/utils-service.js), and diffs it
// against the OLD harness (first child node only + script-tag removal), so
// the content the old code silently dropped or rendered executable can be
// found in bulk instead of one rendered page at a time.
//
// Input format is documented in scripts/readme-export.prompt.md: one row per
// README input, RFC 4180 quoted, question values byte-exact as stored.
//
// Usage:
//   node scripts/audit-readme-content.js <export.csv|export.json> [options]
//
// Input is either the RFC 4180 CSV documented in
// scripts/readme-export.prompt.md, or the same rows as JSON: an array of
// objects or one JSON object per line (JSONL), with the question value under
// "readme_content" or "question".
//
//     --out <path>          write the full per-row report as CSV
//     --json                print one JSON object per row instead of a summary
//     --project <ref|slug>  audit a single project
//     --help                this text
//
// Exit codes: 0 no findings, 1 at least one row flagged, 2 unusable input.
//
// Rows are audited as they stream in: a production export can hold hundreds
// of thousands of READMEs, so neither the parsed CSV nor the per-row outputs
// are ever held in memory - only counters, the per-project totals and the
// flagged rows are retained.
//
// It speaks plain `node`: the app's htmlDecode cannot be imported here (the
// `@` alias, Rollbar and Capacitor do not resolve), so both harnesses are
// reproduced below. If htmlDecode ever changes again, the NEW harness must be
// updated to match it - that is what makes the verdicts match the app.

import { createReadStream, createWriteStream } from 'node:fs';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import createDOMPurify from 'dompurify';

//generic RFC 4180 parser, shared with the regex audit
import { parseCsv } from './validate-project-regexes.js';

export const REPORT_COLUMNS = [
    'project_ref',
    'project_slug',
    'input_ref',
    'input_type',
    'question',
    'status',
    'findings',
    'old_output',
    'new_output'
];

const EXPECTED_HEADER = [
    'project_ref',
    'project_slug',
    'input_ref',
    'input_type',
    'question',
    'structure_last_updated'
].join(',');

const usage = () => [
    'Usage: node scripts/audit-readme-content.js <export.csv|export.json> [options]',
    '',
    '  --out <path>          write the full per-row report as CSV',
    '  --json                print one JSON object per row instead of a summary',
    '  --project <ref|slug>  audit a single project',
    '  --help                this text',
    '',
    'Input: the export CSV (header below), the same rows as a JSON array or',
    'JSONL, or a single-column CSV whose "row_json" field holds one JSON row;',
    'the question value may be under "readme_content" or "question".',
    '  ' + EXPECTED_HEADER,
    '',
    'Exit codes: 0 no findings, 1 at least one row flagged, 2 unusable input.'
].join('\n');

//one shared DOM for both harnesses; the audit never renders into a page
const auditDom = new JSDOM('');
const auditDocument = auditDom.window.document;
const DOMPurify = createDOMPurify(auditDom.window);

//the OLD harness, byte-faithful to the pre-fix htmlDecode: first child node
//only, then a bare <script>-tag removal
export function oldHtmlDecode (input) {
    let html = '';
    let div;
    let scripts = '';
    let i;

    div = auditDocument.createElement('div');
    div.innerHTML = input;
    html = div.childNodes.length === 0 ? '' : div.childNodes[0].nodeValue;

    div = auditDocument.createElement('div');
    div.innerHTML = html;
    scripts = div.getElementsByTagName('script');
    i = scripts.length;
    while (i--) {
        scripts[i].parentNode.removeChild(scripts[i]);
    }

    return div.innerHTML;
}

//the NEW harness, byte-faithful to the fixed htmlDecode: whole decoded
//content, then DOMPurify with the README policy (no anchors, no images)
export function newHtmlDecode (input) {
    const div = auditDocument.createElement('div');
    div.innerHTML = input;
    return DOMPurify.sanitize(div.textContent, {
        FORBID_TAGS: ['a', 'img']
    });
}

//decode WITHOUT sanitizing: the active-content scan must see what is actually
//stored, not what survives the harness
export function decodeOnly (input) {
    const div = auditDocument.createElement('div');
    div.innerHTML = input;
    return div.textContent;
}

//active content is scanned on the DECODED value: the stored form is
//entity-encoded, so the raw bytes would hide it
const ACTIVE_CONTENT_PATTERNS = [
    ['event-handler', /\son[a-z]+\s*=/i],
    ['script-tag', /<script\b/i],
    ['iframe', /<iframe\b/i],
    ['object-embed', /<(object|embed)\b/i],
    ['javascript-url', /javascript:/i],
    ['data-html-url', /data:text\/html/i]
];

export function scanActiveContent (storedQuestion) {
    const decoded = decodeOnly(storedQuestion);
    return ACTIVE_CONTENT_PATTERNS
        .filter(([, pattern]) => pattern.test(decoded))
        .map(([name]) => name);
}

//"readme_content" is normalised to "question"; missing metadata fields are
//tolerated (the audit only needs the question value to be byte-exact)
function normalizeEntry (entry, index) {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
        throw new Error('entry ' + (index + 1) + ' is not a JSON object');
    }
    const question = entry.question ?? entry.readme_content;
    if (question === undefined) {
        throw new Error('entry ' + (index + 1) + ' has neither "question" nor "readme_content"');
    }
    return {
        project_ref: entry.project_ref ?? '',
        project_slug: entry.project_slug ?? '',
        input_ref: entry.input_ref ?? '',
        input_type: entry.input_type ?? '',
        question: String(question),
        structure_last_updated: entry.structure_last_updated ?? ''
    };
}

//the server export may arrive as JSON (an array of objects or one object per
//line) instead of CSV
export function jsonToRecords (text) {
    const trimmed = text.trim();
    let parsed;
    try {
        parsed = JSON.parse(trimmed);
    } catch (error) {
        //not one JSON document: try JSONL, reporting the line that is broken
        parsed = trimmed.split('\n').map((line, index) => {
            const lineText = line.trim();
            if (lineText === '') {
                return null;
            }
            try {
                return JSON.parse(lineText);
            } catch (lineError) {
                throw new Error('line ' + (index + 1) + ' is not valid JSON and the file is not a JSON array: ' + lineError.message);
            }
        }).filter((entry) => entry !== null);
        if (parsed.length === 0) {
            throw new Error('no JSON objects found in the export');
        }
    }

    if (!Array.isArray(parsed)) {
        parsed = [parsed];
    }

    return parsed.map((entry, index) => normalizeEntry(entry, index));
}

function isJsonExport (text) {
    const trimmed = text.trimStart();
    return trimmed.startsWith('{') || trimmed.startsWith('[');
}

export function toRecords (text) {
    if (isJsonExport(text)) {
        return jsonToRecords(text);
    }
    const rows = parseCsv(text).filter((row) => !(row.length === 1 && row[0] === ''));
    if (rows.length === 0) {
        throw new Error('the export is empty');
    }

    const header = rows[0].map((name) => {
        const nameLower = name.trim().toLowerCase();
        //the production export names the content column readme_content
        return nameLower === 'readme_content' ? 'question' : nameLower;
    });
    if (header.length === 1 && header[0] === 'row_json') {
        //the raw SQL export shape: one quoted JSON object per row
        return rows.slice(1).map((row, index) => {
            let entry;
            try {
                entry = JSON.parse(row[0]);
            } catch (error) {
                throw new Error('row ' + (index + 2) + ' is not valid JSON: ' + error.message);
            }
            return normalizeEntry(entry, index);
        });
    }
    const duplicate = header.find((name, column) => header.indexOf(name) !== column);
    if (duplicate !== undefined) {
        throw new Error('duplicate column "' + duplicate + '" in the header; expected: ' + EXPECTED_HEADER);
    }
    if (!header.includes('question')) {
        throw new Error('missing "question" column; expected header: ' + EXPECTED_HEADER);
    }

    return rows.slice(1).map((row, index) => {
        if (row.length < header.length) {
            throw new Error(
                'row ' + (index + 2) + ' has ' + row.length + ' of ' + header.length
                + ' fields: the export is truncated'
            );
        }
        if (row.length > header.length) {
            throw new Error(
                'row ' + (index + 2) + ' has ' + row.length + ' fields, the header has ' + header.length
                + ': the export is not RFC 4180 quoted (a field containing a comma or a quote was split)'
            );
        }
        const record = {};
        header.forEach((name, column) => {
            record[name] = row[column] ?? '';
        });
        return record;
    });
}

//status:
//  active-content  the stored value decodes to markup carrying active content
//                  (the old harness rendered this EXECUTABLE in the app)
//  diff            old and new outputs differ without active content: a
//                  rendering change to review by eye (includes the rows where
//                  the old first-node-only decode silently dropped content)
//  ok              byte-identical output
export function classifyRow (record) {
    const oldOutput = oldHtmlDecode(record.question);
    const newOutput = newHtmlDecode(record.question);
    const findings = scanActiveContent(record.question);

    let status = 'ok';
    if (findings.length > 0) {
        status = 'active-content';
    } else if (oldOutput !== newOutput) {
        status = 'diff';
    }

    //the old harness returned empty output for mixed content (its
    //first-node-only read hit an element and lost everything), or a
    //prefix when the first node was text: those rows were rendering
    //less than what the project defines
    const oldLoss = status === 'diff' && oldOutput === '';
    const allFindings = oldLoss ? findings.concat('old-drop') : findings;

    return {
        project_ref: record.project_ref,
        project_slug: record.project_slug,
        input_ref: record.input_ref,
        input_type: record.input_type,
        question: record.question,
        status,
        findings: allFindings.join(','),
        old_output: oldOutput,
        new_output: newOutput
    };
}

export function auditRecords (records) {
    return records
        .filter((record) => record.question !== '')
        .map((record) => classifyRow(record));
}

export function summarise (results) {
    const counts = { ok: 0, diff: 0, 'active-content': 0 };
    const findingCounts = {};
    const projects = new Map();

    results.forEach((result) => {
        counts[result.status] = (counts[result.status] ?? 0) + 1;
        result.findings.split(',').forEach((finding) => {
            if (finding !== '') {
                findingCounts[finding] = (findingCounts[finding] ?? 0) + 1;
            }
        });
        const key = result.project_ref || result.project_slug || '(unknown project)';
        const project = projects.get(key) ?? { project: key, total: 0, flagged: 0 };
        project.total++;
        if (result.status !== 'ok') {
            project.flagged++;
        }
        projects.set(key, project);
    });

    return {
        counts,
        findingCounts,
        projects: [...projects.values()].sort((a, b) => (b.flagged - a.flagged) || a.project.localeCompare(b.project))
    };
}

const escapeField = (value) => {
    const text = value === undefined || value === null ? '' : String(value);
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
};

//chunked RFC 4180 row reader: same rules as the shared parseCsv (quoted
//fields, "" escapes, CR skipped, malformed quoting refused), but rows are
//emitted as they complete so the export never has to fit in memory. Multi-byte
//UTF-8 characters split across chunk boundaries are handled by the decoder.
export class CsvRowReader {
    constructor (onRow) {
        this.onRow = onRow;
        this.decoder = new StringDecoder('utf8');
        this.field = '';
        this.row = [];
        this.inQuotes = false;
        this.closedQuote = false;
        this.rowNumber = 1;
    }

    push (chunk) {
        this.consume(this.decoder.write(chunk));
    }

    end () {
        this.consume(this.decoder.end());
        if (this.inQuotes) {
            throw new Error('malformed CSV at row ' + this.rowNumber + ': input ends inside a quoted field');
        }
        if (this.field !== '' || this.row.length > 0 || this.closedQuote) {
            this.finishRow();
        }
    }

    consume (text) {
        for (let index = 0; index < text.length; index++) {
            const char = text[index];
            if (this.inQuotes) {
                if (char === '"') {
                    if (text[index + 1] === '"') {
                        this.field += '"';
                        index++;
                    } else {
                        this.inQuotes = false;
                        this.closedQuote = true;
                    }
                } else {
                    this.field += char;
                }
                continue;
            }
            if (this.closedQuote && char !== ',' && char !== '\n' && char !== '\r') {
                throw new Error('malformed CSV at row ' + this.rowNumber + ': content after the closing quote of a field');
            }
            if (char === '"') {
                if (this.field !== '') {
                    throw new Error('malformed CSV at row ' + this.rowNumber + ': quote inside an unquoted field');
                }
                this.inQuotes = true;
            } else if (char === ',') {
                this.row.push(this.field);
                this.field = '';
                this.closedQuote = false;
            } else if (char === '\n') {
                this.finishRow();
            } else if (char !== '\r') {
                this.field += char;
            }
        }
    }

    finishRow () {
        this.row.push(this.field);
        this.field = '';
        this.closedQuote = false;
        const row = this.row;
        this.row = [];
        const rowNumber = this.rowNumber;
        this.rowNumber++;
        this.onRow(row, rowNumber);
    }
}

export function toCsv (results) {
    const lines = [REPORT_COLUMNS.join(',')];
    results.forEach((result) => {
        lines.push(REPORT_COLUMNS.map((column) => escapeField(result[column])).join(','));
    });
    return lines.join('\n') + '\n';
}

//outputs can contain control characters: keep one finding on one line
const display = (value) => String(value ?? '')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');

export async function main (argv = process.argv.slice(2)) {
    let file = null;
    let outPath = null;
    let asJson = false;
    let projectFilter = null;

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--help' || arg === '-h') {
            console.log(usage());
            return 0;
        }
        if (arg === '--out') {
            outPath = argv[++i];
        } else if (arg === '--json') {
            asJson = true;
        } else if (arg === '--project') {
            projectFilter = argv[++i];
        } else if (arg.startsWith('--')) {
            throw new Error('unknown option "' + arg + '" (try --help)');
        } else {
            file = arg;
        }
    }

    if (!file) {
        console.error(usage());
        return 2;
    }

    let header = null;
    let audited = 0;
    let flaggedCount = 0;
    const counts = { ok: 0, diff: 0, 'active-content': 0 };
    const findingCounts = {};
    const projects = new Map();
    const MAX_REPORTED = 40;
    const flaggedSample = [];
    const projectMatch = (record) => {
        return record.project_ref === projectFilter || record.project_slug === projectFilter;
    };

    let reportStream = null;
    if (outPath) {
        reportStream = createWriteStream(outPath, 'utf8');
        reportStream.write(REPORT_COLUMNS.join(',') + '\n');
    }

    const accumulate = (result) => {
        audited++;
        counts[result.status] = (counts[result.status] ?? 0) + 1;
        result.findings.split(',').forEach((finding) => {
            if (finding !== '') {
                findingCounts[finding] = (findingCounts[finding] ?? 0) + 1;
            }
        });
        const key = result.project_ref || result.project_slug || '(unknown project)';
        const project = projects.get(key) ?? { project: key, total: 0, flagged: 0 };
        project.total++;
        if (result.status !== 'ok') {
            project.flagged++;
            flaggedCount++;
        }
        projects.set(key, project);
        if (result.status !== 'ok' && flaggedSample.length < MAX_REPORTED) {
            flaggedSample.push(result);
        }
        if (reportStream !== null) {
            reportStream.write(REPORT_COLUMNS.map((column) => escapeField(result[column])).join(',') + '\n');
        }
        if (asJson) {
            console.log(JSON.stringify({
                project_ref: result.project_ref,
                project_slug: result.project_slug,
                input_ref: result.input_ref,
                status: result.status,
                findings: result.findings,
                old_output: result.old_output,
                new_output: result.new_output
            }));
        }
    };

    try {
        await new Promise((resolve, reject) => {
            const reader = new CsvRowReader((row, rowNumber) => {
                if (header === null) {
                    header = row.map((name) => {
                        const nameLower = name.trim().toLowerCase();
                        //the production export names the content column readme_content
                        return nameLower === 'readme_content' ? 'question' : nameLower;
                    });
                    if (header.length === 1 && header[0] === 'row_json') {
                        //the raw SQL export shape: one quoted JSON object per row
                        header.isRowJson = true;
                        return;
                    }
                    const duplicate = header.find((name, column) => header.indexOf(name) !== column);
                    if (duplicate !== undefined) {
                        throw new Error('duplicate column "' + duplicate + '" in the header; expected: ' + EXPECTED_HEADER);
                    }
                    if (!header.includes('question')) {
                        throw new Error('missing "question" column; expected header: ' + EXPECTED_HEADER);
                    }
                    return;
                }
                let record;
                if (header.isRowJson) {
                    let entry;
                    try {
                        entry = JSON.parse(row[0]);
                    } catch (error) {
                        throw new Error('row ' + rowNumber + ' is not valid JSON: ' + error.message);
                    }
                    record = normalizeEntry(entry, rowNumber - 1);
                } else {
                    if (row.length < header.length) {
                        throw new Error('row ' + rowNumber + ' has ' + row.length + ' of ' + header.length
                            + ' fields: the export is truncated');
                    }
                    if (row.length > header.length) {
                        throw new Error('row ' + rowNumber + ' has ' + row.length + ' fields, the header has '
                            + header.length + ': the export is not RFC 4180 quoted (a field containing a comma or a quote was split)');
                    }
                    record = {};
                    header.forEach((name, column) => {
                        record[name] = row[column] ?? '';
                    });
                }
                if (record.question === '') {
                    return;
                }
                if (projectFilter && !projectMatch(record)) {
                    return;
                }
                accumulate(classifyRow(record));
            });

            createReadStream(file)
                .on('data', (chunk) => reader.push(chunk))
                .on('error', reject)
                .on('end', () => {
                    try {
                        reader.end();
                        resolve();
                    } catch (error) {
                        reject(error);
                    }
                });
        });
    } catch (error) {
        if (reportStream !== null) {
            reportStream.end();
        }
        console.error('Cannot audit ' + file + ': ' + error.message);
        return 2;
    }

    if (header === null) {
        console.error('Cannot audit ' + file + ': the export is empty');
        return 2;
    }

    if (reportStream !== null) {
        reportStream.end();
    }

    if (!asJson) {
        console.log('README inputs audited: ' + audited);
        console.log('ok: ' + counts.ok + '  diff: ' + counts.diff + '  active-content: ' + counts['active-content']);
        const findingNames = Object.keys(findingCounts);
        if (findingNames.length > 0) {
            console.log('findings: ' + findingNames
                .map((name) => name + '=' + findingCounts[name])
                .join('  '));
        }
        const flaggedProjects = [...projects.values()]
            .filter((project) => project.flagged > 0)
            .sort((a, b) => (b.flagged - a.flagged) || a.project.localeCompare(b.project));
        if (flaggedProjects.length > 0) {
            console.log('');
            console.log('Projects with flagged READMEs:');
            flaggedProjects.slice(0, 40).forEach((project) => {
                console.log('  ' + project.project + '  ' + project.flagged + '/' + project.total);
            });
            if (flaggedProjects.length > 40) {
                console.log('... ' + (flaggedProjects.length - 40) + ' more (use --out for the full report)');
            }
        }
        if (flaggedSample.length > 0) {
            console.log('');
            flaggedSample.forEach((result) => {
                console.log('[' + result.status + '] ' + (result.project_slug || result.project_ref)
                    + '  ' + result.input_ref
                    + (result.findings ? '  (' + result.findings + ')' : ''));
                console.log('  stored: ' + display(result.question).slice(0, 160));
                if (result.status === 'diff') {
                    console.log('  old:    ' + display(result.old_output).slice(0, 160));
                    console.log('  new:    ' + display(result.new_output).slice(0, 160));
                }
            });
            if (flaggedCount > flaggedSample.length) {
                console.log('... ' + (flaggedCount - flaggedSample.length) + ' more (use --out for the full report)');
            }
        }
    }

    return flaggedCount > 0 ? 1 : 0;
}

const invokedDirectly = process.argv[1] === fileURLToPath(import.meta.url);
if (invokedDirectly) {
    main().then((code) => {
        process.exitCode = code;
    }, (error) => {
        console.error(error);
        process.exitCode = 2;
    });
}
