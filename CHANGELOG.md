## Release Notes

# 99.0.0 - build 9900

 - The app is upgraded to Capacitor 9.1.1 on Android and iOS, with the Ionic 9 runtime, Android Gradle Plugin 9.4.1 / Gradle 9.8.2, target SDK 37, and the new SwiftUI and UIScene entry point on iOS; the splash no longer fades out on launch.
 - The native camera now comes from the Epicollect5 camera fork (v9.0.1-ec5.4) and the date/time picker installs from the patched fork; malformed dates can no longer open the native picker.
 - Project updates migrate remote entries, including branch entries whose parents are remote, in batches that skip unchanged forms; progress is tracked in the updater modal and the model is restored if a migration fails.
 - Back navigation is blocked while a project is being added or updated, hierarchy navigation resets on project selection and deletion, and the loaded project is kept when navigating back from upload.
 - Entry saves now surface database write failures, database errors map to their status codes, and required-answer checks skip README, location and media answers.
 - The native loader waits for settled frames (tolerating a 30 Hz cadence), ignores superseded hides and bounds every frame wait; status bar icons stay light after returning from plugin activities.
 - iOS: the keyboard safe area is respected in the SwiftUI shell, database sidecars are probed at both iOS locations, boot and open failures are reported once with boot-stage diagnostics for Rollbar, and the regex engine init report is skipped on iOS 18.5.
 - A Lockdown Mode alert explains when the WebAssembly regex engine is unavailable, and the app keeps working without pattern enforcement.
 - Rollbar payloads are attributed to the loaded project, including pre-init and collect-errors reports, and the reporting policy is restored after diagnostics.
 - Passwordless login modals stay single-instance, project logos fall back to a placeholder when they fail to load, object-shaped project mappings are normalised, branch answers render in structure order, and add-entry guards an unknown form ref.
 - Downloads show an in-place spinner while starting, answer cards update in place so rendered entries stay current, and the project version request settles cleanly on failure.
 - A granted "while in use" location permission is handled correctly, and a fake-entries upload script with test coverage was added for staging QA.

# 98.7.1 - build 9871

 - PWA entry editing now warns when changed jumps will remove existing branch entries; skipped branches are not uploaded, and empty queued branch uploads are avoided.
 - PWA entry loading now shows actionable errors, preserves original creation dates on edits, and excludes jump-skipped answers from entry and branch titles.
 - README content is restricted to safe formatting, and large Android project records load without exceeding CursorWindow limits.
 - Photo viewer load failures now show an error instead of leaving the loading indicator spinning; PWA branch edits and pagination handle queued answers reliably.
 - Question error labels and possible-answer radio styles are corrected; file-move failures include operation context for diagnosis.
 - PWA release archives can be written to a separately configured directory, and the push notifications plugin is updated.
 - Production dependency advisories are now reported after native production builds; Capacitor, Axios, uuid and Vite dependencies are updated.

# 98.7.0 - build 9870

 - PWA: dedicated PWA build and boot path, with separate native/PWA outputs, deploy tooling, and a dev loop served by the Laravel page.
 - PWA: file uploads show a wait overlay that blocks navigation until the upload settles; photo previews wait for the image to load before clearing the overlay.
 - PWA: entry navigation is guarded while a file is uploading, and "add another entry" resets entry state so stale answers are not reused.
 - PWA: error reporting is gated behind a consent toast, controlled by the Rollbar consent environment flag.
 - PWA: dropzone previews and rejection messages were reworked, server save responses are surfaced as toasts, and upload/uniqueness responses are handled correctly.
 - Location: manual coordinate edits report accuracy correctly, clearing both coordinates drops the marker and answer, pending map work is cancelled on unmount, and Update Location/Search/locate controls have accessible labels.
 - Boot: native boot no longer reports openDB/migrateDB failures before the collect-errors preference is known; opted-in users still receive held boot failures.
 - Validation and entry flow: concurrent validation no longer hides errors, group uniqueness errors are reported on the child input, and missing inputs are guarded when a project is destroyed.
 - UI and notifications: confirmation prompts cannot be dismissed by the backdrop, back-button prompt stacking is prevented, numeric chip interaction is restricted to icons and input, and the sticky toast handle is kept on dismiss.
 - Build and tooling: the release web bundle is verified, font subset builds are reproducible and pinned, Node.js 24.x is required, and Android Capacitor web dir/plugin registrations are updated.

