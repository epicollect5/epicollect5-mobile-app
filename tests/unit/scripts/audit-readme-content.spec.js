import { describe, expect, it } from 'vitest';
// scripts/ is outside src/, so the `@` alias does not reach it.
import {
    auditRecords,
    newHtmlDecode,
    oldHtmlDecode,
    scanActiveContent,
    toCsv,
    toRecords
} from '../../../scripts/audit-readme-content.js';

const HEADER = 'project_ref,project_slug,input_ref,input_type,question,structure_last_updated';

const record = (overrides = {}) => ({
    project_ref: 'water12',
    project_slug: 'water-quality',
    input_ref: 'input_1',
    input_type: 'readme',
    question: '&lt;p&gt;guide&lt;/p&gt;',
    structure_last_updated: '2026-09-14',
    ...overrides
});

describe('oldHtmlDecode (pre-fix harness, kept for the audit diff)', () => {
    it('decodes entity-encoded markup from the first text node', () => {
        expect(oldHtmlDecode('&lt;p&gt;guide&lt;/p&gt;')).toBe('<p>guide</p>');
    });

    it('removes bare script tags only, leaving event handlers live', () => {
        const decoded = oldHtmlDecode('&lt;p&gt;ok&lt;/p&gt;&lt;img src=x onerror=alert(1)&gt;');
        expect(decoded).toContain('onerror="alert(1)"');
    });

    it('returns empty output when the first node is an element', () => {
        //mixed content: the old harness lost everything
        expect(oldHtmlDecode('<b>bold</b>')).toBe('');
    });
});

describe('newHtmlDecode (current harness)', () => {
    it('decodes the whole content, not only the first node', () => {
        const decoded = newHtmlDecode('&lt;p&gt;first&lt;/p&gt;&lt;p&gt;second&lt;/p&gt;');
        expect(decoded).toContain('<p>first</p>');
        expect(decoded).toContain('<p>second</p>');
    });

    it('strips event handlers and javascript: urls', () => {
        expect(newHtmlDecode('&lt;img src=x onerror=alert(1)&gt;')).not.toContain('onerror');
        expect(newHtmlDecode('&lt;a href="javascript:alert(1)"&gt;x&lt;/a&gt;')).not.toContain('javascript:');
    });

    it('keeps normal formatting html', () => {
        expect(newHtmlDecode('&lt;h1&gt;Title&lt;/h1&gt;&lt;ul&gt;&lt;li&gt;a&lt;/li&gt;&lt;/ul&gt;'))
            .toContain('<h1>Title</h1>');
    });
});

describe('scanActiveContent()', () => {
    it('flags handlers, scripts, iframes and javascript: urls on the decoded value', () => {
        expect(scanActiveContent('&lt;img src=x onerror=alert(1)&gt;')).toEqual(['event-handler']);
        expect(scanActiveContent('&lt;script&gt;alert(1)&lt;/script&gt;')).toEqual(['script-tag']);
        expect(scanActiveContent('&lt;iframe src="https://x"&gt;&lt;/iframe&gt;')).toEqual(['iframe']);
        expect(scanActiveContent('&lt;a href="javascript:alert(1)"&gt;x&lt;/a&gt;')).toEqual(['javascript-url']);
    });

    it('does not flag plain formatting', () => {
        expect(scanActiveContent('&lt;p&gt;&lt;strong&gt;hi&lt;/strong&gt;&lt;/p&gt;')).toEqual([]);
    });
});

