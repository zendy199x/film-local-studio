# v3.5.7 — Brand and scoped loading verification

Base: FilmStudio-3.5.6 ZIP. Node v22.16.0 on Linux with `NODE_OPTIONS='--experimental-strip-types --experimental-transform-types'` for TypeScript and spawned test servers. Target remains Node 24.16.0 and pnpm 10.x.

- Full automated suite: 99 passed, 0 failed (97 existing + 2 regression cases).
- New cases: unrelated downloads do not block ready packs; required missing model and real GPU activity remain blockers. Runner idle distinguishes download-only from GPU busy.
- Chromium fixture: actual dashboard HTML, simulated HTTP responses and storage, supplied branding images embedded as data URLs in test fixture only. Verified first-load skeleton, local overlay, retained rows and identical panel height/header position during refresh, nonblocking download row and image loading. No page JS errors.
- Direct localhost navigation was blocked by browser environment. Actual macOS browser, Phosphene inference and concurrent download/render acceptance remain untested. Engine errors remain authoritative.
- Existing draft persistence, ENV and production presets retained. No new dependencies.
