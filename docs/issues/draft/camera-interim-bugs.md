# Follow-up: interim @capacitor/camera bugs until the #324 pipeline replacement lands

Labels: `bug`, `dependencies`
Related: epicollect5/epicollect5-development-plan#324

## Context

`@capacitor/camera` is now 9.0.0 as the interim step of #324 Phase 0. The plugin's
maintenance audit (`docs/issues/draft/capacitor-9-plugin-health-audit.md`) classifies it
extracted-abandoned: a single rewrite burst (75 of 91 commits in Mar-Apr 2026) by one
cohort, 31 open issues, and #59 open since July with no linked PR. #324 replaces the
pipeline, so this is a tracking issue for the interim period only.

## Bugs that can affect us

- #88 `Camera.takePhoto` reduces the image size to the screen resolution when using
  `editable: 'in-app'`.
- #76 Gallery image decoding lacks downsampling (potential OOM on large images).
- #75 NPE on `ActivityResultLauncher.unregister()` in the legacy Android camera flow.

## Expected

Photo capture and gallery pick keep working at full resolution without OOM or crashes
until #324 lands. Any crash in these paths is captured by Rollbar with the plugin call
context.

## Acceptance

- [ ] Reproduce each bug against 9.0.0 on a device (or confirm it is already covered by #324)
- [ ] Add a workaround or a behavior-assertion test where the bug affects the app
- [ ] Close as covered by #324 once Phase 2 removes `@capacitor/camera`
