# v3.0 — Studio Workspace test report

Base: Local AI Film Studio v2.9 ZIP. Changes primarily in `src/dashboard.html`, package version and documentation. Existing media pipeline and ENV policy unchanged.

## Executed
- Linux Node v22.16.0: `NODE_OPTIONS=--experimental-strip-types node --test tests/*.test.ts tests/*.test.mjs` — 54/54 PASS. First attempt without inherited NODE_OPTIONS failed one subprocess test because Node 22 requires the type-stripping flag; rerun with the inherited option passed.
- Dashboard JavaScript `node --check`; DOM ID inspection: no duplicate or missing referenced IDs.
- Local Studio HTTP server: real `/api/capabilities`, `/api/chatgpt-prompt`, `/api/validate-blueprint` responses checked using HTTP client.
- Chromium via Playwright: browser navigation to local server blocked by environment policy (`ERR_BLOCKED_BY_ADMINISTRATOR`). Used browser `set_content` for isolated frontend test with fixture fetch responses (prompt and validation responses collected from real Studio server). Checked copy prompt, JSON input, missing model blocks submit, ready model submits once and navigates to Production, mock hidden, desktop/mobile no horizontal overflow, no uncaught page errors. Media readiness and submission simulated; no actual AI render initiated.
- Visually inspected Film Brief and Generate Video screenshots, rendered from actual HTML with fixture API data. These are UI screenshots, not live Phosphene status.

## Not tested here
- Native macOS browser/server end-to-end, Node 24.16.0 and pnpm 10.26.2 execution, Phosphene/Ollama real inference, optional advanced runtimes.
- No new mock or actual movie generated in this UI release. Existing pipeline and prior release limitations remain.
