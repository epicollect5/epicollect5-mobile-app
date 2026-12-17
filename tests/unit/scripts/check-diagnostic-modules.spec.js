import { describe, expect, it } from 'vitest';
/*
 * False positive (review): scripts/ is outside src/ and no alias reaches it, so the relative import is required — by design. See docs/known-review-false-positives.md
 * (`tests/unit/scripts/check-diagnostic-modules.spec.js`, findDiagnosticModuleDrift import).
 */
import { findDiagnosticModuleDrift } from '../../../scripts/check-diagnostic-modules.js';

const configXml = (value) => `<widget>
    <preference name="cordova.plugins.diagnostic.modules"
        value="${value}" />
</widget>`;

describe('findDiagnosticModuleDrift', () => {
    it('returns no drift when config.xml has no module preference', () => {
        const pluginXml = '<!--BEGIN_MODULE LOCATION-->';

        expect(findDiagnosticModuleDrift('<widget></widget>', pluginXml)).toEqual({
            selected: null,
            drift: []
        });
    });

    it('parses the multiline preference and accepts selected modules that are enabled', () => {
        const pluginXml = [
            '<!--BEGIN_MODULE LOCATION-->',
            '<config-file target="AndroidManifest.xml" />',
            '<!--BEGIN_MODULE CAMERA--><!--',
            '<config-file target="AndroidManifest.xml" />',
            '-->',
            '<!--BEGIN_MODULE WIFI-->'
        ].join('\n');

        expect(findDiagnosticModuleDrift(configXml(' LOCATION   WIFI '), pluginXml)).toEqual({
            selected: ['LOCATION', 'WIFI'],
            drift: []
        });
    });

    it('reports selected modules that are disabled and unselected modules that are enabled', () => {
        const pluginXml = [
            '<!--BEGIN_MODULE LOCATION-->',
            '<!--BEGIN_MODULE CAMERA--><!--',
            '<!--BEGIN_MODULE WIFI-->'
        ].join('\n');

        expect(findDiagnosticModuleDrift(configXml('LOCATION CAMERA'), pluginXml)).toEqual({
            selected: ['LOCATION', 'CAMERA'],
            drift: [
                { module: 'CAMERA', wanted: true, enabled: false },
                { module: 'WIFI', wanted: false, enabled: true }
            ]
        });
    });

    it('reports a selected module the installed plugin no longer declares', () => {
        const pluginXml = '<!--BEGIN_MODULE LOCATION-->';

        expect(findDiagnosticModuleDrift(configXml('BLUETOOTH'), pluginXml)).toEqual({
            selected: ['BLUETOOTH'],
            drift: [
                { module: 'LOCATION', wanted: false, enabled: true },
                { module: 'BLUETOOTH', wanted: true, enabled: false }
            ]
        });
    });
});
