# V3.1 — Cinematic defaults and flexible runtime

## Reference review
Nine supplied MP4s (0fa6, 1bf9, 2b0a, 5d51, 9b0e, 29b6, 57c3, 66e5, 157a) were probed locally. All report 1276 × 720 and 30 fps, with durations 30.18–153.69 seconds. Four sampled frames per clip were successfully extracted and inspected. Reference observations: distinctive silhouettes and costumes, sculpted/stylized 3D characters, expressive close-ups, purposeful practical lighting, recurring props, shot/reverse-shot, montage and action/reaction staging, quiet emotional payoff. These are aesthetic targets, not proof of the original rendering engine or sound workflow. No full soundtrack analysis or new AI render was performed for this update. No reference MP4 was embedded in the release.

## Changes
- `src/film-preset.json` and prefilled HTML fields: 60s creative target, original character and world design, cinematic art direction, continuity, sound direction. Genre selected by story. Clear/edit fields without silent replacement; Reset restores defaults without touching story, title, usage, music consent.
- `src/film-brief.ts`: advisory ±20% window, actual frame-aligned runtime in preview, no hard equality check. Strict usage, no-dialogue and YuE2 permissions retained. Existing Blueprint limits/continuity/QA unchanged.
- `src/chatgpt.ts` and director docs: no padding or truncation to meet target. Output settings are still exact; artistic runtime is not. Default when no structured brief is supplied: 60s with the preset.
- UI: live duration guidance, preview of actual seconds and advisory warning. Existing Generate, queue, review and library retained.

## Tests actually executed
- Node 22.16.0 on Linux with `NODE_OPTIONS=--experimental-strip-types node --test tests/*.test.ts tests/*.test.mjs`: **57/57 PASS** (initial invocation without inherited NODE_OPTIONS failed the child-process test; rerun with inherited compatibility flag passed).
- TypeScript strict `tsc --noEmit --typeRoots /opt/nvm/versions/node/v22.16.0/lib/node_modules/ts-node/node_modules/@types`: PASS.
- Dashboard JS `node --check`: PASS.
- Real local HTTP integration: `NODE_OPTIONS=--experimental-strip-types node scripts/test-studio-server.mjs`: PASS, including validating a 15s Blueprint against a 60s target, submitting it, technical mock pipeline export, usage rejection, revision, WebVTT and byte-range playback.
- Chromium with fixture API responses: checked default text values against preset JSON, empty story, 60s target, live hint at 90s, custom/cleared values sent in prompt request, reset preserves story, warning for mismatched runtime, responsive 390px width, no page errors. PASS. This browser check did not connect to actual Phosphene/Ollama.

## Limits
Node 24.16.0, pnpm 10.26.2, macOS, Phosphene, Ollama inference and actual cinematic output were not tested in this environment. Previous engine integration/advanced feature limitations remain. No claim of Seedance-equivalent quality. Mock is a technical test only and disabled in production UI. A 60s target may consume more GPU time; the actual timeline remains the sum of validated shot durations. The preset cannot guarantee consistent identity or artistic/sound quality.