# 98.6.2 - build 9862

 - Restoring the question regex pattern flags: an accidental edit had broken the flags expression, so answers with multi-byte characters (e.g. accented text) could be matched incorrectly; UTF-aware pattern matching is back.
 - Opening a location answer in Apple Maps now drops a pin at the recorded coordinates instead of showing an empty map.
 - The branch filter modal aligns the From and To labels with their date fields.
 - Question label layout improved: the title is vertically centred next to the action icon, and the icon has a comfortable 48px tap target on every question type.
 - The branch entry name shown above a branch question no longer wraps onto multiple lines.
 - The incomplete entries upload message is shorter and clearer in every language.
 - Settings now wait for the progress dialog to close before showing the success toast or the error alert.
 - Settings cards are reordered with Help us improve and Version at the bottom, and the text-size slider and the theme row render their controls correctly again.
 - Confirmation alerts on iOS now lay their buttons out in a row like Android and the web, instead of stacking them.
 - On Android, toolbars, question chips and the possible-answers action sheet now use the native Material styling instead of the iOS-styled overrides.
 - The branch filter icon is disabled on a branch with no entries, so tapping it no longer opens an empty filter modal.
 - Branch filter counting is extracted into a dedicated service, with new unit coverage for the counts and the filters toolbar.
 - Rollbar sourcemap uploads use the environment write token.

# 98.6.1 - build 9861

 - Adding fake entries now generates answers that match the question's regex pattern for text, textarea, integer and phone questions, and verifies each candidate against the project pattern before saving it.
 - When a regex cannot produce a valid answer, the fake answer is left empty instead of saving an invalid one; debug builds list the affected questions and flag the required ones that may fail on upload.
 - Question subtitles are aligned consistently: pattern, minimum/maximum and date/time format labels now sit right-aligned, and integer and decimal questions show the pattern on its own line above the range.
 - Question label spacing and markup are tidied.

# 98.6.0 - build 9860

 - Project regex patterns are now validated with PCRE2 (WebAssembly), rejecting invalid patterns on project add, update, and app boot, with user-facing alerts and documentation.
 - Regex evaluation handles unverifiable patterns, lazy engine loading, and warmed engine during initial setup for faster validation.
 - Rollbar integration hardened: project-scoped post tokens, a token check script, and an improved weekly digest with camera noise filtering and retry of dropped connections.
 - Auth login flow consolidated: parked post-login actions are handled consistently across local and modal logins.
 - Form reference access is guarded against missing projects.
 - CSV parsing and JSON output hardened in the regex audit tool, with match-limit enforcement.
 - iOS text input sanitisation hardened.
 - Test coverage expanded across regex validation, auth login, form refs, CSV parsing, and edge-to-edge.

# 98.5.9 - build 9859

 - Exporting entries now detects an unwritable destination folder (EACCES) and shows actionable guidance instead of a generic error.
 - Rollbar bumped to 4.1.0 with an improved weekly digest: camera activity errors are treated as noise, dropped connections are retried, item queries are scoped per project, and recent item versions are preserved.

