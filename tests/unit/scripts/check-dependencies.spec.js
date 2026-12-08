import { describe, expect, it, vi } from 'vitest';
// scripts/ is outside src/, so the `@` alias does not reach it.
import {
    columnWidths,
    firstSafeVersion,
    formatAnnotation,
    formatFinding,
    packageJsonLine,
    parseAuditReport,
    resolveVersion,
    runAudit,
    summarize,
    supportsBold,
    transitiveParents
} from '../../../scripts/check-dependencies.js';

// Trimmed copy of a real `npm audit --json --omit=dev` report: two critical
// direct Capacitor packages, a high transitive one behind axios, a moderate
// direct uuid, plus npm's aggregation row for axios (via names follow-redirects
// as a string, so it carries no advisory of its own).
const REPORT = {
    auditReportVersion: 2,
    vulnerabilities: {
        '@capacitor/android': {
            name: '@capacitor/android',
            severity: 'critical',
            isDirect: true,
            via: [
                {
                    source: 1241242,
                    name: '@capacitor/android',
                    title: 'remote content can be loaded at the app origin',
                    url: 'https://github.com/advisories/GHSA-rvm3-566m-v7fv',
                    severity: 'critical',
                    range: '>=8.5.0 <8.5.1'
                }
            ],
            effects: [],
            range: '>=8.5.0 <8.5.1',
            nodes: ['node_modules/@capacitor/android'],
            fixAvailable: true
        },
        '@capacitor/ios': {
            name: '@capacitor/ios',
            severity: 'critical',
            isDirect: true,
            via: [
                {
                    source: 1241241,
                    name: '@capacitor/ios',
                    title: 'remote content can be loaded at the app origin',
                    url: 'https://github.com/advisories/GHSA-rvm3-566m-v7fv',
                    severity: 'critical',
                    range: '>=8.5.0 <8.5.1'
                }
            ],
            effects: [],
            range: '>=8.5.0 <8.5.1',
            nodes: ['node_modules/@capacitor/ios'],
            fixAvailable: true
        },
        'follow-redirects': {
            name: 'follow-redirects',
            severity: 'high',
            isDirect: false,
            via: [
                {
                    source: 1119441,
                    name: 'follow-redirects',
                    title: 'sensitiveHeaders regex escaping can expose credential headers',
                    url: 'https://github.com/advisories/GHSA-8r9p-f939-6h3c',
                    severity: 'high',
                    range: '>=1.16.0 <1.16.1'
                },
                {
                    source: 1242604,
                    name: 'follow-redirects',
                    title: 'array-form headers bypass cross-origin credential stripping',
                    url: 'https://github.com/advisories/GHSA-q3jh-wrc6-jgq8',
                    severity: 'high',
                    range: '>=1.16.0 <=1.16.1'
                }
            ],
            effects: [],
            range: '>=1.16.0 <=1.16.1',
            nodes: ['node_modules/follow-redirects'],
            fixAvailable: true
        },
        uuid: {
            name: 'uuid',
            severity: 'moderate',
            isDirect: true,
            via: [
                {
                    source: 1119441,
                    name: 'uuid',
                    title: 'Missing buffer bounds check in v3/v5/v6 when buf is provided',
                    url: 'https://github.com/advisories/GHSA-w5hq-g745-h8pq',
                    severity: 'moderate',
                    range: '<11.1.1'
                }
            ],
            effects: [],
            range: '<11.1.1',
            nodes: ['node_modules/uuid'],
            fixAvailable: {
                name: 'uuid',
                version: '14.0.3',
                isSemVerMajor: true
            }
        },
        axios: {
            name: 'axios',
            severity: 'high',
            isDirect: true,
            via: ['follow-redirects'],
            effects: [],
            range: '>=1.18.0',
            nodes: ['node_modules/axios'],
            fixAvailable: true
        }
    },
    metadata: {
        vulnerabilities: {
            info: 0,
            low: 0,
            moderate: 1,
            high: 1,
            critical: 2,
            total: 4
        },
        dependencies: {
            prod: 240,
            dev: 643,
            optional: 108,
            peer: 3,
            peerOptional: 0,
            total: 967
        }
    }
};

