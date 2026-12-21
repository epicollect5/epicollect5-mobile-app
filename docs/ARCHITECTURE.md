# App Architecture

This document describes the overall architecture of the Epicollect5 mobile app codebase and the main runtime flows across its two execution targets:

- **Native mobile app**: Ionic + Vue + Capacitor, with local SQLite storage and offline-first workflows
- **PWA**: Ionic + Vue running in the browser, with server-backed project and entry flows

The architecture is intentionally split early at boot. After platform detection, the app follows two materially different paths for data loading, routing assumptions, persistence, and save/upload behavior.

## Build Targets

The app is built with Vite into two deployment artifacts selected by the `VITE_MODE` environment variable:

- **`WEBVIEW`** (native scripts: `native:*`, `android:*`, `ios:*`): a web bundle copied into the Capacitor native shell via `npx cap copy`, producing the mobile app.
- **`PWA`** (website scripts: `pwa:*`): a plain **static** web bundle deployed to the project website. Despite the name, this target ships **no service worker, web app manifest, or offline support** — the label is historical. Do not add `serviceWorker` / `workbox` / `manifest` behavior unless explicitly requested.

Build-time effects of `VITE_MODE=PWA`:

- Alias stubs replace `src/services/entry/fake-answer-service` and the `an-array-of-*` word-list packages with empty modules, keeping the public web bundle lean (the in-app demo/fake-answer generator is disabled on web).
- `VITE_MODE` also drives runtime branching in `src/router/index.js` and `src/services/init-service.js` (URL-driven web flow vs native flow).

Both targets split the bundle into an `app` chunk plus vendor chunks named by family. Native keeps stable, unhashed filenames for self-managed versioning (`app.js`, `vendor-common.js`, ...); the PWA names its chunks with a content hash (`app-<hash>.js`, `vendor-vue-<hash>.js`, ...) and resolves them through the build manifest, so the server shell can cache-bust without a query string.

That divergence is deliberate. The native bundle is loaded from the local WebView inside the app package and replaced atomically whenever the app is installed or updated, so it has no shared HTTP cache to bust: stable names are enough, and a new build never collides with a cached one. The PWA is fetched over the web from a cache-hitting origin, which is what its content hashes and manifest exist for. Native is therefore intentionally left on `manualChunks` rather than moved onto the PWA's `codeSplitting` groups — its chunks don't need to be named or hashed for caching, and the stylesheet-ordering constraint below only affects the web target.

Each target writes to its own output directory (`dist/native`, `dist/pwa`), so the two builds coexist. Only the PWA emits `.vite/manifest.json`; the server shell reads it and links the hashed entry plus every stylesheet in the manifest's chunk order. That order is why Ionic's global CSS (`@ionic/vue/css/*`) is kept in the `app` chunk, ahead of the brand `:root` overrides in `src/theme/variables.css`: split into `vendor-ionic` it loads on its own later `<link>` and Ionic's default `--ion-color-primary` (#0054e9) overrides the brand purple.

## Supported Platforms

Both targets run on a current, deliberately narrow device matrix. Code may rely on any capability this matrix provides; anything outside it is not supported and must not shape the app.

| Target | Minimum | Defined in |
| --- | --- | --- |
| Android (native) | Android 10, API 29 | `minSdkVersion = 29` in `android/variables.gradle` |
| iOS (native) | iOS 16.0 | `IPHONEOS_DEPLOYMENT_TARGET = 16.0` in `ios/App/App.xcodeproj/project.pbxproj`, `platform :ios, '16.0'` in `ios/App/Podfile` |
| PWA | Chrome/ChromeAndroid/Edge 89+, Firefox 79+, Safari 16+, iOS 16+ | `.browserslistrc` |
| Native build tooling | Xcode 27+, Android Studio 2026.1.4+ | Capacitor 9 migration guide |

Pinned tooling versions: AGP 9.4.1 (`android/build.gradle`), Gradle 9.8.2 (`android/gradle/wrapper/gradle-wrapper.properties`) and Node 24.x (`engines` in `package.json`).

Consequences of that floor:

- **OS floor vs browser floor.** `minSdkVersion = 29` is the oldest OS the app installs on; `.browserslistrc` is the browser the code is written for. On Android they diverge: an Android 10 device's own WebView is Chromium 74, and Play Store updates are what bring it to the ChromeAndroid 89 target. A device stuck below that runs something we do not support. On iOS the floors coincide (`iOS 16` = Safari 16).
- **Build baseline.** The bundle is built with `target: 'es2020'` (`vite.config.js`), so ES2020 syntax is assumed everywhere: optional chaining, nullish coalescing, `BigInt`, `Promise.allSettled`, plus ES2019 features such as `Array.prototype.flat`.
- **WebAssembly** is available (Chromium 57+, Safari 11+), which is what allows PCRE2 to run in-app (see *Answer Regex Evaluation*). The bundled engine raises that floor further — pcre2-wasm (Emscripten) requires Chrome 85, Firefox 79 and Safari 15 — which is why `.browserslistrc` names Firefox 79 rather than the older 75. All three dependency minimums sit inside the declared matrix.
- **`.browserslistrc` is a policy, not an enforcement point.** Vite builds against `build.target`, esbuild does not consult browserslist, and no `autoprefixer`, `babel` or `lightningcss` is installed, so nothing currently consumes the file. It remains the declared bound for scoping a bug report and the targets a future post-processor would read.
- **The syntax floor is lower than the support floor.** The emitted bundle parses on Chromium 80, Safari 13.1 and Firefox 74, so a browser between those and `.browserslistrc` may well run the app but is out of scope. Below ES2020 syntax it fails to parse `app.js` outright — the intended failure mode, not a case to degrade around.
- `Intl` and modern DOM APIs available to both WebViews are fair game.

Treat the PWA bound as real: a report from a browser below it is out of scope, and a failure inside it is a defect. Because these are guarantees rather than hopes, a capability from this list cannot be "missing" on a supported device. When one fails there, treat it as a defect in our code, packaging or policy — report it and let it fail visibly, instead of building a silent fallback that hides it for months. If a genuine lower bound is ever needed (older Android, an embedded browser), it must be added to this table first, with the version that motivated it.

## Known Issues

Known platform defects that force a deliberate exception in the app. They are not supported configurations, and none of them may grow into a general fallback or a device-class degradation.

### WebAssembly unavailable in a JIT-less iOS WebView (Lockdown Mode; iOS 18.5 WKWebView defect)

**Symptom.** A WKWebView realm can report the `WebAssembly` global as missing (`Can't find variable: WebAssembly`). The bundled PCRE2 engine then cannot instantiate, so regex validation is skipped for the whole session: import validation classifies patterns as `engine-unavailable`, and answers are accepted without regex evaluation (see *Answer Regex Evaluation*).

**Causes.** iOS provides WebAssembly only through the JIT. Lockdown Mode (iOS 16+) disables JIT compilation by design, so on any iOS version with it enabled the global is missing; iOS 18.5 WKWebView realms have also been reported to lose the global. There is no API exposing Lockdown Mode to web content or to the app, so the missing global is the only signal available.

**What the app does.** It treats `platform === ios && typeof WebAssembly === 'undefined'` as the Lockdown Mode proxy:

