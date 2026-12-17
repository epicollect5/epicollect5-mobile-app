# Follow-up: camera plugin bugs and the native camera fork

Labels: `bug`, `dependencies`
Related: epicollect5/epicollect5-development-plan#324

## Context

The app keeps the legacy `Camera.getPhoto()` flow and consumes our fork
`@epicollect5/capacitor-native-camera`
(`epicollect5/capacitor-native-camera`, pinned by tag). The plugin's maintenance
audit (`docs/issues/draft/capacitor-9-plugin-health-audit.md`) classifies
`@capacitor/camera` as extracted-abandoned, so the fork owns the fixes we need.

## Upstream bugs and what the fork does

- #75 NPE on `ActivityResultLauncher.unregister()` in the legacy Android gallery flow:
  **fixed in the fork**. The pending picker result delivered during `register()` is
  now consumed without relaunching the picker or unregistering a null launcher.
- #76 Gallery image decoding lacks downsampling (OOM risk): **partly addressed**.
  The single gallery pick now runs off the main thread and camera captures are
  downsampled before decoding; the multi-pick branch is unused by the app.
- #88 `takePhoto` reduces the image size with `editable: 'in-app'`: not our path
  (`takePhoto` is unused).
- #48 / #56 / #59: new `takePhoto` / `chooseFromGallery` flow only, not our path.

## Acceptance

- [ ] Fork tagged (`v9.0.1-ec5.4`) and consumed by the app
- [ ] The Android 10 two-attempt repro (pick, app restarts, pick again) no longer
      crashes and the first photo is attached
- [ ] Device QA on Android 10 and a 13+ device, and iOS gallery/capture
- [ ] Close this draft once the app ships the fork
