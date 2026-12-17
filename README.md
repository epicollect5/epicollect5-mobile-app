# Epicollect5 Mobile App (Android & iOS)

- Vue 3 https://vuejs.org
- Ionic Vue https://ionicframework.com/docs/vue/overview
- Capacitor https://capacitorjs.com/

## Getting Started

### Prerequisites

- Node.js 24.x (see `engines` in package.json)
- npm or yarn package manager

### Installation

1. Clone the repository
2. Install dependencies:
   ```bash
   npm install
   ```
   
3. Copy the example environment file and configure it:

   ```bash
   cp .env-example.local .env.local
   ```
   
4. Update `.env.local` with your configuration (see Environment Variables section below)

### Native config after install

`npx cap copy` (run by `native:debug`, `native:prod`, `native:copy`, `android:*`, `ios:*` and `prod`; `native:browser` only starts the dev server) regenerates `android/app/src/main/res/xml/config.xml` and `ios/App/App/config.xml` from the installed Cordova plugins. Run `npx cap sync` after changing plugins or Capacitor versions: `cap copy` does not update the native plugin dependencies.

#### `cordova.plugins.diagnostic` module selection

Epicollect5 only uses the diagnostic modules listed in `config.xml` / `capacitor.config.json` (`cordova.plugins.diagnostic.modules`): `LOCATION WIFI CAMERA NOTIFICATIONS MICROPHONE EXTERNAL_STORAGE`. The plugin's postinstall (`scripts/apply-modules.js`) comments out every other module in `node_modules/cordova.plugins.diagnostic/plugin.xml` so Capacitor does not inject unused iOS usage descriptions (Bluetooth/Contacts/Calendars/Reminders/Motion) or unused native features.

If `npm ci` / `npm install` skips or misapplies that postinstall, `npx cap sync` will warn about missing Info.plist keys for permissions the app does not use (e.g. `NSBluetoothAlwaysUsageDescription`, `NSContactsUsageDescription`). `npm install` runs `scripts/check-diagnostic-modules.js` (postinstall) and prints a warning when the installed `plugin.xml` no longer matches the selected modules.

Fix:

```bash
npm rebuild cordova.plugins.diagnostic
npx cap sync
```

If you change `cordova.plugins.diagnostic.modules`, uninstall/reinstall the plugin (or rerun its `apply-modules.js`) before syncing, as the plugin applies the preference at install time.

### Switching branches

`node_modules` and the generated native config are not tracked, so after `git switch` to a branch with different dependency pins restore them from that branch's lockfile:

```bash
npm ci
npx cap sync
```

- `npm ci` installs exactly the checked-out `package-lock.json` (for example the registry datetime-picker on `upgrade/capacitor-9` versus the pinned fork on a fix branch). If npm blocks a needed postinstall, run it manually (see the diagnostic section above). If npm refuses to replace an already-installed git dependency (`EALLOWGIT`), run `npm_config_allow_git=all npm install` once.
- `npx cap sync` rewrites `ios/App/Podfile.lock` (the `CordovaPlugins` checksum) when the installed Cordova plugins changed. Run it from a UTF-8 terminal (`export LANG=en_US.UTF-8`; CocoaPods fails with a `Unicode Normalization` error otherwise) and let `npx cap sync ios` settle the file instead of reverting it by hand.

## Environment Variables

The application uses environment variables to configure different aspects of the build and runtime behavior. 
Create a `.env.local` file based on `.env-example.local`:

### Required Variables

- **`VITE_GOOGLE_CLIENT_ID_WEB`** - Google OAuth client ID for web authentication
- **`VITE_GOOGLE_SIGNIN_SCOPE`** - OAuth scopes for Google Sign-In
- **`VITE_ESRI_API_TOKEN`** - API token for ESRI/ArcGIS integration

### Build Mode Variables

- **`VITE_MODE`** - Controls the build target. Options:
  - `WEBVIEW` (default) - For native Android & iOS builds
  - `PWA` - For Progressive Web App builds
  - Note: This is typically set by build scripts automatically

### Debug & Development Variables

- **`VITE_DEBUG`** - Enable debug mode
  - Set to `1` to enable debug features
  - Set to empty string `""` to disable (production builds)
  - Note: Environment variables are cast to strings, so use `1` or empty value

- **`VITE_BYPASS_UNIQUENESS`** - Bypass uniqueness validation checks for testing
  - Set to `1` to bypass
  - Set to empty string for production

- **`VITE_DEPLOY_PWA`** - Absolute path of the server repo location the PWA is
  deployed to (used by `pwa:deploy` and the `pwa:browser` dev loop)

The full set of environment variables is in `.env-example.local`. Those baked in
at build time include `VITE_ROLLBAR_POST_TOKEN` (required by the prod builds),
`VITE_CARTO_API_KEY`, `VITE_ESRI_API_TOKEN` and the `VITE_GOOGLE_*` sign-in keys;
`ROLLBAR_WRITE_TOKEN` is used only by the sourcemap uploads.

## Build Scripts

### Development

- **`npm run serve`** - Start development server with hot-reload
- **`npm run build`** - Build the application

### Native Development (Android & iOS)

- **`npm run native:debug`** - Build & copy web assets to native platforms (debug mode)
  - Sets `VITE_MODE=WEBVIEW`
  - Includes debug features

- **`npm run native:prod`** - Build & copy web assets to native platforms (production mode)
  - Sets `VITE_MODE=WEBVIEW`
  - Disables debug mode and uniqueness bypass
  - Runs tests before building (`prenative:prod`)

