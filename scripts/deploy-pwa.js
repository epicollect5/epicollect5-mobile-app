// Copies the built PWA (dist/pwa/) into the server repo location defined by
// VITE_DEPLOY_PWA (environment, or .env.local as a fallback). The target's
// plain deployed files are wiped before the copy, so files from a previous
// deploy (old chunks, stale sourcemaps from debug builds) cannot linger next
// to the new ones: chunk names are hashed per build, so an overlay copy would
// leave debris behind. The versioned tar archive is written to the directory
// defined by VITE_DEPLOY_PWA_RELEASE_ARCHIVE (environment, or .env.local as a
// fallback) so old archives remain available for rollback; only the current
// version archive is rewritten on each deploy.
//
// Usage:
//   npm run pwa:deploy
//
// which runs the prod build first, then this script. Fails loudly when the
// target is missing, relative or not a directory: deploying to a wrong or
// half-configured location must stop here, not surface later as a broken app.

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const cleanEnvValue = (value) => String(value ?? '').trim().replace(/^['"]|['"]$/g, '');

const loadDeployTarget = (env = process.env) => {
    const fromEnv = cleanEnvValue(env.VITE_DEPLOY_PWA);
    if (fromEnv) {
        return fromEnv;
    }
    return cleanEnvValue(loadEnv('', ROOT, '').VITE_DEPLOY_PWA);
};

const loadReleaseArchiveDir = (env = process.env) => {
    const fromEnv = cleanEnvValue(env.VITE_DEPLOY_PWA_RELEASE_ARCHIVE);
    if (fromEnv) {
        return fromEnv;
    }
    return cleanEnvValue(loadEnv('', ROOT, '').VITE_DEPLOY_PWA_RELEASE_ARCHIVE);
};

//true when the two paths are equal or either one is an ancestor of the other:
//the deploy wipes the target before copying, so a target overlapping dist/pwa
//(same dir, its parent or one of its children) would destroy the build or
//the whole repo before the copy has a chance to fail
export const hasDeployPathOverlap = (distDir, targetDir) => {
    const distResolved = resolve(distDir);
    const targetResolved = resolve(targetDir);
    const distToTarget = relative(distResolved, targetResolved);
    const targetToDist = relative(targetResolved, distResolved);
    const isInside = (rel) => rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
    return isInside(distToTarget) || isInside(targetToDist);
};

//What the PWA never loads, so it is not shipped to the server:
//- the Laravel controller serves the HTML shell itself, and robots.txt with it
//- sourcemaps are built for the Rollbar upload and must stay private
//- the PWA pins rootStore.language to 'en' (boot-pwa), so only en.json of the
//  status-codes set is ever requested (native builds keep them all in public/)
const STATUS_CODES_DIR = 'assets/ec5-status-codes/';

export const isExcludedFromDeploy = (relativePath) => {
    if (relativePath === 'index.html' || relativePath === 'robots.txt') {
        return true;
    }
    if (relativePath.endsWith('.map')) {
        return true;
    }
    if (relativePath.startsWith(STATUS_CODES_DIR)) {
        return relativePath !== STATUS_CODES_DIR + 'en.json';
    }
    return false;
};

export const getPwaVersion = (rootDir = ROOT) => {
    const packageJsonPath = join(rootDir, 'package.json');
    const { version } = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
    if (!version || typeof version !== 'string') {
        throw new Error('Missing version in ' + packageJsonPath);
    }
    return version;
};

export const getPwaArchiveName = (version) => `pwa-${version}.tar.gz`;

const collectDeployableFiles = (dir, baseDir = dir) => {
    const files = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const fullPath = join(dir, entry.name);
        if (entry.isDirectory()) {
            files.push(...collectDeployableFiles(fullPath, baseDir));
            continue;
        }
        if (!entry.isFile()) {
            continue;
        }
        const relativePath = relative(baseDir, fullPath).split('\\').join('/');
        if (!isExcludedFromDeploy(relativePath)) {
            files.push(relativePath);
        }
    }
    return files.sort();
};

export const createPwaArchive = (distDir, archivePath) => {
    const files = collectDeployableFiles(distDir);
    const stagingDir = mkdtempSync(join(tmpdir(), 'pwa-deploy-archive-'));
    try {
        for (const relativePath of files) {
            const sourcePath = join(distDir, relativePath);
            const targetPath = join(stagingDir, relativePath);
            mkdirSync(dirname(targetPath), { recursive: true });
            cpSync(sourcePath, targetPath);
        }
        mkdirSync(dirname(archivePath), { recursive: true });
        rmSync(archivePath, { force: true });
        const result = spawnSync('tar', ['-czf', archivePath, '-C', stagingDir, '.'], {
            encoding: 'utf8'
        });
        if (result.error) {
            throw result.error;
        }
        if (result.status !== 0) {
            throw new Error(result.stderr || result.stdout || 'tar failed with status ' + result.status);
        }
    } finally {
        rmSync(stagingDir, { recursive: true, force: true });
    }
    return archivePath;
};

/*
 * False positive (review): failed deploy wipes target before copy completes — by design. See docs/known-review-false-positives.md
 * (`scripts/deploy-pwa.js`, `deploy()` wipe-then-copy).
 */
export const deploy = (distDir, targetDir, version = getPwaVersion(), releaseArchiveDir) => {
    const archiveName = getPwaArchiveName(version);
    const archiveTempDir = mkdtempSync(join(tmpdir(), 'pwa-deploy-tar-'));
    const archiveTempPath = join(archiveTempDir, archiveName);

    try {
        createPwaArchive(distDir, archiveTempPath);

        //wipe plain deployed contents: the archive lives outside the deploy target
        for (const entry of readdirSync(targetDir)) {
            rmSync(join(targetDir, entry), { recursive: true, force: true });
        }

        //same-version redeploys rewrite the current archive; keep older archives
        if (!releaseArchiveDir) {
            throw new Error('Missing PWA release archive directory');
        }
        const releaseDir = releaseArchiveDir;
        mkdirSync(releaseDir, { recursive: true });
        rmSync(join(releaseDir, archiveName), { force: true });

        cpSync(distDir, targetDir, {
            recursive: true,
            filter: (srcPath) => {
                const relativePath = relative(distDir, srcPath);
                return relativePath === '' || !isExcludedFromDeploy(relativePath);
            }
        });

        cpSync(archiveTempPath, join(releaseDir, archiveName));
        return join(releaseDir, archiveName);
    } finally {
        rmSync(archiveTempDir, { recursive: true, force: true });
    }
};

const main = () => {
    const targetDir = loadDeployTarget();
    const releaseArchiveDir = loadReleaseArchiveDir();

    if (!targetDir) {
        console.error('VITE_DEPLOY_PWA is not set: add it to .env.local (absolute path of the server location)');
        process.exit(1);
    }
    if (!isAbsolute(targetDir)) {
        console.error('VITE_DEPLOY_PWA must be an absolute path, got: ' + targetDir);
        process.exit(1);
    }
    if (!existsSync(targetDir) || !statSync(targetDir).isDirectory()) {
        console.error('VITE_DEPLOY_PWA does not exist or is not a directory: ' + targetDir);
        process.exit(1);
    }
    if (!releaseArchiveDir) {
        console.error('VITE_DEPLOY_PWA_RELEASE_ARCHIVE is not set: add it to .env.local (absolute path of the release archive directory)');
        process.exit(1);
    }
    if (!isAbsolute(releaseArchiveDir)) {
        console.error('VITE_DEPLOY_PWA_RELEASE_ARCHIVE must be an absolute path, got: ' + releaseArchiveDir);
        process.exit(1);
    }

    const distDir = join(ROOT, 'dist', 'pwa');
    if (!existsSync(join(distDir, 'index.html'))) {
        console.error('No build found in dist/pwa/: run npm run pwa:prod first');
        process.exit(1);
    }

    //refuse before touching anything: a misconfigured target wiping the build
    //or the repo is unrecoverable, while a failed copy is simply re-run.
    //Compare real paths (both exist by now): the overlap check is textual, so
    //a symlinked target would pass it and the wipe below would follow the
    //link into the build or the repo
    if (hasDeployPathOverlap(realpathSync(distDir), realpathSync(targetDir))) {
        console.error('VITE_DEPLOY_PWA overlaps the build directory: ' + targetDir);
        process.exit(1);
    }

    const version = getPwaVersion();
    const archivePath = deploy(distDir, targetDir, version, releaseArchiveDir);
    console.log('PWA deployed to ' + targetDir);
    console.log('PWA archive written to ' + archivePath);
};

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
    main();
}
