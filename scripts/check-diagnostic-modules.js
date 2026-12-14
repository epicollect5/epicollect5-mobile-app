// Warns when cordova.plugins.diagnostic's installed plugin.xml does not match
// the module selection in config.xml. The plugin's postinstall (apply-modules.js)
// comments out unselected iOS/Android modules so Capacitor sync does not inject
// unused Info.plist usage descriptions and features. npm ci/install can skip or
// misapply that step; this check makes the drift visible.
//
// Advisory only: exits 0 so installs/builds are not blocked. Fix by rebuilding
// the plugin (runs its postinstall in the correct directory):
//   npm rebuild cordova.plugins.diagnostic
// then re-sync: npx cap sync

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG_XML = join(ROOT, 'config.xml');
const PLUGIN_XML = join(ROOT, 'node_modules', 'cordova.plugins.diagnostic', 'plugin.xml');
const PREFERENCE_NAME = 'cordova.plugins.diagnostic.modules';

const readSelectedModules = (configXml) => {
    const match = configXml.match(
        /<preference\s+name="cordova\.plugins\.diagnostic\.modules"\s+value="([^"]*)"\s*\/>/
    );
    if (!match) {
        return null;
    }
    return match[1].trim().split(/\s+/).filter(Boolean);
};

const isModuleEnabled = (pluginXml, module) => {
    const start = `<!--BEGIN_MODULE ${module}-->`;
    if (!pluginXml.includes(start)) {
        return false;
    }
    return !pluginXml.includes(`${start}<!--`);
};

export const findDiagnosticModuleDrift = (configXml, pluginXml) => {
    const selected = readSelectedModules(configXml);
    if (selected === null) {
        return { selected: null, drift: [] };
    }
    //known modules are the BEGIN_MODULE markers the plugin declares: a future
    //plugin version adding a module is picked up without touching this script
    const knownModules = [...new Set([...pluginXml.matchAll(/<!--BEGIN_MODULE (\w+)-->/g)].map((match) => match[1]))];
    const drift = [];
    knownModules.forEach((module) => {
        const wanted = selected.includes(module);
        const enabled = isModuleEnabled(pluginXml, module);
        if (wanted !== enabled) {
            drift.push({ module, wanted, enabled });
        }
    });
    //a selected module the installed plugin no longer declares (e.g. removed
    //upstream): the marker is gone, so it reads as disabled while wanted
    selected.filter((module) => !knownModules.includes(module)).forEach((module) => {
        drift.push({ module, wanted: true, enabled: isModuleEnabled(pluginXml, module) });
    });
    return { selected, drift };
};

const formatDrift = (drift) => {
    return drift.map((entry) => {
        const state = entry.enabled ? 'enabled' : 'disabled';
        const expected = entry.wanted ? 'enabled' : 'disabled';
        return `  - ${entry.module}: ${state} in plugin.xml, expected ${expected}`;
    }).join('\n');
};

const main = () => {
    if (!existsSync(CONFIG_XML) || !existsSync(PLUGIN_XML)) {
        return;
    }

    const configXml = readFileSync(CONFIG_XML, 'utf-8');
    const pluginXml = readFileSync(PLUGIN_XML, 'utf-8');
    const { selected, drift } = findDiagnosticModuleDrift(configXml, pluginXml);

    if (selected === null || drift.length === 0) {
        return;
    }

    console.warn('check-diagnostic-modules: WARNING - cordova.plugins.diagnostic module selection drift detected');
    console.warn(`  config.xml selects: ${selected.join(' ')}`);
    console.warn(formatDrift(drift));
    console.warn('  This makes `npx cap sync` warn about unused iOS usage descriptions/features.');
    console.warn('  Fix: npm rebuild cordova.plugins.diagnostic && npx cap sync');
};

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
    main();
}
