---
name: qa
description: Generate QA documentation from a codebase change or QA spec file
---

# QA Documentation

Generate QA documentation from a codebase change or QA spec file.

Follow the **QA Generation Workflow** defined in `docs/workflows/qa.md`.

## Platform caveats

- Do not write or run QA checks for the notification permission warning alert on Android < 13 (API 33). On Android 10-12 Capacitor reports the notification permission as granted even when notifications are turned off in App Info, so the alert is never shown. Only test this alert on Android 13+.