# 98.5.8 - build 9858

 - Uploads and downloads can now keep the screen on: a new "Keep the screen on during uploads and downloads" setting (off by default) holds the display awake for the whole transfer so it cannot sleep mid-upload.
 - Location answers can now be opened in Apple Maps on iOS, next to Google Maps and HERE.
 - Recording a video no longer leaves the raw capture behind: the original file is deleted after encoding in both the embedded and the system camera, so the app cache no longer grows with every recording. A failed cleanup no longer leaves the encoding modal up with back navigation blocked, and the progress bar no longer snaps to zero while the modal is still visible.
 - Exporting entries no longer crashes when the project has no export mapping: an alert explains that the project version is not compatible and asks to update the project and try again.
 - A second tap while an export is running is ignored, and the export lock is always released even when setup or cleanup fails, so a failed export can no longer block the next one.
 - Removing a bookmark now asks for confirmation, like the other destructive actions in the drawer.
 - A successful media upload now clears the error left by a previous failed attempt, and a failed upload no longer writes both the error and the synced status in the same update.
 - Database service tests now run against a real SQLite engine, covering aborted batches, paging, LIKE escaping and cleanup.

# 98.5.7 - build 9857

 - The Android splash screen now uses a dedicated high-resolution logo: the icon is a 1024px asset with the mark inside the mask safe zone on a white background, so it renders sharp and identical on every device in light and dark mode.

# 98.5.6 - build 9856

 - The Android splash screen now always shows the logo on its white circle in dark mode: the splash icon and its white backing are pinned explicitly on Android 12+, so devices that dropped the icon background (e.g. the Galaxy S25) render the same as the rest.

# 98.5.5 - build 9855

 - The in-app camera now focuses where you tap: tapping the viewfinder re-meters focus and exposure at that point in portrait and landscape, and tapping again re-focuses elsewhere.

# 98.5.4 - build 9854

 - The in-app camera now always presents a portrait UI: when the device is held landscape the chrome is counter-rotated 90 degrees via CSS, the native layer goes full-bleed so no status-sized strip is left over, and the header is a transparent floating close button matching the flash and flip buttons.
 - The video recording timer now sits fixed next to the close button in every orientation instead of moving with the device tilt; the accelerometer tracking is gone.
 - The entries filter keeps its date input out of flow so the labels stay centred.

# 98.5.3 - build 9853

 - Date and time fields are now a single bordered control with no inner padding; the picker button merges into the row edge and the border follows the light and dark themes.
 - The entries filter now lines the From and To pickers up next to their labels in compact right-aligned rows of matching width; the per-field clear icons are gone since the reset button covers clearing.
 - The child-form button in the entries list keeps its dark text on the green button in dark mode instead of flipping light.

# 98.5.2 - build 9852

 - In-app camera video recording now shows the elapsed time (mm:ss) in a pill over the live feed; when the recording is started in landscape the pill is moved onto the physical top edge so it stays readable.
 - Date and time questions were reworked around the native pickers: an invalid value clears its error once answered, the picker button remounts when the error state flips, the twin picker buttons no longer swap on error, and the error is shown as a plain danger border instead of a filled button.
 - Modal inputs are readable in dark mode again: the email and code fields, the focused caret and the input padding now follow the active theme.
 - Zoom controls on the entry page are visible and tappable, with the zoom divider moved below the stepper row.
 - Going back from the Profile page now falls back to the projects page when there is no previous route.
 - Tapping an item no longer leaves a stuck hover highlight on chips.
 - Fake entry dates used for testing are now spread deterministically over 90 days instead of being clustered.
 - Test coverage added for the recording pill, the Profile back navigation and the date error reset.

# 98.5.1 - build 9851

 - The native theme plugin now ships as a github-only package (@epicollect5/capacitor-plugin-theme) instead of local sources, so platform updates can no longer silently drop its registration; the app calls setTheme with the Light/Dark/System choice directly.
 - Progress loader titles (uploading and downloading entries, uploading photos, audios and videos, exporting, encoding video) and the audio play and record titles and icons now follow the app theme, so they stay readable in dark mode; transparent modal headers use theme-aware text in both themes.
 - Stronger test gates: the plugin registration spec now pins the github dependency to a release tag or commit hash and checks the iOS Podfile, Android Gradle and plugin classpath entries, with new specs for the progress, export, encoding and audio modals.

