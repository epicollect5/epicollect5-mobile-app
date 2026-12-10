# Capacitor 9 plugin health audit

Date: 2026-12-09
Registry snapshot: npm, same day (`npm view <pkg> dist-tags` / `versions`)
Method: the camera-plugin investigation from #324. For every native dependency: map the
package to its GitHub repository, decide monorepo vs extracted, read the last substantive
commit (release chores, docs and CI-only commits filtered out), count substantive commits
and distinct authors over the last 12 months, and record the open-issue backlog.

## Risk tiers

| Tier | Meaning |
| --- | --- |
| healthy | Actively maintained, recent source commits, several maintainers (or first-party, owned by us) |
| extracted-staffed | Standalone repo, sustained source activity by a named maintainer in the last 6 months |
| extracted-thin | Standalone repo with activity, but few maintainers, sporadic months, or no release of the merged Capacitor 9 support |
| extracted-abandoned | Effective abandonment: rewrite burst with no ongoing owner, large open-bug backlog, no linked PR for long-standing bugs |

## Summary

- 32 native dependencies audited: **22 healthy**, **5 extracted-staffed**, **4 extracted-thin**, **1 extracted-abandoned**.
- No official `@capacitor/*` dependency is abandoned. Core (`capacitor`, `android`, `ios`, `cli`) and the 11 plugins still in the `ionic-team/capacitor-plugins` monorepo have a broad guard (6-15 authors, 61 substantive commits for core in 12 months).
- The extracted official plugins with real staffing are barcode-scanner, filesystem, geolocation, haptics and keyboard.
- **Release gap:** several vendors merged Capacitor 9 support in source but published no 9.x npm release at the audit date: all capawesome plugins, keep-awake. They stay on their latest 8.x (peer range `>=8.0.0`, which accepts Capacitor 9) until the 9.x release lands.
- **Build blockers in our own plugins:** `@epicollect5/capacitor-native-loader` and our video-editor fork do not build on AGP 9 (see *Build findings*).

## Dependency table

Open issues is the GitHub issue-search count (`is:issue is:open`), monorepo rows filtered by
the plugin label. PRs are not counted.

