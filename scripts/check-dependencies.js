// Warns about known-vulnerable production dependencies after a release build.
// Runs `npm audit --json --omit=dev`, which reads package-lock.json (not
// node_modules, not the ranges in package.json), so the versions checked are the
// ones the bundle actually ships. Dev-only packages are out of scope on purpose:
// Vite only bundles `dependencies`.
//
// Findings print as an aligned table: severity (bold on a terminal), the
// package@resolved-version, `direct` or `via <parent>`, the advisory and the
// fix. Under GitHub Actions the table is replaced by one annotation per finding,
// pinned to its `package.json` line, since a raw log loses column alignment.
// package.json is never written to, so the build stays idempotent and the tree
// clean.
//
// Advisory ids are GHSA: npm's registry feed does not carry CVE aliases.
// The audit is advisory only and never fails the build. An unreachable registry
// is reported as SKIPPED, never as a clean result.
//
// Usage:
//   node scripts/check-dependencies.js
//   node scripts/check-dependencies.js --help
//
// Exit codes: 0 the audit ran (with or without findings), or was unavailable,
//             2 unusable input (missing package-lock.json, unparseable report)

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST = join(ROOT, 'package.json');
const LOCKFILE = join(ROOT, 'package-lock.json');
const SEVERITIES = ['critical', 'high', 'moderate', 'low', 'info'];
const GHSA_ID = /GHSA-[0-9a-z]{4}-[0-9a-z]{4}-[0-9a-z]{4}/i;
const MAX_PARENTS = 3;

export const severityRank = (severity) => {
    const index = SEVERITIES.indexOf(severity);
    return index === -1 ? SEVERITIES.length : index;
};

const advisoryId = (via) => {
    const match = GHSA_ID.exec(String(via.url ?? ''));
    if (match) {
        return match[0];
    }
    if (via.source !== undefined) {
        return String(via.source);
    }
    return 'unknown';
};

const normalizeFix = (fixAvailable) => {
    if (fixAvailable === true) {
        return {
            available: true,
            version: null,
            major: false
        };
    }
    if (fixAvailable && typeof fixAvailable === 'object') {
        return {
            available: true,
            version: fixAvailable.version ? String(fixAvailable.version) : null,
            major: Boolean(fixAvailable.isSemVerMajor)
        };
    }
    return {
        available: false,
        version: null,
        major: false
    };
};

// An entry whose `via` only names other packages is npm's aggregation row for a
// parent of a vulnerable dependency, not an advisory of its own.
const toFinding = (entry) => {
    const advisories = (entry.via ?? [])
        .filter((via) => via && typeof via === 'object')
        .map((via) => {
            return {
                id: advisoryId(via),
                title: String(via.title ?? '').trim(),
                range: String(via.range ?? '').trim(),
                severity: String(via.severity ?? entry.severity ?? 'info')
            };
        })
        .sort((a, b) => severityRank(a.severity) - severityRank(b.severity) || a.id.localeCompare(b.id));
    return {
        name: String(entry.name ?? ''),
        severity: String(entry.severity ?? 'info'),
        isDirect: Boolean(entry.isDirect),
        advisories,
        fix: normalizeFix(entry.fixAvailable)
    };
};