# 98.5.0 - build 9850

 - DATE and TIME questions now open the native date and time pickers on Android and iOS instead of the in-app picker; the entries-list filter modals use the same field for their from/to dates; time formats with seconds keep the wheel picker.
 - Native pickers follow the app theme on both platforms, so they render dark when dark mode is saved, and they open in the app language.
 - Time entry fixes: seconds formats show and pick seconds correctly, 24-hour formats keep a 24-hour clock, and a cancelled picker leaves the field untouched instead of being reported as an error.
 - Date and time fields now mark an invalid value, expose an accessible clear control that stays on the row for long values, and no longer open another field's picker when several share a page.
 - Private projects now show a theme-aware lock icon instead of the static image, and the unused Google sign-in image asset was removed.
 - Upgraded Vitest to 4.1.11 to address CVE-2026-84373.

# 98.4.0 - build 9840

 - Dark mode is now available: a theme selector in settings offers light and dark, the choice applies at startup on all platforms, and native night mode follows on Android (DayNight theme with a dark splash variant for Android 12+) and iOS (new NightMode plugin called only on Android and iOS).
 - The login screen now uses theme-aware sign-in buttons for email, Google and Apple instead of static images, with localized labels including a shortened Polish email sign-in text.
 - Fixed downloads leaving stale forms and buttons behind: when a project update is deferred as a post-login retry, a deferred success now clears the download cache and refreshes the form list.
 - Fixed update errors that reject with no value being treated as success: a falsy rejection is now reported as a failed update.
 - Dark-theme polish: card surfaces, item labels, the theme row value, the searchbar input background, answer error text brightness, and the project name now follow the active theme.

# 98.3.6 - build 9836

 - Fixed a crash during Google and Apple sign-in: when the authentication request failed without a server response (for example a network timeout on cellular), the app threw a TypeError reading the missing error payload instead of showing an error message. The sign-in flow now falls back to the standard error handling, dismisses the progress dialog, and shows the user an appropriate message.
 - On Android 16, tapping anywhere on a date or time question field now opens the native picker, not just tapping the calendar or clock icon.
 - Empty date and time inputs are now visibly marked as empty, matching the styling of the other question types.

# 98.3.5 - build 9835

 - Updating a project now goes through a single confirmation in both the entries and upload flows: "Learn more" opens the documentation without deciding, "Cancel" declines and "OK" starts the update. Dismissing the prompt — including with the Android back button — counts as declining, so an update can no longer be left half-applied. The separate "Forms updated." notice has been removed.
 - Rollbar no longer reports deliberate camera and photo permission denials, from either the system camera or the in-app camera, so choosing not to grant access no longer creates error reports. These are now filtered in one central list instead of at each call site.
 - The test scripts force NODE_ENV=test, so a shell exporting NODE_ENV=production can no longer make the unit suite fail with confusing module-resolution errors.

# 98.3.4 - build 9834

 - Cold start is faster: the startup database wait is now a readiness probe that resolves as soon as the database answers (keeping the previous one-second wait as a fallback cap), and the splash screen hides after one second instead of two. Measured tap-to-Projects time dropped from around 5.6s to around 3.9s on a Galaxy A33 and from around 4s to around 2.2s on a Galaxy S25.

# 98.3.3 - build 9833

 - Project updates now show a dedicated progress modal with a title while forms are being updated, and dismissing the update prompt counts as declining instead of leaving the update unsettled.
 - After a project update the app stays on the requesting page instead of forcing a jump to the entries list, and the entries list resets to the first form so it cannot point at a removed form.
 - Fixed crashes when the project fails to load: uploads, entry cloning, the entries list, and the project name now guard against the missing project instead of throwing.
 - A failed export now hides the progress modal and shows an error alert instead of leaving the loader stuck on screen.
 - Reworded the post-update notice (ec5_137) to say questions might have been added or removed and requirements might have changed, in all languages.
 - Fixed the Italian typo "Nesun progetto trovato" to "Nessun progetto trovato".