| Dependency | Version after upgrade | Repository | Layout | Last substantive commit | 12-mo activity | Open issues | Tier |
| --- | --- | --- | --- | --- | --- | --- | --- |
| @capacitor/core | 9.1.1 | ionic-team/capacitor | monorepo | 2026-12-07 alexgerardojacinto `fix(cli): bump tar` | 61 commits / 15 authors | 53 | healthy |
| @capacitor/android | 9.1.1 | ionic-team/capacitor | monorepo | 2026-12-07 alexgerardojacinto | 61 commits / 15 authors | 53 | healthy |
| @capacitor/ios | 9.1.1 | ionic-team/capacitor | monorepo | 2026-12-07 alexgerardojacinto | 61 commits / 15 authors | 53 | healthy |
| @capacitor/cli | 9.1.1 | ionic-team/capacitor | monorepo | 2026-12-07 alexgerardojacinto | 61 commits / 15 authors | 53 | healthy |
| @capacitor/action-sheet | 9.0.2 | ionic-team/capacitor-plugins | monorepo | 2026-11-30 markemer | 8 commits / 6 authors | 0 | healthy |
| @capacitor/app | 9.0.2 | ionic-team/capacitor-plugins | monorepo | 2026-11-30 markemer | 12 commits / 8 authors | 0 | healthy |
| @capacitor/clipboard | 9.0.2 | ionic-team/capacitor-plugins | monorepo | 2026-11-30 markemer | 6 commits / 6 authors | 0 | healthy |
| @capacitor/device | 9.0.2 | ionic-team/capacitor-plugins | monorepo | 2026-11-30 markemer | 10 commits / 7 authors | 1 | healthy |
| @capacitor/dialog | 9.0.2 | ionic-team/capacitor-plugins | monorepo | 2026-11-30 markemer | 7 commits / 6 authors | 1 | healthy |
| @capacitor/network | 9.0.2 | ionic-team/capacitor-plugins | monorepo | 2026-11-30 markemer | 6 commits / 5 authors | 0 | healthy |
| @capacitor/push-notifications | 9.0.2 | ionic-team/capacitor-plugins | monorepo | 2026-11-30 markemer | 16 commits / 10 authors | 0 | healthy |
| @capacitor/share | 9.0.2 | ionic-team/capacitor-plugins | monorepo | 2026-11-30 markemer | 9 commits / 8 authors | 0 | healthy |
| @capacitor/splash-screen | 9.0.2 | ionic-team/capacitor-plugins | monorepo | 2026-11-30 markemer | 11 commits / 7 authors | 1 | healthy |
| @capacitor/status-bar | 9.0.2 | ionic-team/capacitor-plugins | monorepo | 2026-11-30 markemer | 12 commits / 7 authors | 0 | healthy |
| @capacitor/toast | 9.0.2 | ionic-team/capacitor-plugins | monorepo | 2026-11-30 markemer | 6 commits / 5 authors | 0 | healthy |
| @capacitor/barcode-scanner | 4.0.1 | ionic-team/capacitor-barcode-scanner | extracted | 2026-12-07 (workflow) v4.0.1 | 42 commits / 10 humans + automation | 25 | extracted-staffed |
| @capacitor/camera | 9.0.0 | ionic-team/capacitor-camera | extracted | 2026-12-08 alexgerardojacinto `fix: bump ion-*-camera` | 63 commits / 5 authors (75 of 91 were the Mar-Apr rewrite burst) | 31 | extracted-abandoned |
| @capacitor/filesystem | 9.0.0 | ionic-team/capacitor-filesystem | extracted | 2026-11-30 markemer `fix: use correct action name` | 17 commits / 6 authors | 23 | extracted-staffed |
| @capacitor/geolocation | 9.0.0 | ionic-team/capacitor-geolocation | extracted | 2026-12-01 ItsChaceD `feat!: support Capacitor 9` | 16 commits / 6 authors | 7 | extracted-staffed |
| @capacitor/haptics | 9.0.0 | ionic-team/capacitor-haptics | extracted | 2026-11-30 alexgerardojacinto | 13 commits / 7 authors | 6 | extracted-staffed |
| @capacitor/keyboard | 9.0.0 | ionic-team/capacitor-keyboard | extracted | 2026-11-30 alexgerardojacinto | 17 commits / 10 authors | 32 | extracted-staffed |
| @capacitor/local-notifications | 9.0.0 | ionic-team/capacitor-local-notifications | extracted | 2026-11-30 eric-horodyski | 6 commits / 3 authors | 10 | extracted-thin |
| @capgo/camera-preview | 8.15.8 | Cap-go/capacitor-camera-preview | extracted | 2026-12-06 riderx `fix: relayout on fold` | 42 commits / 4 authors | 1 | healthy |
| @capgo/capacitor-zip | 9.0.1 | Cap-go/capacitor-zip | extracted | 2026-12-01 TorichanCapgo `feat!: support Capacitor 9` | 41 commits / 4 authors | 0 | healthy |
| @capawesome-team/capacitor-android-foreground-service | 8.1.0 | capawesome-team/capacitor-plugins | monorepo | 2026-12-07 robingenz | 6 commits / 2 authors | 0 | healthy |
| @capawesome-team/capacitor-datetime-picker | 8.2.0 | capawesome-team/capacitor-plugins | monorepo | 2026-12-07 robingenz | 13 commits / 1 author | 1 | healthy |
| @capawesome/capacitor-android-edge-to-edge-support | 8.0.6 (deliberate exact pin) | capawesome-team/capacitor-plugins | monorepo | 2026-12-06 robingenz `feat!: update to Capacitor 9` | 13 commits / 2 authors | 0 | healthy |
| @capacitor-community/keep-awake | 8.0.1 | capacitor-community/keep-awake | extracted | 2026-12-06 robingenz `feat!: update to Capacitor 9` | 5 commits / 2 authors | 0 | extracted-thin |
| capacitor-native-settings | 8.2.0 | RaphaelWoude/capacitor-native-settings | extracted | 2026-08-04 RaphaelWoude `fix: ios response` | 6 commits / 3 authors | 2 | extracted-thin |
| @epicollect5/capacitor-native-loader | 8.1.14-ec5.2 | epicollect5/epicollect5-native-loader | in-house | 2026-11-16 mirko77 | 56 commits / 2 authors | 0 | healthy |
| @epicollect5/capacitor-plugin-theme | 1.0.0 | epicollect5/capacitor-plugin-theme | in-house | 2026-10-13 mirko77 | 1 commit / 1 author | 0 | healthy |
| @whiteguru/capacitor-plugin-video-editor | 7.1.0 (fork) | dragermrb/capacitor-plugin-video-editor | extracted | 2026-12-01 dependabot | 29 commits / 4 authors (mostly dependabot) | 1 | extracted-thin |