describe('auditRecords()', () => {
    it('marks clean rows ok and keeps both outputs identical', () => {
        const [result] = auditRecords([record()]);
        expect(result.status).toBe('ok');
        expect(result.old_output).toBe(result.new_output);
        expect(result.findings).toBe('');
    });

    it('flags rows whose stored value decodes to active content', () => {
        const [result] = auditRecords([record({ question: '&lt;img src=x onerror=alert(1)&gt;' })]);
        expect(result.status).toBe('active-content');
        expect(result.findings).toBe('event-handler');
        //the report records what the OLD harness would have rendered: live
        expect(result.old_output).toContain('onerror');
        //and what the app renders now: inert
        expect(result.new_output).not.toContain('onerror');
    });

    it('marks rendering-only changes as diff with an old-drop finding', () => {
        //raw element first: the old harness returned empty output for this
        const [result] = auditRecords([record({ question: '<b>bold</b>&lt;p&gt;text&lt;/p&gt;' })]);
        expect(result.status).toBe('diff');
        expect(result.findings).toBe('old-drop');
        expect(result.old_output).toBe('');
        expect(result.new_output).toContain('bold');
    });

    it('skips rows with an empty question', () => {
        expect(auditRecords([record({ question: '' })])).toEqual([]);
    });
});

describe('toRecords()', () => {
    it('parses an RFC 4180 export with commas, quotes and newlines in the question', () => {
        const csv = HEADER + '\n"water12","water-quality","input_1","readme","a, ""b"" and\nc","2026-09-14"\n';
        const records = toRecords(csv);
        expect(records).toHaveLength(1);
        expect(records[0].question).toBe('a, "b" and\nc');
    });

    it('unwraps the raw SQL export: one quoted JSON object per row under row_json', () => {
        const csv = '"row_json"\n'
            + '"{""input_ref"": ""input_1"", ""input_type"": ""readme"", ""project_ref"": ""water12"",'
            + ' ""project_slug"": ""water-quality"", ""readme_content"": ""&lt;p&gt;guide&lt;/p&gt;"",'
            + ' ""structure_last_updated"": ""2026-09-14""}"\n';
        const records = toRecords(csv);
        expect(records).toHaveLength(1);
        expect(records[0].question).toBe('&lt;p&gt;guide&lt;/p&gt;');
        expect(records[0].project_slug).toBe('water-quality');
    });

    it('parses a JSON array export with the readme_content key', () => {
        const json = JSON.stringify([{
            input_ref: 'input_1',
            input_type: 'readme',
            project_ref: 'water12',
            project_slug: 'water-quality',
            readme_content: '&lt;p&gt;guide&lt;/p&gt;',
            structure_last_updated: '2026-09-14'
        }]);
        const records = toRecords(json);
        expect(records).toHaveLength(1);
        expect(records[0].question).toBe('&lt;p&gt;guide&lt;/p&gt;');
    });

    it('parses JSONL, one object per line', () => {
        const jsonl = '{"project_slug":"a","readme_content":"&lt;p&gt;one&lt;/p&gt;"}\n'
            + '{"project_slug":"b","readme_content":"&lt;p&gt;two&lt;/p&gt;"}\n';
        const records = toRecords(jsonl);
        expect(records).toHaveLength(2);
        expect(records[1].question).toBe('&lt;p&gt;two&lt;/p&gt;');
    });

    it('refuses a JSON export without a question value', () => {
        expect(() => toRecords('[{"project_slug":"a"}]')).toThrow(/readme_content/);
    });

    it('refuses a truncated or over-split row', () => {
        const csv = HEADER + '\nwater12,water-quality\n';
        expect(() => toRecords(csv)).toThrow(/truncated/);
        const split = HEADER + '\nwater12,water-quality,input_1,readme,"a,b",v1,extra\n';
        expect(() => toRecords(split)).toThrow(/RFC 4180/);
    });

    it('refuses a header without the question column', () => {
        expect(() => toRecords('project_ref,project_slug\na,b\n')).toThrow(/question/);
    });
});

describe('toCsv()', () => {
    it('quotes fields containing commas, quotes and newlines so they round-trip', () => {
        const [result] = auditRecords([record({ question: 'a,"b"\nc' })]);
        const parsed = toRecords(toCsv([result]));
        expect(parsed).toHaveLength(1);
        expect(parsed[0].question).toBe('a,"b"\nc');
        expect(parsed[0].status).toBe('ok');
    });
});
