import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
// scripts/ is outside src/, so the `@` alias does not reach it.
import {
    createPwaArchive,
    deploy,
    getPwaArchiveName,
    hasDeployPathOverlap,
    isExcludedFromDeploy
} from '../../../scripts/deploy-pwa.js';

describe('hasDeployPathOverlap', () => {
    const base = mkdtempSync(join(tmpdir(), 'deploy-pwa-spec-'));
    const distDir = join(base, 'mobile-app', 'dist');

    beforeAll(() => {
        mkdirSync(distDir, {recursive: true});
    });

    afterAll(() => {
        rmSync(base, {recursive: true, force: true});
    });

    it('rejects a target equal to the build directory', () => {
        expect(hasDeployPathOverlap(distDir, distDir)).toBe(true);
    });

    it('rejects a target that is an ancestor of the build directory', () => {
        //this is the repo root shape: the wipe would delete the whole repo
        expect(hasDeployPathOverlap(distDir, join(base, 'mobile-app'))).toBe(true);
        expect(hasDeployPathOverlap(distDir, base)).toBe(true);
    });

    it('rejects a target inside the build directory', () => {
        expect(hasDeployPathOverlap(distDir, join(distDir, 'assets'))).toBe(true);
    });

    it('accepts a sibling deployment directory', () => {
        //the real target shape: ../epicollect5-server/public/pwa
        expect(hasDeployPathOverlap(distDir, join(base, 'epicollect5-server', 'public', 'pwa'))).toBe(false);
    });

    it('accepts unrelated directories even with relative or unnormalised input', () => {
        expect(hasDeployPathOverlap(distDir, join(base, 'server', 'public', 'pwa') + '/')).toBe(false);
        expect(hasDeployPathOverlap(distDir, join(distDir, '..', 'server', 'public', 'pwa'))).toBe(false);
    });

    it('rejects a target symlinked into the build directory once resolved', () => {
        const linkDir = join(base, 'link-into-dist');
        symlinkSync(distDir, linkDir);
        //the comparator is textual on purpose: it never resolves links itself
        expect(hasDeployPathOverlap(distDir, linkDir)).toBe(false);
        //main() resolves both sides with realpathSync() before calling, so
        //the wipe cannot follow the link into dist
        expect(hasDeployPathOverlap(realpathSync(distDir), realpathSync(linkDir))).toBe(true);
    });
});

describe('isExcludedFromDeploy', () => {
    it('excludes files the PWA never loads', () => {
        expect(isExcludedFromDeploy('index.html')).toBe(true);
        expect(isExcludedFromDeploy('robots.txt')).toBe(true);
        expect(isExcludedFromDeploy('assets/app.js.map')).toBe(true);
        expect(isExcludedFromDeploy('assets/ec5-status-codes/it.json')).toBe(true);
    });

    it('includes deployed payload files', () => {
        expect(isExcludedFromDeploy('assets/app.js')).toBe(false);
        expect(isExcludedFromDeploy('assets/ec5-status-codes/en.json')).toBe(false);
        expect(isExcludedFromDeploy('manifest.json')).toBe(false);
    });
});

describe('deploy archive', () => {
    const base = mkdtempSync(join(tmpdir(), 'deploy-pwa-archive-spec-'));
    const distDir = join(base, 'dist-pwa');
    const targetDir = join(base, 'server-pwa');

    const writeFile = (filePath, content) => {
        mkdirSync(dirname(filePath), { recursive: true });
        writeFileSync(filePath, content);
    };

    const listTarEntries = (archivePath) => {
        const result = spawnSync('tar', ['-tzf', archivePath], { encoding: 'utf8' });
        expect(result.status).toBe(0);
        return result.stdout
            .split('\n')
            .filter(Boolean)
            .map((entry) => entry.replace(/^\.\//, ''))
            .filter((entry) => entry !== '' && !entry.endsWith('/'));
    };

    beforeAll(() => {
        mkdirSync(distDir, { recursive: true });
        mkdirSync(targetDir, { recursive: true });
    });

    afterAll(() => {
        rmSync(base, { recursive: true, force: true });
    });

    it('creates an archive containing only deployed payload files', () => {
        writeFile(join(distDir, 'assets/app.js'), 'console.log("app")');
        writeFile(join(distDir, 'assets/app.js.map'), '{"version":3}');
        writeFile(join(distDir, 'assets/ec5-status-codes/en.json'), '{"ok":true}');
        writeFile(join(distDir, 'assets/ec5-status-codes/it.json'), '{"ok":true}');
        writeFile(join(distDir, 'index.html'), '<html></html>');
        writeFile(join(distDir, 'robots.txt'), 'User-agent: *');

        const archivePath = join(base, 'pwa-98.7.0.tar.gz');
        createPwaArchive(distDir, archivePath);

        expect(listTarEntries(archivePath).sort()).toEqual([
            'assets/app.js',
            'assets/ec5-status-codes/en.json'
        ]);
    });

    it('deploys plain files and archive, preserving old release archives', () => {
        writeFile(join(targetDir, 'stale.txt'), 'stale');
        const releaseDir = join(base, 'server-hotfix-releases', 'pwa');
        writeFile(join(releaseDir, 'pwa-98.6.0.tar.gz'), 'old-archive');

        const archivePath = deploy(distDir, targetDir, '98.7.0', releaseDir);

        expect(existsSync(join(targetDir, 'stale.txt'))).toBe(false);
        expect(existsSync(join(targetDir, 'assets/app.js'))).toBe(true);
        expect(existsSync(join(targetDir, 'assets/app.js.map'))).toBe(false);
        expect(existsSync(join(targetDir, 'index.html'))).toBe(false);
        expect(readFileSync(join(releaseDir, 'pwa-98.6.0.tar.gz'), 'utf8')).toBe('old-archive');
        expect(archivePath).toBe(join(releaseDir, 'pwa-98.7.0.tar.gz'));
        expect(listTarEntries(archivePath).sort()).toEqual([
            'assets/app.js',
            'assets/ec5-status-codes/en.json'
        ]);
    });

    it('rewrites current version archive on redeploy', () => {
        writeFile(join(distDir, 'assets/app.js'), 'console.log("new")');
        const releaseDir = join(base, 'server-hotfix-releases', 'pwa');

        const archivePath = deploy(distDir, targetDir, '98.7.0', releaseDir);
        const entries = listTarEntries(archivePath);

        expect(entries.sort()).toEqual([
            'assets/app.js',
            'assets/ec5-status-codes/en.json'
        ]);
        expect(getPwaArchiveName('98.7.0')).toBe('pwa-98.7.0.tar.gz');
    });
});
