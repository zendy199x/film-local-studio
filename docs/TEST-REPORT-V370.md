# v3.7.0 test report

Environment: Linux container; Node 22.16.0, experimental TypeScript strip-types flag inherited by child processes; system FFmpeg and TypeScript. The target remains Node 24.16.0 and pnpm 10.x.

- `NODE_OPTIONS=--experimental-strip-types node --test tests/*.test.ts tests/*.test.mjs`: 116 tests, 116 passed, 0 failed.
- `tsc --noEmit --typeRoots /opt/nvm/versions/node/v22.16.0/lib/node_modules/ts-node/node_modules/@types`: passed.
- Extracted dashboard inline JavaScript and `node --check`: passed (syntax, not an interactive browser test).

New tests: structured cinematic prompts and time validation; global sound-event timeline; new form controls propagated to ChatGPT prompt and draft validation; One Shot payload capability gating; H3 native Extend eligibility and real FFmpeg append-segment slicing with synthetic technical media; canonical supplemental view selection; planned world-state snapshots; abrupt scene-cut detection from decoded synthetic frames.

Existing test suite includes validation, preflight, checkpoint and revision policy, audio/media checks, HTTP server/draft, and fixture-based boundary retry. No Apple Silicon GPU inference, no live Phosphene Extend or One Shot, no actual ComfyUI Wan/SeedVR2/MMAudio inference and no real-model artistic comparison performed. No cinematic video demo produced for this release. Native Extend is off by default. The One Shot path is a separate CLI preview. Neither technical test fixtures nor model-reported scores establish perceptual quality parity with commercial products.
