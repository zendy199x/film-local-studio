# v3.5.5 — Draft persistence and blueprint action feedback

## Verified in this environment

- 97/97 Node tests passed, including new `draft-http.test.mjs`: real local HTTP server, atomic workspace draft, process restart, empty values, incomplete JSON, origin rejection, stale write rejection, ignoring readiness fields, no queued production job from autosave.
- TypeScript strict check passed using Node type definitions bundled with ts-node in the test environment.
- Dashboard JavaScript syntax check passed.
- Chromium UI test (`scripts/test-draft-ui.py`) passed: import and invalid-file protection, applying output settings, validation success/error, model ready/missing/unknown feedback, Generate blocked feedback, clipboard fallback, restoration of fields from simulated persisted workspace in a fresh browser, reset preset preserves story and export settings, full reset cancel/confirm, reset persistence.
- Existing Chromium connection UI regression test passed: loading, optional/required services, error recovery.

## Limitations

Linux, Node 22.16.0 with `NODE_OPTIONS='--experimental-strip-types --disable-warning=ExperimentalWarning'`; source targets Node 24.16.0 and pnpm 10.x. Chromium direct navigation is blocked in this environment, so the UI test uses actual HTML and simulated fetch and browser storage (no genuine browser-profile restart verification). The HTTP test verifies actual disk persistence across server restarts. No MacBook, Safari clipboard, Phosphene/Ollama/Wan inference, or real render was tested for this UI-focused release. Single draft per workspace, not project history. In a browser without local storage, unsynced edits can be lost if the page closes before disk confirmation; UI warns if persistence fails. The startup script still uses ENV to decide which applications to launch. Existing user content cannot be recovered retroactively from v3.5.4.