const LOCK = {
    packages: {
        '': {
            dependencies: {
                axios: '1.21.0'
            }
        },
        'node_modules/axios': {
            version: '1.21.0',
            dependencies: {
                'follow-redirects': '^1.16.0'
            }
        },
        'node_modules/follow-redirects': {
            version: '1.16.0'
        }
    }
};

const findingNamed = (findings, name) => findings.find((finding) => finding.name === name);

describe('parseAuditReport', () => {
    it('orders findings by severity, direct before transitive', () => {
        const { findings } = parseAuditReport(REPORT);

        expect(findings.map((finding) => finding.name)).toEqual([
            '@capacitor/android',
            '@capacitor/ios',
            'follow-redirects',
            'uuid'
        ]);
    });

    it('drops the aggregation row whose via only names another package', () => {
        const { findings } = parseAuditReport(REPORT);

        expect(findingNamed(findings, 'axios')).toBeUndefined();
        expect(findings).toHaveLength(4);
    });

    it('extracts the GHSA id and keeps the advisory range', () => {
        const { findings } = parseAuditReport(REPORT);
        const followRedirects = findingNamed(findings, 'follow-redirects');

        expect(followRedirects.isDirect).toBe(false);
        expect(followRedirects.advisories).toHaveLength(2);
        expect(followRedirects.advisories.map((advisory) => advisory.id)).toEqual([
            'GHSA-8r9p-f939-6h3c',
            'GHSA-q3jh-wrc6-jgq8'
        ]);
        expect(followRedirects.advisories[0].range).toBe('>=1.16.0 <1.16.1');
    });

    it('normalizes true, false and {version} fix shapes', () => {
        const { findings } = parseAuditReport(REPORT);

        expect(findingNamed(findings, '@capacitor/android').fix).toEqual({
            available: true,
            version: null,
            major: false
        });
        expect(findingNamed(findings, 'uuid').fix).toEqual({
            available: true,
            version: '14.0.3',
            major: true
        });
        expect(findingNamed(findings, 'follow-redirects').fix.available).toBe(true);
    });

    it('reports the production dependency count', () => {
        expect(parseAuditReport(REPORT).productionDependencies).toBe(240);
    });

    it('accepts the raw JSON string npm writes', () => {
        expect(parseAuditReport(JSON.stringify(REPORT)).findings).toHaveLength(4);
    });

    it('treats a clean report as no findings', () => {
        const clean = {
            auditReportVersion: 2,
            vulnerabilities: {},
            metadata: {
                vulnerabilities: {
                    total: 0
                },
                dependencies: {
                    prod: 240
                }
            }
        };

        expect(parseAuditReport(clean)).toEqual({
            findings: [],
            productionDependencies: 240
        });
    });

    it('throws on input that is not an audit report', () => {
        expect(() => parseAuditReport('not json')).toThrow();
        expect(() => parseAuditReport({})).toThrow(/no vulnerabilities map/);
        expect(() => parseAuditReport(null)).toThrow(/JSON report/);
    });
});

describe('packageJsonLine', () => {
    const MANIFEST = ['{', '  "dependencies": {', '    "@capacitor/android": "^8.5.0",', '    "uuid": "^8.3.2"', '  }', '}'].join('\n');

    it('returns the 1-based line of a declared dependency', () => {
        expect(packageJsonLine(MANIFEST, '@capacitor/android')).toBe(3);
        expect(packageJsonLine(MANIFEST, 'uuid')).toBe(4);
    });

    it('returns null when the package is not declared', () => {
        expect(packageJsonLine(MANIFEST, 'follow-redirects')).toBeNull();
        expect(packageJsonLine('', 'uuid')).toBeNull();
        expect(packageJsonLine(MANIFEST, '')).toBeNull();
    });

    it('does not treat a substring of another key as a match', () => {
        const manifest = ['{', '  "uuid-v7": "1.0.0"', '}'].join('\n');

        expect(packageJsonLine(manifest, 'uuid')).toBeNull();
    });
});

describe('transitiveParents', () => {
    it('names the package that pulls a transitive dependency in', () => {
        expect(transitiveParents(LOCK, 'follow-redirects')).toEqual(['axios']);
    });

    it('returns nothing for a package no lockfile entry declares', () => {
        expect(transitiveParents(LOCK, 'left-pad')).toEqual([]);
        expect(transitiveParents({}, 'follow-redirects')).toEqual([]);
    });
});

