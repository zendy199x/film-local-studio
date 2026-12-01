# v3.4.2 — Clipboard UX regression report

- Existing automated suite: 80/80 passed on Linux, Node 22.16.0 with `NODE_OPTIONS=--experimental-strip-types` (including subprocesses).
- Chromium browser test of actual dashboard HTML with simulated API and Clipboard responses: missing idea, toast dismissal, loading/disabled state on both copy buttons, confirmed copy and copied payload, clipboard rejection and selected manual-copy fallback, retry without new API request, API error, and no JavaScript page errors: passed.
- Browser navigation to local test server was blocked by environment; browser tests used injected responses, not real OS clipboard permissions. Safari and macOS native clipboard remain to be verified.
- No inference or production engine changes. Node 24.16.0 / pnpm 10.x requirements preserved.
