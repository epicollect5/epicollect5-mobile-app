import fs from 'fs';
import path from 'path';
import {describe, expect, it} from 'vitest';

const rootDir = path.resolve(__dirname, '../..');
const readText = (filePath) => fs.readFileSync(path.join(rootDir, filePath), 'utf8');

const appSwift = readText('ios/App/App/App.swift');

// Keep in sync with the rationale in docs/ARCHITECTURE.md ("iOS Keyboard and
// Safe Area"). Bare .ignoresSafeArea() also ignores the keyboard region:
// SwiftUI then keeps the WebView at full height and undoes the Keyboard
// plugin's native resize, leaving bottom inputs hidden behind the keyboard.
describe('ios swiftui entry point', () => {
    it('ignores the container safe areas but not the keyboard', () => {
        expect(appSwift).toContain('.ignoresSafeArea(.container)');
        expect(appSwift).not.toMatch(/\.ignoresSafeArea\(\)/);
    });
});