describe('resolveVersion', () => {
    it('falls back to the lockfile when the package is not installed', () => {
        expect(resolveVersion('/nonexistent-root', LOCK, 'follow-redirects')).toBe('1.16.0');
    });

    it('returns null when neither source knows the package', () => {
        expect(resolveVersion('/nonexistent-root', LOCK, 'left-pad')).toBeNull();
    });
});

describe('firstSafeVersion', () => {
    it('reads the first safe version from a plain upper bound', () => {
        expect(firstSafeVersion([{ range: '>=8.5.0 <8.5.1' }])).toBe('8.5.1');
        expect(firstSafeVersion([{ range: '<11.1.1' }])).toBe('11.1.1');
    });

    it('gives up when the bound is inclusive or missing', () => {
        expect(firstSafeVersion([{ range: '>=1.16.0 <=1.16.1' }])).toBeNull();
        expect(firstSafeVersion([{ range: '>=1.18.0' }])).toBeNull();
        expect(firstSafeVersion([])).toBeNull();
    });

    it('gives up when advisories disagree on the bound', () => {
        expect(firstSafeVersion([{ range: '>=1.0.0 <1.2.0' }, { range: '>=1.0.0 <1.3.0' }])).toBeNull();
    });
});

describe('columnWidths', () => {
    it('sizes the columns from the longest cell', () => {
        const { findings } = parseAuditReport(REPORT);
        const contexts = findings.map((finding) => {
            return {
                line: finding.isDirect ? 51 : null,
                version: '8.5.0',
                parents: finding.isDirect ? [] : ['axios']
            };
        });

        expect(columnWidths(findings, contexts)).toEqual({
            severity: 8,
            package: 24,
            location: 9
        });
    });
});

describe('formatFinding', () => {
    const findings = parseAuditReport(REPORT).findings;

    it('aligns a declared dependency as direct, with no package.json reference', () => {
        const android = findingNamed(findings, '@capacitor/android');
        const context = {
            line: 51,
            version: '8.5.0'
        };
        const widths = columnWidths([android], [context]);

        expect(formatFinding(android, context, widths)).toBe(
            '  critical  @capacitor/android@8.5.0  direct  '
            + 'GHSA-rvm3-566m-v7fv: remote content can be loaded at the app origin  (fix: >=8.5.1)'
        );
        expect(formatFinding(android, context, widths)).not.toContain('package.json');
    });

    it('bolds only the severity when asked', () => {
        const android = findingNamed(findings, '@capacitor/android');
        const context = {
            line: 51,
            version: '8.5.0'
        };
        const widths = columnWidths([android], [context]);

        expect(formatFinding(android, context, widths, { bold: true })).toBe(
            '  \u001b[1mcritical\u001b[22m  @capacitor/android@8.5.0  direct  '
            + 'GHSA-rvm3-566m-v7fv: remote content can be loaded at the app origin  (fix: >=8.5.1)'
        );
    });

    it('marks a transitive dependency with its parents', () => {
        const line = formatFinding(findingNamed(findings, 'follow-redirects'), {
            version: '1.16.0',
            parents: ['axios']
        });

        expect(line.startsWith('  high  ')).toBe(true);
        expect(line).toContain('follow-redirects@1.16.0');
        expect(line).toContain('via axios');
        expect(line).toContain('GHSA-8r9p-f939-6h3c: sensitiveHeaders regex escaping');
        expect(line).toContain('(+1 more)');
        expect(line.endsWith('(fix available)')).toBe(true);
    });

    it('calls out a semver-major fix', () => {
        const line = formatFinding(findingNamed(findings, 'uuid'), {
            line: 118,
            version: '8.3.2'
        });

        expect(line).toContain('uuid@8.3.2');
        expect(line).toContain('direct');
        expect(line.endsWith('(fix: 14.0.3, major)')).toBe(true);
    });

    it('says so when there is no fix', () => {
        const line = formatFinding({
            name: 'left-pad',
            severity: 'high',
            isDirect: true,
            advisories: [
                {
                    id: 'GHSA-aaaa-bbbb-cccc',
                    title: 'something bad',
                    range: '<1.3.0',
                    severity: 'high'
                }
            ],
            fix: {
                available: false,
                version: null,
                major: false
            }
        });

        expect(line.endsWith('(no fix)')).toBe(true);
    });
});

