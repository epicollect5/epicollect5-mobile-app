# Lockdown Mode and regex validation

Why the app needs WebAssembly, why it is safe here, and what happens on an iPhone
with Lockdown Mode enabled.

## Why WebAssembly is used

Project definitions are authored and validated server-side with PHP's PCRE
engine. The app must read the same pattern strings the same way, so it evaluates
them with PCRE2 compiled to WebAssembly (`pcre2-wasm`) instead of JavaScript's
`RegExp`:

- JavaScript cannot compile PCRE-only syntax: possessive quantifiers
  (`^[0-9]{3}+$`), atomic groups, conditionals, recursion and subroutine calls,
  `\Q...\E`, `\A`/`\z`, `\h`, `\R`, POSIX classes.
- Worse, JavaScript silently reinterprets some escapes instead of failing, so an
  answer can be accepted or rejected by a pattern the project author never wrote.
- PCRE2 in WASM is one engine on Android, iOS and PWA: the same pattern gets the
  same verdict everywhere.
- Matching is bounded (`matchLimit: 1000000`, `depthLimit: 500`), so a
  pathological pattern throws instead of freezing the UI.

## Why it is safe in Epicollect5

- The engine only compiles and matches pattern strings; it never executes
  project-supplied code.
- WebAssembly runs inside the WebView sandbox: no DOM, filesystem or network
  access. The module is bundled with the app on native builds and lazy-loaded
  from the app's own origin on the PWA - no remote code is fetched.
- Patterns come from project definitions the server already validated with PHP's
  PCRE before they reach the device.
- Resource use is bounded: match/depth limits, a 50-pattern LRU cache whose
  evicted handles are destroyed, and at most two engine initialisation attempts
  per session.
- There is no JavaScript fallback: an answer is never judged by a different
  engine.

## Why Lockdown Mode breaks it on iOS

Lockdown Mode is Apple's hardened mode for devices that may be targeted by
sophisticated attacks. Among other restrictions it disables just-in-time (JIT)
JavaScript compilation. iOS provides WebAssembly only through the JIT, so when
the JIT is disabled JavaScriptCore does not install the `WebAssembly` global at
all, and the engine's glue code throws `Can't find variable: WebAssembly`.

Consequences:

- Project import is refused with "PCRE2 engine could not verify this pattern:
  PCRE2 engine unavailable".
- In an already-imported project, answers to questions with a regex are accepted
  without evaluation, with one `console.warn` per pattern.

There is no API that exposes Lockdown Mode, so the app treats
`platform === ios && typeof WebAssembly === 'undefined'` as its proxy. For that
case it skips the Rollbar reports - a deliberate device configuration the user
can undo is not a defect - and shows a Lockdown Mode alert instead of the generic
one. The proxy is iOS-only: the iOS PWA (`platform === pwa`) and macOS are not
covered.

## How to allow Epicollect5

Settings → Privacy & Security → Lockdown Mode → Customise Websites → Apps →
Epicollect5 on (or turn Lockdown Mode off). Relaunch the app and retry the import.

The user-facing version of this page lives at
<https://docs.epicollect.net/extra/known-issues#lockdown-mode-on-iphone>.

## References

- Apple, *About Lockdown Mode*: <https://support.apple.com/en-us/105120>
- `docs/ARCHITECTURE.md` - *Known Issues*, *Answer Regex Evaluation*
- `docs/known-review-false-positives.md`