- **`npm run native:browser`** - Serve app for testing in browser with native features
  - Sets `VITE_MODE=WEBVIEW`
  - Accessible on external network

- **`npm run native:copy`** - Copy assets without rebuilding

### Android Specific

- **`npm run android:open`** - Copy assets and open Android Studio
- **`npm run android:build`** - Build for Android platform

### iOS Specific

- **`npm run ios:open`** - Copy assets and open Xcode
- **`npm run ios:build`** - Build for iOS platform
- **Note:** iOS requires an `xcconfig` file with `REVERSED_CLIENT_ID` for Google Sign-In

### PWA (Progressive Web App)

- **`npm run pwa:browser`** - Run the PWA with hot reload for debugging
  - Sets `VITE_MODE=PWA` and `VITE_DEBUG=1`
  - Starts the vite dev server on `http://localhost:1234` and writes the hot
    file into the deployed PWA location (`VITE_DEPLOY_PWA`, the server repo
    `public/pwa/` directory)
  - Open the real Laravel page while logged in: `http://localhost/~user/epicollect5-server/public/project/{project-slug}/add-entry`
    - the page loads the dev bundle from the dev server (hot reload on save)
    - same origin as production: session, CSRF and the `/api/internal` endpoints
      behave exactly like the deployed app, private projects included
  - Stop the dev server (Ctrl-C) to remove the hot file: the page falls back
    to the built bundle. A `pwa:deploy` run also wipes it.

- **`npm run pwa:prod`** - Build PWA for production
  - Sets `VITE_MODE=PWA`
  - Disables debug mode and uniqueness bypass
  - Runs tests before building (`prepwa:prod`)

- **`npm run pwa:deploy`** - Build for production, copy the deployed plain
  files into the server repo location (`VITE_DEPLOY_PWA`), and write a
  versioned deployed-payload archive at `releases/pwa-${version}.tar.gz`
  - Plain deployed files are wiped before copy; `releases/` is preserved
  - Redeploying the same version rewrites `releases/pwa-${version}.tar.gz`;
    archives for other versions are kept for rollback/hotfix

- **`npm run pwa:debug`** - Build PWA unminified (debug features in builds only)

### Testing

- **`npm run test:unit`** - Run unit tests with Vitest
- **`npm run vitest`** - Run tests with Vitest
- **`npm run vitest-ui`** - Run Vitest with UI
- **`npm run britest`** - Run browser tests with Chrome
- **`npm run coverage`** - Generate test coverage report
- **`npm test:e2e`** - Run end-to-end tests with Cypress

### Other Scripts

- **`npm run lint`** - Lint and fix code
- **`npm run dev-build`** - Build in development mode with source maps
- **`npm run rollbar`** - Upload source maps to Rollbar for error tracking

## Build Configuration

The build process is configured in `vite.config.js` and behaves differently based on `VITE_MODE`:

### WEBVIEW Mode (Native Apps)
- Writes to `dist/native/` (the PWA build writes to `dist/pwa/`, so both coexist)
- Stable, unhashed filenames for self-managed versioning: `app.js`, `vendor-capacitor.js`, `vendor-common.js`, `vendor-ionic.js`
- Generates source maps for debugging
- Optimized for native mobile performance

### PWA Mode
- Writes to `dist/pwa/` and emits `.vite/manifest.json`, which the server shell reads
- Content-hashed filenames (`app-<hash>.js`, `vendor-vue-<hash>.js`, ...), resolved through the manifest so the shell can cache-bust without a query string
- Chunks: `app`, `vendor-capacitor`, `vendor-common`, `vendor-ionic`, `vendor-vue`, `vendor-pcre2`
- Removes `console.log` and `console.warn` in production (keeps `console.error`)
- Alias-stubs the demo fake-answer and word-list modules out of the bundle

## Configuration
 - iOS needs a xcconfig file with the REVERSED_CLIENT_ID for Google Sign In.

## Pinned Native Dependencies

### `@capawesome/capacitor-android-edge-to-edge-support` (exact 8.0.6)

This plugin is pinned to **8.0.6** with no caret range, and `tests/unit/edge-to-edge.spec.js` fails if the pin is loosened or the native wiring goes missing. Version **8.0.7+** sets the WebView bottom margin to zero while the fullscreen keyboard is visible, burying the final 2-3 GROUP inputs ([capawesome-team/capacitor-plugins#847](https://github.com/capawesome-team/capacitor-plugins/issues/847)).

The Capacitor core `SystemBars: { insetsHandling: "css" }` path is **not** used because Android 10 and older WebViews can inject zero top/bottom insets, causing status-bar and navigation-bar overlap that frontend CSS cannot repair. Capacitor 8.4.0 addressed that upstream; see `docs/ARCHITECTURE.md` for the migration path.

Do not float this dependency past 8.0.6 without verifying keyboard behavior on Android 10 and the oldest supported WebView. Because the config sets `SystemBars.insetsHandling: "disable"`, neither Capacitor core nor `@capacitor/keyboard` resizes the WebView for the keyboard - this plugin is the only thing that does.

## PR Reviews

All reviews MUST follow guidelines in `.github/review-guidelines.md`

## Forking

We provide this software as is, under MIT license, for the benefit and use of the community, however we are unable to provide support for its use or modification.

You are not granted rights or licenses to the trademarks of the CGPS or any party, including without limitation the
Epicollect5 name or logo.
If you fork the project and publish it, please choose another name.
