# Follow-up: video-editor fork - wrong video height and width

Labels: `bug`, `dependencies`

## Context

We use our fork of `@whiteguru/capacitor-plugin-video-editor`
(`github:epicollect5/capacitor-plugin-video-editor`) from
`src/use/questions/video-shoot.js` (`VideoEditor.edit`). The plugin health audit
(`docs/issues/draft/capacitor-9-plugin-health-audit.md`) classifies it extracted-thin:
the upstream repo is mostly dependabot commits by a small set of authors.

Upstream open bug: dragermrb/capacitor-plugin-video-editor#28 "Wrong video height and
width".

## Expected

The transcoded video keeps the source dimensions and orientation, so the uploaded media
matches what the user recorded.

## Acceptance

- [ ] Reproduce #28 with a portrait and a landscape recording
- [ ] Fix in our fork (preferred) or carry a documented workaround
- [ ] Add a behavior-assertion test for the output dimensions if the flow is testable