- the engine is still attempted twice before latching (`MAX_ENGINE_ATTEMPTS`), the failure is still logged with `console.warn`, `isAvailable()` still returns `false`, and `validatePattern()` still throws `RegexEngineUnavailableError` with the original cause;
- the `regex: PCRE2 engine init failed` Rollbar report is skipped, because a deliberate device configuration the user can undo is not a defect to page on;
- an import refused in that state shows a Lockdown Mode alert (with Apple's *About Lockdown Mode* link) instead of the generic unverifiable alert, and the `project import: pattern unverifiable without PCRE2` report is skipped as well;
- import validation still refuses patterns as `engine-unavailable`, and answers on an already-imported project are still accepted without regex evaluation.

The user can undo it by turning Lockdown Mode off or allowing Epicollect5 (Settings → Privacy & Security → Lockdown Mode → Customise Websites → Apps); once the global is back, everything behaves normally.

**Scope.** The suppression is keyed on the missing `WebAssembly` global on iOS, never on the OS version, and it must not be widened to Android or to failures where WebAssembly is present: those are defects and must be reported. Since Lockdown Mode cannot be detected directly, a WebKit defect that removes only the global on iOS is indistinguishable from Lockdown Mode and is not reported either: that is the accepted cost of the proxy. Do not reintroduce a version-exact exception.

**Platforms not covered.** The proxy is scoped to `platform === ios`. An iOS PWA reports `platform === pwa`, and macOS has Lockdown Mode too, which disables JIT in Safari: those realms keep the generic alert and the Rollbar reports. This is deliberately out of scope for now.

See `docs/LOCKDOWN-MODE.md` for the full explainer (why WebAssembly is used, why it is safe, Lockdown Mode mechanics and how to allow the app).

## High-Level Architecture

```mermaid
flowchart TD
    A[src/main.js] --> B[Detect device/platform]
    B -->|Native| C[Open SQLite DB]
    B -->|PWA| D[Resolve server URL]

    C --> E[Run DB create + migrations]
    E --> F[Load local settings, bookmarks, user, demo project]
    F --> G[Load projects from local DB]

    D --> H[Fetch project from internal API]
    H --> I[Initialise project model in memory]
    I --> J[Set up add/edit entry flow from URL]

    G --> K[Router pages]
    J --> K
    K --> L[Question components]
    L --> M[Entry/branch services]
    M --> N[Database or HTTP APIs]
```

## Main Layers

### 1. Application Shell

Core responsibilities:

- Bootstraps Vue, Ionic, and Pinia
- Detects whether execution is `PWA` or native
- Registers global components
- Initializes persistent state before `app.mount()`

Primary file:

- `src/main.js`

Key behavior:

- The app uses an async IIFE in `main.js` so boot logic completes before the app mounts.
- `rootStore.isPWA` is derived from `device.platform === PARAMETERS.PWA`.
- The boot path diverges immediately after platform detection.

**Server URL resolution** (`src/main.js`, `src/services/init-service.js`, `src/pages/Settings.vue`):

- When `PARAMETERS.DEBUG` is falsy (production builds), `DEFAULT_SERVER_URL` is forced to `PRODUCTION_SERVER_URL` at boot
- The server URL input in Settings is only visible when `PARAMETERS.DEBUG` is truthy or the Easter Egg project is active
- Each project stores its own server URL when downloaded; uploads always go to the originating server via `projectModel.getServerUrl()`
- Resolution priority: project's stored URL → `rootStore.serverUrl` (from DB or default)

### 2. Router Layer

Primary file:

- `src/router/index.js`

Behavior:

- Routes are built differently depending on `VITE_MODE`.
- **PWA routes** are narrow and URL-driven.
- **Native routes** expose the full multi-page app shell.
- Native mode includes a router guard that redirects reloads back to the projects page, because direct reload of nested screens is not treated as a supported navigation entry point.

### 3. State Layer

Pinia is the singleton state backbone.

Stores:

- `src/stores/root-store.js`: global runtime state, modal state, route params, progress, user, platform flags
- `src/stores/db-store.js`: database handle, DB version, entry ordering preferences
- `src/stores/bookmark-store.js`: bookmarks cache and sorting

Practical role of each:

- `rootStore` acts as both app state and a message bus between pages, services, and modal flows.
- `dbStore` owns the live SQLite handle in native mode.
- `bookmarkStore` caches bookmark rows for quick UI access.

### 4. Model Layer

Models are mutable singleton domain objects, not classes.

Primary models:

- `src/models/project-model.js`
- `src/models/form-model.js`
- `src/models/entry-model.js`
- `src/models/branch-entry-model.js`

Responsibilities:

- Hold the currently active project structure in memory
- Expose form/input traversal helpers
- Hold the currently edited entry or branch entry shape

Important distinction:

- **Models are stateful domain containers**
- **Services are operational logic**

### 5. Service Layer

The service layer is organized by concern, mostly as exported object literals.

Major groups:

- `src/services/database/`: SQLite create/select/insert/update/delete/migrate, including `deleteRemoteEntries()` for cleaning up remote entries before re-download
- `src/services/entry/`: entry editing, answer handling, jumps, media handling, save behavior
- `src/services/filesystem/`: media directories, temp/persistent storage, file writes/moves/deletes
- `src/services/auth/`: login providers and auth workflows
- `src/services/utilities/`: versioning, downloads, JSON transforms, bookmarks, location, Rollbar, misc helpers
- `src/services/web-service.js`: HTTP boundary for project fetch, uploads, downloads, PWA endpoints

## Runtime Split: Native vs PWA

```mermaid
flowchart LR
    A[Boot] --> B{isPWA?}
    B -->|No| C[Native flow]
    B -->|Yes| D[PWA flow]

    C --> C1[Open DB]
    C1 --> C2[Create tables]
    C2 --> C3[Migrate schema]
    C3 --> C4[Load settings, JWT, bookmarks]
    C4 --> C5[Projects page from local DB]

    D --> D1[Read URL path and query]
    D1 --> D2[Resolve server URL]
    D2 --> D3[Fetch project JSON]
    D3 --> D4[Initialise projectModel]
    D4 --> D5[Setup add/edit entry from URL]
```

## Native App Architecture

### Boot Flow

The native flow is offline-first and database-centric.

Sequence:

1. `initService.getDeviceInfo()` detects platform
2. `initService.getAppInfo()` and language settings are loaded
3. `initService.openDB()` opens SQLite
4. `createDatabaseService.execute()` creates base tables
5. `initService.getDBVersion()` reads `settings.db_version`
6. `initService.migrateDB()` applies `ALTER TABLE` migrations
7. Media directories are created on device
8. Server URL, bookmarks, entry ordering, text size, error collection preference, and JWT are loaded
9. Demo project insertion and temp-table cleanup run
10. App mounts and routes into the projects flow

```mermaid
sequenceDiagram
    participant Main as main.js
    participant Init as initService
    participant DB as SQLite
    participant Create as createDatabaseService
    participant Migrate as databaseMigrateService
    participant Stores as Pinia Stores

    Main->>Init: getDeviceInfo()
    Main->>Init: getAppInfo(), getLanguage()
    Main->>Init: openDB(platform)
    Init-->>Main: db handle
    Main->>Create: execute(db)
    Create->>DB: CREATE TABLE IF NOT EXISTS ...
    Main->>Init: getDBVersion()
    Main->>Init: migrateDB()
    Init->>Migrate: execute(dbVersion)
    Migrate->>DB: ALTER TABLE ...
    Main->>Stores: set db, dbVersion, bookmarks, user, prefs
    Main->>Main: mount app
```

### Data Model in Native Mode

Primary persistence model:

- Project definitions are stored locally in SQLite
- Entries, branch entries, media metadata, unique answers, settings, bookmarks, and users are also local
- Question answers are saved locally first, then uploaded later

Operational consequences:

- The app remains usable without network connectivity
- Upload and download are explicit user flows
- Entry sync state is tracked per row

### Native Navigation Model

Typical user path:

1. `Projects.vue` lists local projects
2. Selecting a project writes `rootStore.routeParams`
3. `Entries.vue` loads the project and entry list for a form
4. `EntriesAdd.vue` runs question-by-question editing
5. `EntriesUpload.vue` or `EntriesDownload.vue` handles server sync

`rootStore.routeParams` is the key cross-page handoff mechanism.

### Hardware Back Button (Android)

Hardware back is enabled globally via `IonicVue: { hardwareBackButton: true }` (`src/main.js:76`).

All pages use `useBackButton(10, handler)` from `@ionic/vue` at priority `10` and delegate to the same method the toolbar back button calls. `src/router/index.js:127-133` enforces `router.replace()` everywhere (never `push()`) so hardware back mirrors UI back navigation.

Per-page delegation (all at priority `10`, registered at `setup()`):

- `Projects.vue:164` → `confirmSingle()` → `App.exitApp():170` (only exit case)
- `ProjectsAdd.vue:172` → `goToProjectsList():103` (also guards while a project is being added/downloaded, see below)
- `Entries.vue:581` → `goBack():410` (also guards `isExportModalActive`, see below)
- `EntriesAdd.vue:769` → `prev():586` → `quitEntry()` / `handlePrev()` with modal guards
- `EntriesView.vue:305` → `goBack():228`
- `EntriesViewBranch.vue:231` → `goBack():170`
- `EntriesUpload.vue:586` → `goBack():529`
- `EntriesDownload.vue:252` → `goBack():182` (also guards `promptOpen`, see below)
- `EntriesErrors.vue:437` → `goToUploadPage():201`
- `Settings.vue:355` → `goBack():257`
- `Profile.vue:166` → `goBack():138` (unguarded)

**Modal suppression:** `src/pages/EntriesAdd.vue:773-790` suppresses back while a modal owns the UX, mirroring the toolbar guard pattern:

```js
if (state.isFetching) return false;
if (rootStore.isAudioModalActive) return false;        // src/stores/root-store.js:54
if (rootStore.isVideoEncodingModalActive) return false;// src/stores/root-store.js:56
if (rootStore.isLocationModalActive) return false;     // src/stores/root-store.js:55
methods.prev();
```

Add any new modal flag here (e.g. `isCameraPreviewModalActive` when `feature/camera-preview` lands — that modal closes via Ionic overlay `backdropDismiss:true` `src/use/questions/photo-take.js:115` while the page handler is suppressed via the flag).

**Known gaps fixed in this doc baseline:**

- `isExportModalActive` (`src/stores/root-store.js` / `src/services/notification-service.js`) — progress export modal `backdropDismiss:false`. Guard now in `src/pages/Entries.vue` (`if (rootStore.isExportModalActive) return false`) so back does not navigate away with the modal open.
- `isProjectUpdating` / `isProjectUpdateModalActive` — project updater modal `backdropDismiss:false` with no close affordance until done. Same `Entries.vue` back handler suppresses back for the whole update, since `versioningService.updateProject()` cannot be cancelled and leaving would orphan model/DB mutations.
- `EntriesDownload` `promptOpen` (`src/pages/EntriesDownload.vue:141,185`) — handler now mirrors `goBack()` (`if (state.isFetching || state.promptOpen) return`).
- `ProjectsAdd` project add (`src/pages/ProjectsAdd.vue`) — `addProject()` keeps the shared `projectModel` and the global progress dialog in use until it navigates on its own. Back now returns `false` while `isAddingProject` (and the toolbar back is a no-op), so leaving mid-download cannot orphan that state or double the navigation.

No `App.addListener('backButton')` is used; native back is solely `useBackButton`. All handlers share priority `10`, so registration order determines tie-break — keep guards in sync with their `goBack`/`prev` early returns and prefer `onIonViewWillEnter/Leave` if priority ordering ever matters.

## Android Edge-to-Edge

### Plugin Ownership

`@capawesome/capacitor-android-edge-to-edge-support` is the single owner of Android edge-to-edge behavior. It is pinned to **exact 8.0.6** in `package.json` (no caret) and asserted by `tests/unit/edge-to-edge.spec.js`.

### Why 8.0.6 Is Mandatory

Version **8.0.7+** computes this in `EdgeToEdge.applyInsetsInternal`:

```java
int bottomMargin = keyboardVisible ? 0 : Math.max(imeInsets.bottom, systemBarsInsets.bottom);
```

The comment above it claims "the system already resizes the window for the keyboard". That held before Android 15; with edge-to-edge enforced the OS keeps the window full-screen and only dispatches the IME inset, so `0` leaves the WebView under the keyboard. 8.0.7 also cut the top margin to `SDK_INT >= 35 ? ... : 0`, pushing the WebView under the status bar on Android < 15. 8.0.8 restored the top margin with runtime detection but never touched the keyboard.

8.0.2-8.0.6 all used an IME-based bottom margin and are safe. 8.0.6 is the newest of those and additionally carries the 8.0.4 external-keyboard fix, which preserves the navigation-bar inset when the visible IME is smaller than the nav bar.

### Upstream Status

[capawesome-team/capacitor-plugins#847](https://github.com/capawesome-team/capacitor-plugins/issues/847) is this exact keyboard bug, filed against 8.0.8 (still `latest`) and **closed as not planned** on 2026-08-08. Do not wait for an upstream fix.

### Why Nobody Else Resizes

`capacitor.config.json` sets `SystemBars.insetsHandling: "disable"`, which the plugin installation guide requires - and which removes every other resize path:

- Capacitor core bails: `@capacitor/android` `SystemBars.java:195-197` returns immediately on `disable`, so it applies no padding and injects no `--safe-area-inset-*`.
- `@capacitor/keyboard` bails too: `Keyboard.java:151-155` returns early because `isSystemBarsPluginPresent()` is always true in Capacitor 8.
- The plugin's assumption that something else already resized the window is therefore wrong, and `bottomMargin = 0` is all that remains.

The plugin is single-owner by construction, not by preference: any Capacitor or plugin bump must re-verify keyboard behavior on Android 16.

### Why Not Capacitor Core SystemBars

The Capacitor core `SystemBars: { insetsHandling: "css" }` migration was rejected. On affected Android 10 and older WebViews, CSS receives `0px` for top/bottom insets, so header, drawer, and footer CSS cannot fix native status-bar and navigation-bar underlap.

**That reason is now stale.** Capacitor 8.4.0 extended the injected `safe-area-inset-*` variables to API levels <= 34 ([#8424](https://github.com/ionic-team/capacitor/pull/8424)) and made `insetsHandling: "disable"` actually respected ([#8481](https://github.com/ionic-team/capacitor/pull/8481)). This app runs Capacitor 9 and `index.html` already sets `viewport-fit=cover`, so the prerequisites for the core path are met.

### Configuration

- `capacitor.config.json`: `SystemBars.insetsHandling` is set to `"disable"` so Capacitor core does not inject CSS insets.
- `capacitor.config.json`: `EdgeToEdge.backgroundColor` is set to `#5b357f` (app purple) for the status/navigation bar overlays.

### Status Bar Icon Appearance

The status bar background is always the purple overlay, so its icons must stay light. `MainActivity.onWindowFocusChanged` reasserts `WindowInsetsControllerCompat.setAppearanceLightStatusBars(false)` every time the window regains focus (`android/app/src/main/java/uk/ac/imperial/epicollect/five/MainActivity.java`; the `androidx.core:core` dependency it needs is declared explicitly in `android/app/build.gradle`).

`StatusBar.style` and `SystemBars.style` are `"DARK"` in `capacitor.config.json` (light icons), but plugins apply that only when they load. The camera, gallery, barcode and video activities launched by native plugins can leave their own icon appearance behind on return, flipping the icons to dark on an unchanged purple bar (reported on Android 10 and 17). The focus hook is used instead of a JS `App` resume listener because it runs deterministically after the returning activity, with no WebView race; it lives in `MainActivity` rather than a plugin because Capacitor plugins get `handleOnResume`, not a window-focus hook. `MainActivity` is app-owned, so `cap sync` and Capacitor updates do not overwrite it.

### Geometry Dependencies

- `src/components/modals/ModalCameraPreview.vue:_start`: sizes the native camera layer to the WebView rect (`window.innerWidth` x `window.innerHeight - topInsetDp`, where the inset comes from the camera plugin's `getSafeAreaInsets()`). The layer renders in front of this plugin's purple status-bar overlay, so a full-height layer would cover that strip with the live feed; the reduced height leaves the strip to the overlay. Changing the plugin or removing it will break camera-preview alignment.

### Cost of Removing the Plugin

Removing the Capawesome plugin would cause:

- Keyboard regression: fullscreen keyboard buries GROUP inputs.
- Bottom-anchored UI overlap: footer, toast, and drawer content collide with navigation controls.
- Status-bar underlap: header and routed content render behind the status bar.
- Camera-preview geometry rework: `ModalCameraPreview.vue` relies on plugin-controlled native layer positioning.

### Migration Path

Both options are gated on device evidence - see `docs/workflows/qa.md`, Baseline Regression Suite:

- **Core-first (preferred once verified).** Drop the plugin, set `SystemBars.insetsHandling: "css"`, and finish the inset CSS prototyped on `spike/core-insets-from-master` (`d10bd42`, `5da2e26`).
- **Fork.** Fork the plugin at 8.0.8 and restore the IME bottom margin on top of its runtime top-inset detection. The repo already vendors dependencies through its own org (`github:epicollect5/...` in `package.json`), but a fork defers the coupling rather than removing it.

## iOS Keyboard and Safe Area

`ios/App/App/App.swift` hosts the bridge in SwiftUI and must ignore only the container safe areas:

```swift
CapacitorView().ignoresSafeArea(.container)
```

The Capacitor 9 template ships bare `.ignoresSafeArea()`, which ignores the keyboard region as well. SwiftUI then keeps the WKWebView at full height while the keyboard is visible and undoes `@capacitor/keyboard`'s `resize: "native"` frame change, so an input near the bottom - a GROUP question input, the Add Project field, the Projects list - stays hidden behind the keyboard and does not scroll into view while typing. `.container` still draws the WebView under the status bar and home indicator, but lets SwiftUI reserve space for the keyboard. Any template regeneration or `npx cap migrate` must not reintroduce the bare modifier.

This is iOS-only. On Android, keyboard geometry belongs to the edge-to-edge plugin above; `@capawesome/capacitor-android-edge-to-edge-support` has no iOS implementation and is not involved.

## Native Night Mode (Theme)

The Settings theme (Light / Dark / System) must drive **native** UI as well as the web layer: date/time pickers, dialogs and other OS-rendered controls follow the in-app choice, not the device theme. Orchestration lives in `src/services/theme-service.js`.

### Plugins

Both native platforms ship the same JS contract via the github-only npm
package `@epicollect5/capacitor-plugin-theme`
(`github:epicollect5/capacitor-plugin-theme`, pinned — never the npm
registry): `registerPlugin('Theme')` → `setTheme({ theme })`, where `theme`
is the `light` | `dark` | `system` preference passed straight through.

| Platform | Source | Mechanism |
|---|---|---|
| Android | npm `android/.../plugin/theme/ThemePlugin.java` | `AppCompatDelegate.setDefaultNightMode(...)` (must run on the main thread) |
| iOS | npm `ios/Plugin/ThemePlugin.swift` (+ tint pinning) | `window.overrideUserInterfaceStyle` on the bridge window |

Both platforms auto-register npm-installed plugins on `cap sync`/`copy`
(iOS `packageClassList`, Android `capacitor.settings.gradle` +
`capacitor.plugins.json`, iOS `Podfile` via the `.podspec`), so there are no
local plugin sources, no ensure script, and no manual `MainActivity`
registration. `tests/unit/theme-plugin-registration.spec.js` fails the normal
test gate if the dep ever unpins from github, if local copies creep back, or
if either platform stops auto-registering the package.

The JS call is guarded by `PARAMETERS.ANDROID` / `PARAMETERS.IOS`; the PWA never calls either plugin. Known limits: system-server UI (runtime permission prompts, share sheet) always follows the device, on both platforms. The Android splash (`android/app/src/main/res/values-night*`) also follows the device night mode, not the in-app setting: it resolves at process start, before the Theme plugin applies the saved choice — so a Light-setting user on a dark device briefly sees the dark splash, and vice versa. Splash-only, accepted behavior.

### iOS registration note

Capacitor does **not** auto-discover iOS plugins: `CapacitorBridge.registerPlugins()` only registers classes listed in `packageClassList` of `ios/App/App/capacitor.config.json`. That list is regenerated from npm-installed plugins on every `cap copy`/`sync`, which is exactly why the plugin lives in its own npm package instead of as local sources — a locally-declared class would be silently dropped.

Failure symptom if the registration is lost: no crash — the JS fire-and-forget `.catch` swallows the rejection — but native iOS controls silently stop following the in-app theme (they follow the device instead). Look for `Theme sync failed` in the console.

### Wheel selector

TIME questions with seconds (`HH:mm:ss`, `hh:mm:ss`, `mm:ss`) use the
**`epicollect5-wheel-selector`** Cordova plugin
(`git+https://github.com/epicollect5/epicollect5-wheel-selector.git`, pinned by
tag), our standalone copy of `jasonmamy/cordova-wheel-selector-plugin` 1.1.7.
It keeps the original plugin id (`cordova-wheel-selector-plugin`) and the
`window.SelectorCordovaPlugin` API. The plugin receives the resolved
`light`/`dark` theme from `datetime-picker-service.getWheelTheme()` and forces
that interface style on its views, so it follows the in-app theme even if the
window style changes later. On iOS 26+ it draws its own capsule actions because
the old 44pt toolbar clipped the trailing action. `FORK.md` in that repository
records the base, the patch set and the merge policy; upstream is unmaintained.

## PWA Architecture

### Boot Flow

The PWA path is server-driven and URL-driven.

Sequence:

1. Read `window.location.pathname` and query params
2. Validate the path segment (`add-entry` or `edit-entry`)
3. Resolve `rootStore.serverUrl`
4. Load language resources for PWA
5. Fetch project definition from internal API via `webService.getProjectPWA()`
6. Initialise `projectModel` with server data
7. Determine whether the user is adding/editing a hierarchy entry or branch entry
8. Use `setupPWAEntry()` to prepare `entryService` or `branchEntryService`
9. Seed `rootStore.routeParams` for the question flow

```mermaid
sequenceDiagram
    participant Browser as Browser URL
    participant Main as main.js
    participant Web as webService
    participant Project as projectModel
    participant Setup as setupPWAEntry

    Browser->>Main: path + query params
    Main->>Main: validate route shape
    Main->>Web: getProjectPWA(projectSlug)
    Web-->>Main: project payload
    Main->>Project: initialisePWA(data)
    Main->>Setup: setupPWAEntry(add/edit, isBranch)
    Setup-->>Main: formRef + prepared entry service
    Main->>Main: mount app
```

### Data Model in PWA Mode

Persistence is intentionally lighter:

- The current project structure lives in memory
- Entry editing is orchestrated in memory
- Existing entries are fetched from the server when editing
- New hierarchy entries are uploaded directly
- New local branch entries can be temporarily queued in `rootStore.queueTempBranchEntriesPWA`

Branch editing has two modes:

- `PWA_BRANCH_LOCAL`: branch entries are attached to a hierarchy entry being edited in the same session
- `PWA_BRANCH_REMOTE`: a branch entry is being edited directly through a URL-backed server flow

### PWA Routing Model

The URL is the source of truth.

Supported route shapes:

- `/project/:project_slug/add-entry`
- `/project/:project_slug/edit-entry`
- `/project/:project_slug/add-entry/branch`

Query params carry operational context such as:

- `uuid`
- `form_ref`
- `parent_form_ref`
- `parent_uuid`
- `branch_ref`
- `branch_owner_uuid`

### Media Preview Loading (and the Discarded Blob Cache)

Media questions render through a single `Dropzone.vue` instance per question, and the one-live-question model remounts it on every prev/next navigation. Each remount rebuilds the media tag, which re-requests the file. The server sends proper cache headers (photos hourly, or immutable when versioned; the streamed audio/video responses carry the same policy — `ToMediaStreamLocalMacro`/`ToMediaStreamS3Macro` in the server repo), and a per-filename `timestamp` buster is appended only when an actual replacement upload lands, so a same-name replacement can never replay old bytes. Preview URLs are otherwise stable across mounts: no per-navigation cache busting.

Despite that, browsers do not reliably reuse the responses across navigations: the media stack probes with a `Range` request and audio/video come back as **206 partial responses, which Chromium does not consistently serve from cache on a later mount** — empirically a back pass can hit the cache and the very next pass re-download everything. Browser DevTools' "Disable cache" option defeats the whole layer during QA and makes every navigation re-download by design; that is expected, not a defect.

An in-session **blob preview cache** was built to close that gap (module-level bounded LRU of 6 object URLs, shared in-flight downloads, generation counters invalidating a replaced file's cached and stored keys) and was discarded twice — once when the refetch turned out to be DevTools-driven, once as a deliberate trade-off. The reasons, for the record:

- **One-way navigation.** The dominant flow is fill → next → save. The cache pays its cost on every view (on a cache miss the media tag streams the endpoint URL *and* a background `fetch` warms the blob — a double download of the same file), while the benefit only appears on back-navigation.
- **Blob-only first view would trade streaming for memory.** Serving the tag from a blob URL requires the whole file in memory first: a 25 MB video on a field network would show a spinner until fully downloaded instead of streaming progressively.
- **Memory bound.** Worst case 6 × 25 MB of blob storage. Chromium pages large blobs to disk rather than pinning the heap, but the session still accumulates disk-backed temp files that only `revokeObjectURL` releases.
- **Keeping the component mounted (KeepAlive) was rejected as the structural alternative.** The one-live-question model — jumps rewriting the flow, `onQuestionMounted` driving the loader/dialog/introspection, navigation guards — depends on real mount/unmount. Keeping N question trees alive would need activation-time re-sync in every question component and pin more memory (component trees plus media buffers) than the blobs ever would.

Decision: rely on the browser cache plus stable, busted-only-on-replacement URLs, and accept a re-download when the browser declines to reuse the response. Re-introducing the blob cache is a contained change if navigation patterns ever shift toward heavy back-and-forth (the removed implementation is recoverable from git history), and the first dial to try then is a type-aware cap rather than a fixed entry count.

## Project Structure Lifecycle

Project structure is normalized into the in-memory `projectModel`, which the rest of the app treats as the canonical schema for form traversal.

Sources:

- Native: local DB row with `json_extra` and `mapping`
- PWA: server payload from `webService.getProjectPWA()`

Supporting services:

- `src/services/project-extra-service.js` generates the `project_extra` structure
- `src/services/project-mapping-service.js` generates or validates the project mapping

`projectModel` responsibilities:

- Form order traversal
- Input lookup by ref or index
- Group and branch structure lookup
- Project metadata lookup
- Media-question discovery

## Answer Regex Evaluation (PCRE2 in WASM)

Question `regex` values are authored and validated server-side with PHP's **PCRE** engine (the Laravel API accepts a project definition only if `preg_match` compiles it). The app must therefore judge answers with the same engine, not with JavaScript's `RegExp`.

### Why `pcre2-wasm`

JavaScript's engine disagrees with PCRE in two ways, both of which were observed in production:

- **It refuses patterns PHP accepts.** Possessive quantifiers (`^[0-9]{3}+$`), atomic groups, inline modifiers (`(?i)`), `(?P<name>)`, conditionals, branch resets, recursion/subroutines (`(?R)`, `(?1)`, `(?&name)`, `(?P>name)`), `(?(DEFINE))`, backtracking control verbs (`(*SKIP)(*FAIL)`), callouts (`(?C)`) and `\g{name}` all throw a `SyntaxError`. Project `30686` (`^[0-9]{3}+$` on Android 98.5.7) made every answer to that question unvalidatable, so the entry could not be saved.
- **It silently reinterprets patterns it does accept.** `\A`, `\z`, `\Z`, `\G`, `\K`, `\R`, `\h`, `\H`, `\N`, `\V`, `\X`, `\C`, `\e`, `\p{...}`, `\P{...}`, `\Q...\E`, `\g`, `\x{...}` and POSIX classes (`[[:alpha:]]`) are identity escapes or plain characters in JavaScript. Such a pattern compiles and then matches the wrong text, which is worse than failing.

Alternatives that were considered and rejected:

- **Translate PCRE to JavaScript.** Lossy and unbounded: possessive/atomic semantics, recursion and branch reset have no faithful JavaScript equivalent.
- **Restrict definitions server-side to the JavaScript subset.** Breaks existing projects, and cannot stop a definition authored outside the API (third-party tools, hand-written JSON) from reaching the client.
- **Reject at import only.** Devices already holding an affected project keep failing until the project is re-published and re-downloaded.

### How it is wired

`src/services/validation/regex-service.js` is the only module that touches the engine; every other caller goes through it.

- **Lazy singleton init.** The WASM module is created on first use (~100–300 ms), not at boot, and `isAvailable()` reports `false` on devices where it cannot load. The module is reached through `loadPcre2Module()` (`@/services/validation/pcre2-module`, aliased per build flavour): PWA builds import it dynamically, so its Emscripten file — which embeds the WASM binary and dominates the bundle — ships in its own chunk (`vendor-pcre2.js`, ~630 kB raw / ~115 kB gzip) fetched on first use, and a project without regex questions never downloads it; the engine warm-up below doubles as that fetch. Native builds import it statically, so the engine ships inside the app bundle exactly as before the PWA split. `PATTERN_FLAGS` and `PCRE2MatchError` are captured when the module resolves; `isMatchLimitError()` returns `false` when the module never loaded (not a match-limit verdict, and `instanceof null` would throw).
- **`FLAGS.UTF` only.** Multi-byte answers are matched as characters rather than bytes, while `\d`/`\w`/`\s` stay ASCII because `FLAGS.UCP` is not set. This is not byte-for-byte parity with a server-side `preg_match` compiled without the `u` modifier: there `.` and quantifiers count bytes, so the two engines can disagree on a non-ASCII answer (`.`, `^.$` and length ranges are where it shows). UTF mode stays on because patterns may legitimately use `\p{...}` or `\x{...}`, which require it, and because matching half a character is never the intent. Do not add `FLAGS.UCP` without changing how projects are validated server-side. The server validates with `(*UTF)` (UTF mode, no UCP), so `FLAGS.UTF`-only is the matching configuration; keep it that way for parity.
- **Backtracking limits.** `matchLimit: 1000000` / `depthLimit: 500` on every match, so a pathological definition throws (`PCRE2MatchError`) instead of hanging the UI. A limit hit is not a verdict on the answer: the engine compiled the pattern and then could not decide, so the answer is accepted rather than rejected — blocking the user over a definition defect is the failure this change exists to remove, and a partial match is not a match. It is warned once per pattern and reported to Rollbar as `regex: answer accepted without evaluation` with `matchLimitHit: true` only for the match limit (code `-47`; a depth-limit hit is reported with the flag `false`, since needing more recursion than `depthLimit` allows is a different defect), because a release build strips `console.warn` and the rule would otherwise stop applying silently. Any other evaluation failure reaches the same context with `matchLimitHit: false`: the pattern is at fault in both cases, never the device.
- **Bounded compiled-pattern cache.** Compiled patterns allocate WASM memory, which is only released by `destroy()`. The cache keeps the 50 most recently used patterns and destroys evicted handles; an evicted pattern simply recompiles.
- **Import validation.** `projectValidate.findInvalidRegexes()` calls `patternInfo()` (compile only, no subject) so PCRE-only syntax is accepted, while genuinely malformed patterns are rejected with `ec5_392`, the docs link and a Rollbar report carrying the project and offending inputs. Entries rejected only because the engine could not load carry `reason: 'engine-unavailable'` instead: the alert tells the user the patterns could not be checked on that device (retry, or try another device; the update flows say "updated", the add flow "added") and Rollbar gets `project import: pattern unverifiable without PCRE2`, so engine defects never pollute the broken-definition signal. A definition can have both kinds at once, and then the malformed-pattern alert wins: retrying on another device cannot fix a broken pattern. Only a failure to load the engine is classified as unverifiable — a pattern the engine loaded fine and then rejected, or a non-string value in the definition, is the definition's fault. There is no JavaScript check in this path: when the engine cannot load, every pattern is refused as unverifiable, because accepting a definition JavaScript happens to compile would enforce a different pattern at answer time — or, where answers skip enforcement, enforce nothing at all.
- **No-WASM fallback.** The supported matrix always has WebAssembly (see *Supported Platforms*), so this path is insurance against an instantiation failure — a CSP or browser policy that forbids WebAssembly compilation, memory pressure, or a defect in the engine — rather than a supported mode. A damaged bundle is not among the causes: the WASM bytes are a string literal inside the engine bundle — `app.js` in native builds, `vendor-pcre2.js` in PWA builds (fetched on demand, see *Lazy singleton init*) — so a truncated main bundle still fails to parse and takes the whole app down, while a truncated `vendor-pcre2.js` surfaces as an engine load failure through this same path rather than silently degrading. If the engine cannot load, the Regex constraint is skipped for every pattern, with one warning per pattern, and the initialisation failure is reported to Rollbar as `regex: PCRE2 engine init failed` — on every failed attempt, of which there are at most two (the sole exception is the Lockdown Mode proxy under *Known Issues*): a single retry is allowed, so a transient failure (memory pressure at boot) does not cost the whole session, and the latch after it stops a device where compilation is really blocked from retrying and re-reporting on every answer. JavaScript is never used as a stand-in, because reading a PCRE pattern with it is what produced both the false rejections and the silent false acceptances of the original bug. Import validation has no JavaScript path either: while the engine cannot load, a definition with any pattern is refused as unverifiable, so any definition imported by this build is checked before it is used. The answer-time skip is not confined to definitions that were never validated at import: an engine that cannot initialise on a later launch skips the check for every loaded definition, including one this build imported successfully, because nothing records which definitions were validated and nothing re-validates them on load. Re-adding `new RegExp(projectPattern)` to the answer path would reintroduce the bug. This skip is the one documented exception to the *Supported Platforms* rule that a capability failure must surface rather than degrade: refusing every answer to a regex question would strand every entry in the project — the defect this whole change exists to remove — while the failure itself is still surfaced — reported to Rollbar, except when the Lockdown Mode proxy under *Known Issues* applies, where it is only warned — and no answer is ever judged by a different engine.
- **Engine warm-up.** The WASM module instantiates lazily on first use (~100–300 ms), which would otherwise land inside the Next/save tap handler for the first regex answer — most visibly on long-installed projects whose import predates this feature. `initialSetup()` fire-and-forgets `regexService.isAvailable()` when the entry screen mounts and any input in the loaded project has a regex (the check is project-wide, not scoped to the form being opened — one instantiation serves every form), so instantiation overlaps the user reading the first question. The singleton memoises, so later calls and the eventual first validation reuse it; a failed warm-up changes nothing, since `isAvailable()` simply reports `false` again at validation time.

### Build-time notice for `node:module`

Both `vite dev` and `vite build` print:

```
Module "node:module" has been externalized for browser compatibility,
imported by "node_modules/pcre2-wasm/dist/pcre2.js"
```

This is expected. The Emscripten runtime imports `node:module` only inside its Node branch (`ENVIRONMENT_IS_NODE`, derived from `globalThis.process?.versions?.node`), which is false in every target we ship. The build substitutes Vite's browser-external stub, and the emitted `app.js` contains no reference to `node:module` at all. Do not "fix" it by shimming Node builtins or aliasing `node:module`: the branch is dead code in the browser, and a shim would only make a genuine Node/browser mix-up harder to see.

### Cost and known limits

The WASM binary adds **+117 kB gzip** (~+634 kB raw) to the chunk that carries the engine. Native inlines it in `app.js`, so every native load pays it; the PWA ships it in the lazily fetched `vendor-pcre2.js` (see *Lazy singleton init*), so a web project without regex questions never downloads it. Serving it as a separately fetched asset in native builds too is the next lever if that matters.

Even with PCRE2 there are deliberate differences from the old JavaScript path: PCRE's `$` also matches before a trailing newline, so `^abc$` accepts `"abc\n"` (asserted in `tests/unit/validation/answer-validate-service/text.spec.js`), and `\p{...}` and case folding follow PCRE defaults rather than JavaScript's. These are intended: the goal is to judge answers the way PHP does, not the way the previous JavaScript path did.

## Small Angle Brackets Font Subset (U+FE64/U+FE65)

Stored answers may contain `﹤`/`﹥` (U+FE64/U+FE65, *Small Form Variants* angle brackets that `getSanitisedAnswer` in `src/services/utilities/utils-service.js` stores in place of literal `<`/`>` for tag safety). They must render legibly with **zero data change**: the stored form is never transformed, and there is no sanitizer retarget, no display transform, no migration. The fix is a bundled, two-glyph font subset wired in through CSS only.

### Assets and wiring

| File | Role |
| --- | --- |
| `public/assets/fonts/small-angle-brackets.woff2` | The subset font (~1 kB, 2 glyphs), family name `EC5 Angle Brackets` |
| `public/assets/fonts/small-angle-brackets.OFL.txt` | Full OFL 1.1 text + provenance, ships in every bundle |
| `src/theme/variables.css` | `@font-face` with `unicode-range: U+FE64-FE65` and the `--ion-font-family` prepend |
| `scripts/fonts/build-small-angle-brackets.py` | Regeneration script (Python + fontTools) |

The `@font-face` declares `unicode-range: U+FE64-FE65` with `font-display: swap`, and `:root` prepends the family to Ionic's font variable: `--ion-font-family: 'EC5AngleBrackets', var(--ion-default-font)`. That single variable covers every surface on every platform: Ionic shadow components resolve `var(--ion-font-family, inherit)`, and light-DOM text inherits it because the app disables the iOS dynamic font (`--ion-dynamic-font: initial` in the same file), so `html`'s font resolves through the same stack. For all other code points the subset supplies no glyphs, so rendering is byte-for-byte the platform default; the two brackets alone come from the subset. There are deliberately no per-component rules, no font-size overrides and no JS involvement, and `public/` files are copied verbatim into each build's output directory (`dist/pwa/`, `dist/native/`), so offline rendering needs no service worker (the PWA target has none — see *Build Targets*).

### Why a subset with remapped glyphs

No font ships body-proportioned glyphs for these code points — the *Small Form Variants* block is designed small in every font that covers it. Measured against a 1000-unit em in Noto Sans CJK SC Regular: the native U+FE64 ink is 35.7% em tall with a **1 em fullwidth advance** (which is exactly the "tiny, floating in a wide gap" rendering the subset replaces); ASCII `<` in the same family is 45% tall at 55.5% advance; Droid Sans Fallback's is smaller still (29.7%). Noto Sans Symbols 2 does not cover the code points at all. The subset therefore remaps U+FE64/U+FE65 onto the family's own ASCII `<`/`>` outlines, giving brackets that sit in running Latin text exactly like the ASCII characters, and normalizes vertical metrics to Latin-typical values (hhea + OS/2, ≈ Roboto/SF proportions) so lines containing the glyphs do not grow line boxes in mixed runs.

The source is Noto Sans CJK SC Regular (© 2014-2021 Adobe, SIL OFL 1.1, `github.com/notofonts/noto-cjk`, `Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf`). The derivative is renamed `EC5 Angle Brackets` because a modified version must not carry the source family name (OFL condition 3; the source declares no Reserved Font Names — the rename makes that explicit), while the copyright and license records stay in the name table and the full license text ships alongside the font (OFL condition 2). OFL governs the font files only: the MIT license of this codebase is unaffected, and the font must not be relabeled MIT.

### When to run the script

Only when the glyph set changes (a new code point), the source font is updated, or the name/license records need a fix. It is a manual tool, never part of normal development, and is deliberately not wired into npm scripts or CI.

### How to run the script

```bash
# one-time environment (Python 3; exact tool pins in scripts/fonts/requirements.txt)
python3 -m venv venv && ./venv/bin/pip install -r scripts/fonts/requirements.txt

# download the source font at the pinned revision (not bundled in the repo)
curl -L -o NotoSansCJKsc-Regular.otf \
  https://raw.githubusercontent.com/notofonts/noto-cjk/165c01b46ea533872e002e0785ff17e44f6d97d8/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf

# verify the source against the checksum the committed asset was built from
shasum -a 256 NotoSansCJKsc-Regular.otf
# 2c76254f6fc379fddfce0a7e84fb5385bb135d3e399294f6eeb6680d0365b74b

# rebuild and verify byte-identical output
./venv/bin/python scripts/fonts/build-small-angle-brackets.py \
  NotoSansCJKsc-Regular.otf small-angle-brackets.woff2
cmp small-angle-brackets.woff2 public/assets/fonts/small-angle-brackets.woff2
```

Output is byte-stable across runs: the script loads the source with `recalcTimestamp=False` because `TTFont.save()` would otherwise stamp the build time into `head.modified` (the default is `True`). Byte-stability is defined against the pins above — rebuilding with the pinned source checksum and tool versions (`fonttools` 4.68.0, `brotli` 1.2.1) and getting anything other than the committed bytes is a defect in the script, not something to eyeball away. Building against a newer source revision or tool version legitimately produces different bytes; that is an asset update, not a defect — re-verify rendering, then update the committed font, the pins and the checksums together. After a rebuild, the only files to touch are the woff2 itself plus the OFL header/comment if glyph design or source version changed; the CSS never changes unless the family name or code point range does.

A Node-side wrapper exists (`@web-alchemy/fonttools`, real fontTools under Pyodide) but is not used: it exposes only subsetting/instancing/TTX, while this pipeline is mostly table surgery (cmap remap, metric normalization, rename), which that API cannot express. Revisit only if it matures or font regeneration becomes frequent.

## Entry Editing Architecture

The entry editor is a question-driven workflow centered on:

- `src/pages/EntriesAdd.vue`
- `src/use/questions/initial-setup.js`
- `src/use/questions/handle-next.js`
- `src/use/questions/handle-prev.js`
- `src/services/entry/entry-service.js`
- `src/services/entry/branch-entry-service.js`

### Core Pattern

`EntriesAdd.vue` does not embed the business rules for entry persistence. Instead it:

- reads current route params from `rootStore`
- delegates to `initialSetup()`
- renders the correct question component for the current input type
- delegates validation and navigation to the entry services and question helpers

### Entry Services

There are two parallel services:

- `entryService`: hierarchy entries
- `branchEntryService`: branch entries

They share a common editing shape:

- current form
- current entry object
- answer retrieval
- answer validation
- jump processing
- save behavior

```mermaid
flowchart TD
    A[EntriesAdd.vue] --> B[initialSetup]
    B --> C{isBranch?}
    C -->|No| D[entryService]
    C -->|Yes| E[branchEntryService]

    D --> F[entryModel + formModel]
    E --> G[branchEntryModel + formModel]

    F --> H[question components]
    G --> H
    H --> I[validateAnswer / processJumps]
    I --> J[saveEntry / saveEntryPWA]
```

### Question Rendering

`EntriesAdd.vue` renders one question component at a time based on `state.questionParams.type`.

Examples:

- `QuestionText`
- `QuestionInteger`
- `QuestionLocation`
- `QuestionGroup`
- `QuestionBranch`
- `QuestionPhoto`
- `QuestionAudio`
- `QuestionVideo`

The page acts as an orchestration shell. Individual input semantics live in the question components and validation services.

### Jumps, Groups, and Branches

- **Groups** are nested question sets rendered within a parent input type
- **Branches** create child-entry workflows tied to an owner input and owner entry
- **Jumps** alter navigation by skipping or revealing downstream questions

The entry services call shared helpers in `entry-common-service` to:

- validate answers
- process next/previous jumps
- derive save state
- build entry titles

## Save Flows

### Native Save Flow

Native saves are local-first.

Sequence:

1. Validate current answer(s)
2. Build/update the entry title
3. Unsync parent entries if needed
4. Insert/update the main entry in SQLite
5. Insert unique answers
6. Move temp branch rows into main branch tables
7. Move temp unique answers
8. Save media metadata and files locally
9. Navigate back to the appropriate entries screen

```mermaid
sequenceDiagram
    participant UI as EntriesAdd.vue
    participant Save as saveEntryNative
    participant ES as entryService/branchEntryService
    participant DB as Database Services
    participant Media as mediaService

    UI->>Save: saveEntryNative()
    Save->>ES: saveEntry(syncType)
    ES->>DB: insert entry / temp branch
    ES->>DB: insert unique answers
    ES->>DB: move temp branch + unique rows
    ES->>Media: saveMedia()
    Media-->>ES: media persisted locally
    ES-->>Save: success
    Save-->>UI: quit with navigation params
```

### PWA Save Flow

PWA saves are server-oriented.

Hierarchy entry behavior:

- Main entry is prepared in memory
- Related local branch entries can be uploaded sequentially
- Server validation errors are mapped back to input refs and surfaced in the UI

Branch behavior:

- Remote branch edit: upload directly to the server
- Local branch within a hierarchy edit: queue in memory until the hierarchy entry uploads

```mermaid
sequenceDiagram
    participant UI as EntriesAdd.vue
    participant Save as saveEntryPWA
    participant ES as entryService/branchEntryService
    participant Web as webService
    participant Store as rootStore

    UI->>Save: saveEntryPWA()
    Save->>ES: saveEntryPWA()
    alt Hierarchy entry
        ES->>Store: clear cached branch/global upload errors
        ES->>Web: upload hierarchy entry
        ES->>Web: upload queued branch entries sequentially
    else Remote branch entry
        ES->>Web: uploadEntryPWA(branch payload)
    else Local branch entry
        ES->>Store: queueTempBranchEntriesPWA[ownerInputRef].push(payload)
    end
    Web-->>Save: success or validation errors
    Save-->>UI: success screen or mapped field errors
```

## Upload and Download Flows

### Native Upload

Native sync is a staged process:

1. Upload entries via `uploadDataService`
2. Upload media files via `uploadMediaService`

`uploadDataService` walks the hierarchy in a depth-first style:

- upload top-level parent
- upload its branches
- upload child entries
- continue until the subtree is complete
- mark rows synced as the traversal unwinds

This ordering is important because branch and child rows depend on parent UUID relationships.

**Remote entries (`is_remote=1`) are skipped during upload** because they are inserted with `can_edit=0`. However, adding a child entry or branch to a remote entry marks it unsynced. The remote parent remains skipped during upload, but its locally-created children and branches are uploaded. The parent's `synced` status is updated once all its children are uploaded.

Consequence: a skipped entry never reaches the server, so no `ec5_201` (project out of date) can come back for it and it can never trigger the update prompt. This is most visible after **Unsync All Entries**, whose query has no `can_edit` filter: the next upload re-marks these non-editable rows synced locally without pushing anything, which looks like the version guard being skipped. The server's guard (`EntriesUploadService::isProjectVersionValid()`, before the create/update fork) is unconditional — it only ever sees entries that are actually sent. See `docs/known-review-false-positives.md`.

### Native Download

`entriesDownloadService` orchestrates the download flow:

1. **Version check**: before downloading, the service compares local `projectModel` version with the remote `structure_last_updated`. If out of date, the user is prompted to update the project first. This prevents downloaded entries from being rendered against a stale project model (which caused group questions added after entry collection to be skipped silently).
2. **Cache clearing**: after a project update, the download cache (page URLs, progress, resume state) is cleared so stale data is not reused.
3. **Duplicate prevention**: existing remote entries for the target form are deleted via `databaseDeleteService.deleteRemoteEntries()` before downloading, avoiding duplicate rows.
4. `downloadService.downloadFormEntries(formRef)` fetches paginated entry data from the server, flattens JSON entries into local DB row shape, inserts them as synced remote entries, and updates progress through `notificationService`.

This version-check-then-download pattern is the key safeguard against stale project models in the native download flow.

**Mid-download version change**: the version check runs again before each page fetch; if it fails mid-download, the download is aborted and the user is asked to update the project and restart. The partially downloaded rows are intentionally left in place — they match the still-old local structure until `updateProject()` runs, so nothing is corrupt. On restart, the form buttons reset to the first form only, and `deleteEntriesBeforeDownload()` wipes all remote entries (with media and unique answers) for every form before re-downloading, so no old-structure rows survive an update plus restart. Offline or transient version-check failures cannot corrupt data either: downloads and uploads fail on their own network calls and are surfaced by `errorsService`, and uploads are additionally rejected server-side when the project is out of date.

## Versioning and Project Updates

Project structure versioning is handled by `versioningService`.

Responsibilities:

- compare local `projectModel.getLastUpdated()` with remote `structure_last_updated`
- download updated project metadata when needed
- write new project structure and mapping to SQLite
- migrate existing entries against the new form structure
- delete entries for forms removed from the project
- refresh the project logo

This is one of the more coupled flows in the app because it touches:

- web APIs
- project model state
- DB project metadata
- stored entries
- media/logo assets

### Entries-page update contract

- The version check runs only on cold project initialization, never on warm filter/watch reloads.
- Declining an update is terminal for the visit: no retry is scheduled and warm loads never re-prompt.
- **Remote entries are migrated in keyset-cursor chunks.** Downloaded rows (`is_remote = 1`) gain new inputs like local rows: migration (`selectAndUpdateEntries`) pages `selectEntriesForUpdate`/`selectBranchEntriesForUpdate` with `WHERE id > ? ORDER BY id ASC LIMIT ?` (`PARAMETERS.ENTRIES_UPDATE_CHUNK_SIZE`, matching the remote download page size), so thousands of downloaded entries never sit in memory at once. A keyset cursor is used instead of `OFFSET` pagination so pages cannot skip or repeat rows.
- **Writes are batched per chunk.** The changed entries of a chunk are written in a single transaction (`databaseUpdateService.updateEntriesAnswers`, mirroring `insertEntries`): one begin/commit per chunk instead of per row. A failed chunk transaction fails the whole update: the in-memory structure, mapping and version are restored and the error is propagated, so the new project version is never persisted and the next version check retries. Chunks already committed are kept, and the existing-answer guard skips them on retry. Row-level writes are never partially applied, and a failing write is never silently skipped. A row whose `answers` cannot be parsed to a plain object (legacy, NULL, scalar or array data) is skipped and logged instead of blocking the update forever.
- **Forms and branches with no new inputs are not scanned.** Migration only ever adds default answers for input refs the update introduced (`updateEntry` compares against the previous structure), so a form/branch without any new ref has its rows counted as checked upfront and its SELECT/JSON-parse pass is skipped entirely. An unchanged entry never aborts its chunk; entries already holding a new ref (a retried update) are left untouched.
- **Migration is additive-only: removed inputs' answers are never pruned.** When the update deletes a question, its answer stays in every stored entry's answers object (local and remote). This is deliberate: entry writes happen before the update commits (stale cleanup, project row), so pruning there could lose answers the restored structure still expects if the update later fails. Consequences are bounded: removed answers are never displayed (the entry view iterates the structure's inputs), remote entries self-heal on the next download (rows are replaced wholesale), and only pre-update unsynced local entries carry the stale ref in their upload payload. `removeStaleEntries` covers removed forms and branches only, not removed inputs.
- Per-chunk diagnostics: with `PARAMETERS.DEBUG`, each processed chunk logs its row count plus a JS heap snapshot (`utilsService.getHeapMemoryUsage()`, Chromium runtimes only) so memory behaviour can be watched across a large migration.
- Update failures are fail-fast: the first error is shown, with no login retry and no deferred post-login callback on this path. Staleness remains enforced downstream — uploads, downloads, and the server reject outdated structures in their own flows.
- A confirmed update runs inside `ModalProjectUpdater` (fullscreen, `backdropDismiss: false`, no close affordance until done). Navigation is locked from the confirmation prompt onward via `rootStore.isProjectUpdating`, which suppresses the hardware back handler — no route leave can interleave with the confirm alert or `versioningService.updateProject()`, neither of which can be cancelled.
- **Progress contract.** `showUpdaterModal` seeds `progressUpdate.formName` with the current first form name so the modal is complete on its first frame; `updateProject` then emits an initial `onProgress` (first form name, zero totals) before counting, and one event per migration chunk plus one per completed form. `entriesDone`/`entriesTotal` are project-wide (all forms and all branch entries); forms progress is the form count. While the modal is in the updating phase, bars and percentages cap at 99% (the done phase replaces the modal, so 100% is never shown as a static state — the final tick holds during a short anti-flash delay).
- After a successful update the entries drill restarts from the first form (compulsory, always present) with cleared hierarchy navigation.

## Filesystem and Media Architecture

Media handling exists only in a meaningful way on native devices, with limited PWA variants.

Main responsibilities:

- create legacy-compatible media directories
- maintain temp and persistent directories
- save media metadata in SQLite
- move, write, and delete device files
- upload stored media after data sync

Relevant services:

- `media-dirs-service`
- `temp-dirs-service`
- `persistent-dirs-service`
- `write-file-service`
- `move-file-service`
- `delete-file-service`
- `src/services/entry/media-service.js`
- `upload-media-service.js`

Important compatibility detail:

- The native app intentionally preserves legacy directory behavior to avoid breaking upgrades from older storage layouts.

**Server photo size constraint:** the server stores photos at exactly 1024x768 (landscape) / 768x1024 (portrait), cropping bigger uploads and stretching smaller ones. Only the in-app camera path guarantees exactly those dimensions client-side (`resize-photo-service` cover-crops by capture orientation, never square). The system camera/gallery path (`Camera.getPhoto()` with a 1024 fit-box, quality 50, then plain move) preserves the source aspect — e.g. a 2448×1167 pano uploads as ~1024×488 — and deliberately defers the final crop/stretch to the server as the best-possible rendering of the source. Accepted drawback: locally exported app files keep device dimensions; users retain their originals.

**Native camera plugin:** the system camera/gallery flow uses our fork of `@capacitor/camera`, published as `@epicollect5/capacitor-native-camera` from `epicollect5/capacitor-native-camera` and pinned by tag. The fork keeps the legacy `getPhoto()` flow the app depends on, and carries Android fixes for the pending photo-picker result NPE (upstream #75) and sampled camera decoding. Upstream marks `getPhoto()` deprecated and plans to remove the legacy flows; the fork's `FORK.md` records the base tag, the patch set and the merge policy. The capawesome file-picker/photo-manipulator replacement stays a future option.

### Media Upload & File Transfer

Media (photo/audio/video) upload and logo download use the **`cordova-plugin-file-transfer`** plugin via its maintained fork `sitewaerts/cordova-plugin-file-transfer` (pinned to a commit in `package.json`). The fork is owned and pinned deliberately: it is the only option that sends the server's required `data` JSON metadata as a **multipart form field** alongside the `name` file field, and returns the HTTP response body inline so auth errors (`ec5_77`) can be parsed.

**Why not the Capacitor-native alternatives:**
- `@capacitor/file-transfer` — its `params` are not multipart form fields on iOS (the `data` field cannot be sent); rejected.
- `@capgo/capacitor-uploader` — native multipart works, but it is event-driven (`startUpload` returns only an upload `id`; the result arrives via `addListener('events')` with `statusCode` but no inline body). Adopting it would require rearchitecting the sequential upload loop into id-correlated promise wrappers and switching `ec5_77` detection to `statusCode === 401`. Deferred; it is the designated fallback only if the fork ever breaks on a future platform.

**Long-run stance:** keep the fork and fix it in-house if a future iOS/Android SDK breaks it (consistent with how other Cordova plugins in this repo are forked and owned). Revisit `capacitor-uploader` only as a last resort.

**Key files:** `src/services/upload-media-service.js`, `src/services/download-file-service.js`. Uploads are sequential with a `2 * DELAY_LONG` gap, per-file DB sync (`updateFileEntrySynced`), connectivity checks, and progress updates; both services no-op on web.

## Authentication Model

The app supports two auth styles depending on execution mode:

- **Native**: JWT-based API access, token stored locally and injected by `webService.getHeaders()`
- **PWA**: browser session/cookie flow against internal endpoints

Auth workflows are coordinated with:

- `rootStore.user`
- `rootStore.afterUserIsLoggedIn`
- modal-driven login flows from `src/services/modals/` and `src/services/auth/`

A common recovery pattern is:

1. operation fails with auth error
2. store callback in `afterUserIsLoggedIn`
3. logout/reset token
4. show login modal
5. retry deferred action after successful login

## Error Handling and User Feedback

Error reporting is layered:

- UI alerts and progress dialogs via `notificationService`
- field-level validation errors via `errorsService`
- server validation errors mapped back to input refs
- Rollbar initialization after router readiness; the PWA reports under the `pwa` environment gated by the stored error reporting consent (cookie-consent semantics: a static toast on first boot, nothing reported until it is answered, re-asked only when browser data is cleared), native builds follow the collect-errors preference
- Rollbar payloads are anonymous technical data — errors and exceptions, never user data: `captureIp` is false, no person tracking, and console telemetry capture is disabled (`autoInstrument: { log: false }`) because logs can carry collected entry data (answers, GPS fixes) on dev and staging builds, where console calls are not stripped as they are in prod bundles. The structural telemetry stays (network urls and status codes, DOM selectors); the SDK has no keyboard/input capture

Operational patterns:

- native DB and filesystem errors typically surface as alerts
- web validation errors are translated into question-level errors
- PWA branch upload errors may be cached in `rootStore.queueBranchUploadErrorsPWA`
- global PWA upload errors are cached in `rootStore.queueGlobalUploadErrorsPWA`

## Architectural Strengths

- Clear early separation between native and PWA runtime paths
- Strong offline-first model for native data collection
- Centralized domain state through Pinia stores and singleton models
- Reusable question/editor shell across hierarchy and branch flows
- Service-based decomposition around persistence, transport, validation, and filesystem concerns

## Architectural Constraints and Tradeoffs

- The app relies heavily on mutable singleton objects (`projectModel`, `entryService`, `branchEntryService`, Pinia stores), which makes flow orchestration simple but increases coupling.
- `main.js` owns a large amount of boot responsibility, so startup behavior is centralized but dense.
- Navigation context often travels through `rootStore.routeParams` rather than typed route params alone, which is flexible but implicit.
- Native and PWA share UI surfaces but have materially different persistence semantics, so behavior can diverge behind similar screens.
- Some schema/versioning constants and migration logic are not fully aligned, which increases maintenance risk.

## Mental Model for Working in This Codebase

When tracing a feature, the fastest route is usually:

1. Determine whether the feature is **native-only**, **PWA-only**, or **shared**
2. Check whether the flow starts in `main.js`, a page component, or a `use/` helper
3. Identify the active model and service pair
4. Follow persistence through either:
   - database services and filesystem services
   - `webService` and PWA upload/download helpers
5. Check `rootStore` for cross-page or modal state

If you keep the following split in mind, most of the code becomes easier to navigate:

- **Project structure and active entry state live in singleton models/stores**
- **Operational behavior lives in services**
- **Pages orchestrate flows**
- **Question components render one input at a time**