# 98.3.2 - build 9832

 - Replaced the audio double-tap store flag with a leading-edge debounce guard, preventing double-taps from stacking overlapping record or play modals across question instances and during microphone permission prompts.
 - The audio player modal now uses idempotent close logic so a double-tapped Stop, a missing status callback, or a late native callback cannot double-release or strand the modal; a failed dismiss is retried automatically.
 - The audio recorder modal now tracks which stop/release/dismiss phase completed, so a retry after a later failure skips completed phases instead of re-recording or double-releasing.
 - The saving dialog in the recorder is now only hidden by the stop that showed it, preventing a failed stop from dismissing another operation's progress indicator.
 - Rollbar now reports audio modal failures (release, dismiss, stop, permission, and open errors) for production diagnostics.
 - The double-tap debounce now fails open on backwards clock jumps instead of blocking taps until the clock catches up.

# 98.3.1 - build 9831

 - After returning from the system camera, the saving dialog now stays visible while the captured photo is moved into place and its thumbnail is decoded, instead of leaving the app with no feedback in that gap.

# 98.3.0 - build 9830

 - Blocked the hardware back button, toolbar back button, and entry-errors button while a project update is in flight, so navigating away during an update can no longer destroy the project model under the pending continuation.

# 98.2.9 - build 9829

 - Fixed the in-app camera getting stuck with a grey shutter and no dismissal after denying the location permission at the shutter: denials now fall back to an instant GPS-less capture so the photo is kept with GPS tags stripped, and the feed restarts automatically if the permission dialog released the camera session mid-capture.
 - Hung native captures now time out into the same GPS-less fallback instead of leaving the modal undismissable, and a blocked handoff dismiss cleans up and re-enables the shutter instead of bricking it.

# 98.2.8 - build 9828

 - The in-app camera preview layer now leaves the status-bar strip to the app's purple edge-to-edge overlay instead of covering it with the live feed.
 - Fixed video recording shutter races: double-taps and taps landing mid-start/mid-stop/mid-handoff are dropped instead of starting a second recording against the still-active native session, and a stop tap before the first key frame no longer fails with an invalid-data error.

# 98.2.7 - build 9827

 - The entry save latch is now scoped per entry and resets when the progress dialog fails, so a rejected or failed save can no longer leave an entry (or the whole form) locked for retry.
 - Fixed crashes when closing the entries upload and progress-transfer modals as a service dismiss races a user cancel (overlay-does-not-exist is now swallowed).

# 98.2.6 - build 9826

 - Save buttons are now disabled while an entry is saving, and replayed native save invocations are ignored, so the same entry can no longer be saved twice.
 - The Please Wait loader now replaces overlapping dialogs without a gap during the entry save.

# 98.2.5 - build 9825

 - Fixed duplicate GPS directories appearing in entry media when stripping extra GPS pointers on save.
 - Capture and record-start failures now show an error alert to the user instead of failing silently.
 - The Please Wait loader no longer gets stuck if the project update lock fails to display.
 - The progress dialog now waits for the native hide animation to finish before the entry save completes.

# 98.2.4 - build 9824

 - Fixed double-tap on Take Photo opening the camera twice (an error alert with a stuck modal on the in-app preview); the same guard now covers video recording.
 - Capture buttons are now disabled while a capture is in flight and re-enabled when back from the camera.
 - The Please Wait loader now bridges the native camera launch gap instead of dismissing before the camera has opened.

# 98.2.3 - build 9823

 - Fixed the Android software keyboard covering the bottom of the screen on Android 15+
 - The edge-to-edge plugin is now pinned to exact 8.0.6, because 8.0.7+ collapses the WebView bottom margin while the keyboard is open.

# 98.2.2 - build 9822

 - Fixed a crash when pressing the Android hardware back button while a project update is in flight on the entries page (navigation is now locked until the update completes).