const compareFindings = (a, b) => {
    const bySeverity = severityRank(a.severity) - severityRank(b.severity);
    if (bySeverity !== 0) {
        return bySeverity;
    }
    if (a.isDirect !== b.isDirect) {
        return a.isDirect ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
};

export const parseAuditReport = (input) => {
    const report = typeof input === 'string' ? JSON.parse(input) : input;
    if (!report || typeof report !== 'object') {
        throw new Error('npm audit did not return a JSON report');
    }
    if (!report.vulnerabilities || typeof report.vulnerabilities !== 'object') {
        throw new Error('npm audit report has no vulnerabilities map');
    }
    const findings = Object.keys(report.vulnerabilities)
        .map((name) => toFinding(report.vulnerabilities[name]))
        .filter((finding) => finding.advisories.length > 0)
        .sort(compareFindings);
    return {
        findings,
        productionDependencies: Number(report.metadata?.dependencies?.prod ?? 0)
    };
};

export const packageJsonLine = (text, name) => {
    if (!text || !name) {
        return null;
    }
    const escaped = String(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`^\\s*"${escaped}"\\s*:`);
    const lines = String(text).split(/\r?\n/);
    for (let index = 0; index < lines.length; index++) {
        if (pattern.test(lines[index])) {
            return index + 1;
        }
    }
    return null;
};

export const transitiveParents = (lock, name) => {
    const packages = lock?.packages ?? {};
    const prefix = 'node_modules/';
    const parents = new Set();
    for (const path of Object.keys(packages)) {
        if (!path) {
            continue;
        }
        const entry = packages[path];
        const declared = Object.assign(
            {},
            entry.dependencies,
            entry.optionalDependencies,
            entry.peerDependencies
        );
        if (Object.prototype.hasOwnProperty.call(declared, name)) {
            parents.add(path.slice(path.lastIndexOf(prefix) + prefix.length));
        }
    }
    return Array.from(parents).sort();
};

export const resolveVersion = (root, lock, name) => {
    const installed = join(root, 'node_modules', name, 'package.json');
    try {
        return JSON.parse(readFileSync(installed, 'utf8')).version ?? null;
    } catch {
        return lock?.packages?.[`node_modules/${name}`]?.version ?? null;
    }
};

// `npm audit` only says whether a fix exists, not which version it is. The
// advisory range does when it has a plain upper bound: >=8.5.0 <8.5.1 -> 8.5.1.
// A `<=` bound means that version is affected too (follow-redirects), so the
// first safe version is not derivable.
export const firstSafeVersion = (advisories) => {
    const candidates = new Set();
    for (const advisory of advisories) {
        const range = String(advisory.range ?? '');
        if (!range || range.includes('<=')) {
            return null;
        }
        const bounds = Array.from(range.matchAll(/<\s*([0-9][0-9A-Za-z.+-]*)/g), (match) => match[1]);
        if (bounds.length === 0) {
            return null;
        }
        candidates.add(bounds[bounds.length - 1]);
    }
    return candidates.size === 1 ? Array.from(candidates)[0] : null;
};

const fixHint = (finding) => {
    if (!finding.fix.available) {
        return 'no fix';
    }
    if (finding.fix.version) {
        return finding.fix.major ? `fix: ${finding.fix.version}, major` : `fix: ${finding.fix.version}`;
    }
    const safe = firstSafeVersion(finding.advisories);
    if (safe) {
        return `fix: >=${safe}`;
    }
    return 'fix available';
};

const pad = (text, width) => {
    return String(text).padEnd(width ?? 0, ' ');
};

// Bold is cosmetic: piped logs and CI keep the plain text, where escape codes
// would only add noise. NO_COLOR/FORCE_COLOR follow the usual conventions.
export const supportsBold = ({ isTTY = process.stdout.isTTY, env = process.env } = {}) => {
    if (env.NO_COLOR !== undefined) {
        return false;
    }
    if (env.FORCE_COLOR !== undefined) {
        return env.FORCE_COLOR !== '0';
    }
    return Boolean(isTTY);
};

const bold = (text, enabled) => {
    return enabled ? `\u001b[1m${text}\u001b[22m` : text;
};

const locationOf = (finding, context) => {
    if (finding.isDirect) {
        return 'direct';
    }
    const parents = context.parents ?? [];
    return parents.length > 0 ? `via ${parents.slice(0, MAX_PARENTS).join(', ')}` : 'transitive';
};

export const columnWidths = (findings, contexts) => {
    const label = (finding, context) => {
        return context.version ? `${finding.name}@${context.version}` : finding.name;
    };
    return {
        severity: Math.max(...findings.map((finding) => finding.severity.length)),
        package: Math.max(...findings.map((finding, index) => label(finding, contexts[index] ?? {}).length)),
        location: Math.max(...findings.map((finding, index) => locationOf(finding, contexts[index] ?? {}).length))
    };
};

export const formatFinding = (finding, context = {}, widths = {}, options = {}) => {
    const { version = null } = context;
    const advisory = finding.advisories[0] ?? {};
    const label = version ? `${finding.name}@${version}` : finding.name;
    const more = finding.advisories.length > 1
        ? ` (+${finding.advisories.length - 1} more)`
        : '';
    return [
        `  ${bold(pad(finding.severity, widths.severity), options.bold)}`,
        pad(label, widths.package),
        pad(locationOf(finding, context), widths.location),
        `${advisory.id}: ${advisory.title}${more}`,
        `(${fixHint(finding)})`
    ].join('  ').trimEnd();
};

// GitHub renders one annotation per line, pinned to the file and line, instead of
// a table the log strips of all its alignment.
export const formatAnnotation = (finding, context = {}) => {
    const advisory = finding.advisories[0] ?? {};
    const properties = [];
    if (finding.isDirect && context.line) {
        properties.push('file=package.json', `line=${context.line}`);
    }
    properties.push(`title=${`${finding.name}${context.version ? `@${context.version}` : ''} ${finding.severity} ${advisory.id}`.replace(/,/g, ';')}`);
    const message = `${advisory.title} (${fixHint(finding)})`
        .replace(/%/g, '%25')
        .replace(/\r/g, '%0D')
        .replace(/\n/g, '%0A');
    return `::warning ${properties.join(',')}::${message}`;
};

export const summarize = (findings) => {
    const counts = SEVERITIES
        .map((severity) => {
            return {
                severity,
                count: findings.filter((finding) => finding.severity === severity).length
            };
        })
        .filter((entry) => entry.count > 0);
    if (counts.length === 0) {
        return 'no known vulnerabilities';
    }
    return counts.map((entry) => `${entry.count} ${entry.severity}`).join(', ');
};

const firstLine = (text) => {
    return String(text ?? '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line.length > 0) ?? '';
};

export const runAudit = ({ cwd = ROOT, execFileSyncImpl = execFileSync } = {}) => {
    try {
        const stdout = execFileSyncImpl('npm', ['audit', '--json', '--omit=dev'], {
            cwd,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
            maxBuffer: 32 * 1024 * 1024
        });
        return {
            available: true,
            report: stdout
        };
    } catch (error) {
        // npm exits 1 both when it finds vulnerabilities (stdout is the report)
        // and when the advisory endpoint is unreachable (stdout is {message, error}).
        const stdout = String(error?.stdout ?? '');
        let report = null;
        try {
            report = JSON.parse(stdout);
        } catch {
            report = null;
        }
        if (report && report.vulnerabilities && typeof report.vulnerabilities === 'object') {
            return {
                available: true,
                report: stdout
            };
        }
        return {
            available: false,
            reason: String(report?.message ?? '').trim() || firstLine(error?.stderr) || firstLine(error?.message) || 'npm audit failed'
        };
    }
};

const usage = () => {
    return [
        'Usage: node scripts/check-dependencies.js',
        '',
        'Warns about known-vulnerable production dependencies (package-lock.json,',
        'npm audit --omit=dev). Never fails the build; exit 2 means unusable input.',
        '',
        '  --help      this text'
    ].join('\n');
};

const readJson = (path) => {
    return JSON.parse(readFileSync(path, 'utf8'));
};

const main = () => {
    if (process.argv.slice(2).includes('--help')) {
        console.log(usage());
        return;
    }
    if (!existsSync(LOCKFILE)) {
        console.error('check-dependencies: FAILED - package-lock.json is missing');
        console.error('  npm audit reads the lockfile, not node_modules; restore it before releasing');
        process.exit(2);
    }

    const audit = runAudit();
    if (!audit.available) {
        console.log(`check-dependencies: SKIPPED - audit unavailable (${audit.reason})`);
        return;
    }

    let report;
    let manifestText;
    let lock;
    try {
        report = parseAuditReport(audit.report);
        manifestText = readFileSync(MANIFEST, 'utf8');
        lock = readJson(LOCKFILE);
    } catch (error) {
        console.error(`check-dependencies: FAILED - ${error.message}`);
        process.exit(2);
    }

    const scope = report.productionDependencies > 0
        ? `${report.productionDependencies} production ${report.productionDependencies === 1 ? 'dependency' : 'dependencies'}`
        : 'production dependencies';
    const count = report.findings.length;
    const headline = count === 0
        ? `check-dependencies: no known vulnerabilities in ${scope}`
        : `check-dependencies: ${count} ${count === 1 ? 'finding' : 'findings'} in ${scope} - ${summarize(report.findings)}`;
    console.log(`${headline} (package-lock.json, npm audit --omit=dev)`);
    if (count === 0) {
        return;
    }

    const contexts = report.findings.map((finding) => {
        return {
            line: finding.isDirect ? packageJsonLine(manifestText, finding.name) : null,
            version: resolveVersion(ROOT, lock, finding.name),
            parents: finding.isDirect ? [] : transitiveParents(lock, finding.name)
        };
    });

    if (process.env.GITHUB_ACTIONS === 'true') {
        report.findings.forEach((finding, index) => {
            console.log(formatAnnotation(finding, contexts[index]));
        });
        return;
    }

    console.log('');
    const widths = columnWidths(report.findings, contexts);
    const options = { bold: supportsBold() };
    report.findings.forEach((finding, index) => {
        console.log(formatFinding(finding, contexts[index], widths, options));
    });
};

// import.meta.url is already a real path, while argv[1] is whatever the shell
// passed, so a symlinked checkout (/tmp on macOS, a symlinked CI workspace) would
// otherwise make this check a silent no-op with exit 0.
const realpath = (path) => {
    try {
        return realpathSync(path);
    } catch {
        return resolve(path);
    }
};

const isMain = Boolean(process.argv[1]) && realpath(process.argv[1]) === realpath(fileURLToPath(import.meta.url));

if (isMain) {
    try {
        main();
    } catch (error) {
        console.error(`check-dependencies: ${error.message}`);
        process.exit(2);
    }
}