describe('supportsBold', () => {
    it('bolds on a terminal', () => {
        expect(supportsBold({ isTTY: true, env: {} })).toBe(true);
    });

    it('stays plain when piped or NO_COLOR is set', () => {
        expect(supportsBold({ isTTY: false, env: {} })).toBe(false);
        expect(supportsBold({ isTTY: true, env: { NO_COLOR: '' } })).toBe(false);
    });

    it('honours FORCE_COLOR', () => {
        expect(supportsBold({ isTTY: false, env: { FORCE_COLOR: '1' } })).toBe(true);
        expect(supportsBold({ isTTY: true, env: { FORCE_COLOR: '0' } })).toBe(false);
    });
});

describe('formatAnnotation', () => {
    const findings = parseAuditReport(REPORT).findings;

    it('pins a declared dependency to its package.json line', () => {
        expect(formatAnnotation(findingNamed(findings, '@capacitor/android'), {
            line: 51,
            version: '8.5.0'
        })).toBe(
            '::warning file=package.json,line=51,title=@capacitor/android@8.5.0 critical GHSA-rvm3-566m-v7fv::'
            + 'remote content can be loaded at the app origin (fix: >=8.5.1)'
        );
    });

    it('omits the file for a transitive dependency', () => {
        const annotation = formatAnnotation(findingNamed(findings, 'follow-redirects'), {
            version: '1.16.0',
            parents: ['axios']
        });

        expect(annotation.startsWith('::warning title=follow-redirects@1.16.0 high GHSA-8r9p-f939-6h3c::')).toBe(true);
    });

    it('escapes percent and strips commas from the title', () => {
        const annotation = formatAnnotation({
            name: 'left-pad',
            severity: 'high',
            isDirect: true,
            advisories: [
                {
                    id: 'GHSA-aaaa-bbbb-cccc',
                    title: '50% of input, dropped',
                    range: '<1.3.0',
                    severity: 'high'
                }
            ],
            fix: {
                available: false,
                version: null,
                major: false
            }
        });

        expect(annotation).not.toContain(',title=left-pad high');
        expect(annotation).toContain('title=left-pad high GHSA-aaaa-bbbb-cccc');
        expect(annotation).toContain('50%25 of input, dropped');
    });
});

describe('summarize', () => {
    it('counts findings by severity, highest first', () => {
        const { findings } = parseAuditReport(REPORT);

        expect(summarize(findings)).toBe('2 critical, 1 high, 1 moderate');
    });

    it('reports a clean tree', () => {
        expect(summarize([])).toBe('no known vulnerabilities');
    });
});

describe('runAudit', () => {
    it('reads the report from stdout when npm exits 1 with findings', () => {
        const execFileSyncImpl = vi.fn(() => {
            const error = new Error('Command failed: npm audit');
            error.stdout = JSON.stringify(REPORT);
            throw error;
        });

        const result = runAudit({ execFileSyncImpl });

        expect(result.available).toBe(true);
        expect(JSON.parse(result.report).metadata.vulnerabilities.total).toBe(4);
        expect(execFileSyncImpl).toHaveBeenCalledWith('npm', ['audit', '--json', '--omit=dev'], expect.any(Object));
    });

    it('reports unavailable when npm writes no report', () => {
        const execFileSyncImpl = vi.fn(() => {
            const error = new Error('Command failed: npm audit');
            error.stderr = 'npm ERR! audit endpoint returned an error\nnpm ERR! A complete log of this run can be found in:';
            throw error;
        });

        const result = runAudit({ execFileSyncImpl });

        expect(result.available).toBe(false);
        expect(result.reason).toContain('audit endpoint returned an error');
    });

    it('reports unavailable when npm writes its {message, error} failure body', () => {
        const execFileSyncImpl = vi.fn(() => {
            const error = new Error('Command failed: npm audit');
            error.stdout = JSON.stringify({
                message: 'request to https://registry.example/-/npm/v1/security/advisories/bulk failed, reason: connect ECONNREFUSED',
                error: {
                    summary: '',
                    detail: ''
                }
            });
            error.stderr = 'npm error audit endpoint returned an error';
            throw error;
        });

        const result = runAudit({ execFileSyncImpl });

        expect(result.available).toBe(false);
        expect(result.reason).toContain('advisories/bulk failed');
    });
});