Cordova plugins (file, file-transfer, geolocation, globalization, googleplus, media,
media-capture, sign-in-with-apple, sqlite-storage, wheel-selector, diagnostic) are outside
this audit: they are legacy Cordova packages, not Capacitor plugins, and they keep the
Cordova compatibility layer enabled on both platforms.

## Release gap: merged but unpublished 9.x support

| Package | npm latest | Source state | Action |
| --- | --- | --- | --- |
| @capawesome-team/capacitor-android-foreground-service | 8.1.0 | monorepo active, no 9.x tag | Stay on 8.x (peer `>=8.0.0`); bump when 9.x publishes |
| @capawesome-team/capacitor-datetime-picker | 8.2.0 | monorepo active, no 9.x tag | Same |
| @capawesome/capacitor-android-edge-to-edge-support | 8.0.8 | `feat!: update to Capacitor 9` merged 2026-12-06 | Keep the exact 8.0.6 pin until a 9.x release exists; 8.0.8 carries the known keyboard bug (#847, closed as not planned) |
| @capacitor-community/keep-awake | 8.0.1 | `feat!: update to Capacitor 9` merged 2026-12-06 | Bump when 9.x publishes |
| capacitor-native-settings | 8.2.0 | last source 2026-08-04 | Watch; no 9.x work in flight |

No vendor publishes 9.x for these packages, so no dependency is left on a deprecated 8.x
line *of a vendor that publishes 9.x*. The 8.x lines remain functional on Capacitor 9
because their peer ranges are `>=8.0.0`.

## Build findings (AGP 9)

Two of our own GitHub-hosted plugins did not build with AGP 9 as installed. Both are fixed
upstream now:

| Plugin | Failure | Fix |
| --- | --- | --- |
| @epicollect5/capacitor-native-loader | `Cannot add extension with name 'kotlin'` (applied `kotlin-android`; AGP 9 bundles Kotlin) and missing `compileSdk` | Removed the plugin's own `buildscript`/AGP classpath and `kotlin-android`, using AGP 9's built-in Kotlin; replaced `androidx.core:core-ktx` with `androidx.core:core`. Released as **v8.1.14-ec5.2** (commit f1edd11) |
| @whiteguru/capacitor-plugin-video-editor (our fork) | `getDefaultProguardFile('proguard-android.txt')` is no longer supported | `proguard-android-optimize.txt` (commit fe6ee16 on `epicollect5/capacitor-plugin-video-editor` main) |

Android debug and release builds pass with the published versions of both plugins.

## Follow-ups

- **@capacitor/camera** (extracted-abandoned): forked as
  `epicollect5/capacitor-native-camera` (`@epicollect5/capacitor-native-camera`), keeping
  the legacy `getPhoto()` flow. The fork fixes #75 (NPE on
  `ActivityResultLauncher.unregister()`) and downsamples Android captures; #324's
  capawesome replacement is deferred. Draft:
  `docs/issues/draft/camera-interim-bugs.md`.
- **@whiteguru/capacitor-plugin-video-editor** (extracted-thin): upstream #28 "Wrong video
  height and width" affects recorded video. Draft: `docs/issues/draft/video-editor-dimensions-bug.md`.
- **@capacitor/local-notifications** (extracted-thin): no open bug is confirmed to affect
  us; the plugin is not imported from `src/`. Re-check if it starts being used.
- **@capacitor-community/keep-awake** and **capacitor-native-settings** (extracted-thin):
  their open issues do not affect our usage (keep-awake has none; native-settings' are
  iOS-only while we only open Android notification settings).
- **capawesome plugins**: bump to 9.x as soon as the releases are published.