# 98.2.1 - build 9821

 - Fixed a crash when opening an entry for editing whose group answers predate the form (missing group child answers are now shown empty instead of crashing).
 - Fixed back-button navigation in the entry editor being swallowed before reaching the previous question.

# 98.2.0 - build 9820

 - Added an in-app (embedded) camera for photo questions with live preview, flash handling, orientation-aware resize, and 1024x768 captures for server requirements, plus a settings toggle to enable it.
 - Added video recording mode to the in-app camera preview, wired into bootstrap, settings, and the video flow.
 - Preserved EXIF data in embedded camera captures, including large captures and JPEG segment copy; strip out-of-line GPS bytes when removing EXIF.
 - Hardened the camera session lifecycle: serialize teardown and recording, recover the preview when backgrounded mid-startup, surface open/init/finalize failures to the user, and release native sessions and image memory on failure.
 - Fixed photo replacement and retake flows to preserve existing media on dismiss or failure and keep video refs when a native retake fails.
 - Hardened branch media and file-delete handling: defer deletions to hierarchy save, scope the delete queue by entry, reset stale queues when opening entries, guard saves against stale queues, hide blanked-answer media on branch reopen, and drop branch deletions on quit.
 - Fixed saved-answers crashes (missing keys, hits-cap overflow) and capped hits per append; bound title filter params to prevent SQLite errors.
 - Fixed entries-filter counts going stale during reset and failures, preserving filter state and debouncing updates.
 - Hardened error reporting with non-serializable-safe context and capped function values, and track failed video captures; guarded the back button during export and download prompts.
 - Added the @capgo/camera-preview plugin to native platforms and handled its Vite vendor chunking.

# 98.1.0 - build 9810

 - Added a draw pad for photo questions, opened from the photo media popover and the photo question.
 - Unified pen colour and thickness into a single settings modal; added signature_pad dependency.
 - Hardened the draw/photo save workflow: block saves during background loads, claim a draw lock, keep the original photo on clear, and prevent blank-canvas replacement.
 - Prevented temp file overwrite on failed moves and backed up the original file before atomic move.
 - Retry restore and report/recover from a recoverable backup; promote the answer to a `.bak` on recoverable backup.
 - Fixed drawing workflow, file save, and popover action handling; ignore the back button while the draw modal is open.
 - Fixed saving media while the background photo loads; reset the loading flag on background load failure.

# 98.0.0 - build 9800

 - Migrated the build toolchain from Vue CLI to Vite (VITE_ environment variables and a WEBVIEW build mode).
 - Upgraded to Ionic 9 and bumped peer dependencies.
 - Added the capacitor-native-settings plugin and diagnostic plugin features to the native config.
 - Handle notification permission denied for the Android foreground download service.
 - Stopped phantom photo & video media being saved when a capture is cancelled.
 - Fixed decimal and integer question inputs decrementing instead of incrementing on step.
 - Prevented crashes on missing or invalid answers.
 - Guarded loader removal against a missing element.
 - Updated the web app title to Epicollect5.
 - Create the project logo directory before download to avoid failures.
 - Migrated unit tests to Vitest (e2e tests removed).

# 88.9.9 - build 8899

 - Block back-nav and abort mid-download when project changes; 
 - Block downloads while entries unsynced/errored; 
 - Stop downloads for trashed projects; 
 - Docs link in confirmation dialogs.
 - Refactored multiple modal dismissal to avoid race condition errors. 
 - Switched to Capawesome foreground-service plugin; 
 - Delete entries/media of server-deleted forms; remove orphaned branch entries and related media.
 - Guard navigation against deleted parents with confirmation dialog;
 - Filter stale forms in branch export;
 - iOS datetime styles, location-title size, input borders;
 - Project search as a base64 data URI embedded in the search response (`logo_base64`); falls back to the client-side logo URL when the feature flag is off; 

