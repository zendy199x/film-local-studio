# v3.5.1 — Prompt synchronization regression report

- Node 22.16.0 on Linux, `NODE_OPTIONS=--experimental-strip-types node --test tests/*.test.ts tests/*.test.mjs`: 88/88 passed (86 existing + 2 new prompt tests).
- TypeScript strict check: passed using installed Node type definitions.
- Dashboard JavaScript syntax: passed (`node --check`).
- Chromium local HTML fixture with API responses from actual Studio HTTP server through Python test harness and simulated clipboard: passed initial 2K/30 copy, automatic update to portrait 4K/120 plus duration/subtitles/quality, unchanged clipboard until explicit copy, fresh Copy again, immediate copy after custom style edit, clearing idea invalidates preview; no page errors.
- Direct Chromium localhost navigation was blocked by environment policy; real browser clipboard permissions and macOS/Node 24/pnpm 10.26.2 have not been tested here. No AI inference run for this UI/prompt patch. No change to generation engines or export capabilities.
