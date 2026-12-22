import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const rootDir = path.resolve(__dirname, '../..');
const readJson = (filePath) => JSON.parse(fs.readFileSync(path.join(rootDir, filePath), 'utf8'));
const readText = (filePath) => fs.readFileSync(path.join(rootDir, filePath), 'utf8');
//slice a single <style name="..."> block so assertions cannot be satisfied
//by an accent defined elsewhere in the file (e.g. AppTheme)
const styleBlock = (styles, name) => {
    const start = styles.indexOf(`name="${name}"`);
    if (start === -1) {
        return '';
    }
    return styles.slice(start, styles.indexOf('</style>', start));
};

const PLUGIN = '@capawesome-team/capacitor-datetime-picker';

const packageJson = readJson('package.json');
const packageLock = readJson('package-lock.json');

describe('capacitor datetime-picker plugin', () => {
    //the Android picker is patched (requested locale for value/min/max) and
    //installed from our fork, pinned to an immutable ref: a release tag or a
    //full commit hash. Branch refs (#main) and empty refs (#) silently move.
    const GITHUB_PINNED_DEP = /^github:epicollect5\/capacitor-datetime-picker#(v\d+\.\d+\.\d+-ec5\.\d+|[0-9a-f]{40})$/;

    it('is installed pinned from github, never the npm registry', () => {
        expect(packageJson.dependencies[PLUGIN]).toMatch(GITHUB_PINNED_DEP);
        expect(packageLock.packages[''].dependencies[PLUGIN]).toMatch(GITHUB_PINNED_DEP);
    });

    it('rejects moving, partial or empty refs', () => {
        expect('github:epicollect5/capacitor-datetime-picker#main').not.toMatch(GITHUB_PINNED_DEP);
        expect('github:epicollect5/capacitor-datetime-picker#').not.toMatch(GITHUB_PINNED_DEP);
        expect('github:epicollect5/capacitor-datetime-picker#v8.2.0').not.toMatch(GITHUB_PINNED_DEP);
    });

    it('resolves the fork in the lockfile', () => {
        const locked = packageLock.packages[`node_modules/${PLUGIN}`];
        expect(locked.version).toBe('8.2.0');
        expect(locked.resolved).toContain('epicollect5/capacitor-datetime-picker');
    });

    it('is wired into the committed Android project', () => {
        const gradleProject = 'capawesome-team-capacitor-datetime-picker';

        expect(readText('android/capacitor.settings.gradle')).toContain(gradleProject);
        expect(readText('android/app/capacitor.build.gradle')).toContain(gradleProject);
        expect(readText('android/app/src/main/assets/capacitor.plugins.json')).toContain('DatetimePickerPlugin');
    });

    it('is wired into the committed iOS project', () => {
        expect(readText('ios/App/Podfile')).toContain('CapawesomeTeamCapacitorDatetimePicker');
        expect(readText('ios/App/App/capacitor.config.json')).toContain('DatetimePickerPlugin');
    });

    it('keeps the brand accent on the native Android sheets', () => {
        //the plugin hardcodes stock framework dialog themes, so the app
        //redefines the same style names (app wins at resource-merge time);
        //accent must stay the brand primary used by legacy pickers. Assert
        //inside each picker theme block: #673C90 also appears in AppTheme,
        //so a file-wide check would pass even if the pickers lost the accent.
        const styles = readText('android/app/src/main/res/values/styles.xml');
        expect(styleBlock(styles, 'MaterialLightTheme')).toContain('#673C90');
        expect(styleBlock(styles, 'MaterialDarkTheme')).toContain('#673C90');
        //dark surfaces need the lighter same-hue purple (#673C90 washes out);
        //the night resource overrides the dark dialog theme.
        const nightStyles = readText('android/app/src/main/res/values-night/styles.xml');
        expect(styleBlock(nightStyles, 'MaterialDarkTheme')).toContain('#B39DDB');
    });
});