# 88.9.8 - build 8898

 - Fixed bug with upload progress (delays too long)

# 88.9.7 - build 8897

- Added entries download progress service
- Resume interrupted downloads with per-form progress UI, resume/restart prompts.
- Added clear-progress action and progress modal with cancel.

# 88.9.6 - build 8896

- Export entries as a compressed archive for sharing
- "Send to Device" export to store project data on the device
- Real-time progress modal with percentage during exports

# 88.9.5 - build 8895

- Added ability to export project entries to CSV files.
- Integrated geographic coordinate conversion to UTM format for location.
- Enhanced file export mechanism with better directory management across Android and iOS platforms.
- Expanded multi-language support with localized labels for entry export functionality.

# 88.9.4 - build 8894

- Added PWA support
- Fixed bugs and stability improvements

# 88.9.3 - build 8893

- Added Media export option.
- Entry-limit checks removed from the app.
- iOS file sharing and in-place document opening enabled.
- Localized labels for media export added.
- Export and filesystem flows unified to use app Documents folder

# 88.9.2 - build 8892

- Fixed incomplete entry banner in the branch entries view.
- Stronger language files validation
- Fixed Catalan translation

# 88.9.1 - build 8891

- Added German translation

# 88.9.0 - build 8890

 - Added feature to clone a single entry or branch entry

# 88.8.1

- Enhanced Slovenian translation

# 88.8.0 - build 8880

- Capacitor 8 update
- Fixed navigation to prevent accidental back-button dismissal while audio, video encoding, or location modals are open.
- Enhanced barcode scanner with improved hint detection for better scanning accuracy.
- Audio is recorded as AAC with mp4 extension and 64kbps bitrate on both Android and iOS.
- Video is encoded as AAC/H264 with mp4 extension, 30fps and ~2Mbps bitrate on both Android and iOS.
- Android Target SDK updated to 36 (Android 15)


# 87.2.5 - build 8725

- Updated several dependency versions.
- Fake photos now use dynamically generated test images.
- Improved handling of data-URL/base64 image inputs.
- Enhanced error handling and propagation for fake photo creation.

# 87.2.4 - build 8724

- Better uuid v4 generation
- Better DATE sanitization for DATE questions

# 87.2.3 - build 8723

- Increased delay for uploads, both data and media, to avoid server overload

# 87.2.2 - build 8722

- Added warning card on entries upload page to inform users media must be uploaded separately

# 87.2.1 - build 8721

- Added copy button to location edit panel to copy lat, long to clipboard
- Fixed toast not showing on Android 12 and below when copying to clipboard

# 87.2.0 - build 8720

- Replace barcode plugin with Capacitor one
- Fixed bugs and stability improvements

# 87.1.0 - build 8710

- Upgraded cordova sqlite storage plugin to support 16kb page size devices

# 87.0.0 - build 8700

- Upgraded to Capacitor 7 to target API 35 (Android 15)
- Fixed edge-to-edge issue on Android 15 using new plugin
- Fixed bugs and stability improvements
- Fixed regression bugs

# 86.2.2 - build 8622

- Using exact match when searching for projects opened by an App Link

# 86.2.1 - build 8621

- Updated build number to match Ionic 8 - Capacitor 6 versions
- Fixed wrong sorting of forms on the download entries page
- Fixed header for alert notification
- Added Slovenian translation
- Added warning about manual project addition on the projects page
- Fixed bugs and stability improvements


# 76.1.0 - build 7610

- Potential fix for "Error code 1" on IOS by using private temp folder
- Replaced toast Ionic library with Capacitor one due to bugs
- Added timeout to DB opening due to warnings
- Fixed bugs and stability improvements

# 7.0.4

- Added Catalan translation
- Fixed permissions issues on Android 11

# 7.0.3

- UI improvements
- Disabled Ionic 8 dynamic fonts as CSS zoom is used

# 7.0.1

- Location popover UI improvements
- Capacitor 6 update
- Ionic 8 update
