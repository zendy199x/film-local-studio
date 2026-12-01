# v3.3 test report

Environment: Linux, Node 22.16.0 (`NODE_OPTIONS=--experimental-strip-types`), FFmpeg/FFprobe, system TypeScript and Chromium. The package targets NVM Node 24.16.0 and pnpm 10.x; neither target runtime nor macOS/M1 inference is available in this environment.

## Executed

- `NODE_OPTIONS=--experimental-strip-types node --test tests/*.test.ts tests/*.test.mjs`: **67/67 passed**, including 7 new tests covering Wan routing compatibility, local-only graph, native vs 4K separation, node/model checks, revision dependency plan, actual checkpoint file copying, and local HTTP test-server contract for ComfyUI. ComfyUI responses are fixtures, not GPU inference. Existing tests preserved.
- `tsc --noEmit --typeRoots /opt/nvm/versions/node/v22.16.0/lib/node_modules/ts-node/node_modules/@types`: passed strict type-check; system tool used, no new runtime dependency.
- `NODE_OPTIONS=--experimental-strip-types node scripts/test-studio-server.mjs`: passed fresh 15-second technical/mock HTTP pipeline, JSON validation, file export, revision patch validation, subtitles and byte-range playback.
- `NODE_OPTIONS=--experimental-strip-types STUDIO_INTERPOLATION=repeat node scripts/test-export-matrix.ts`: passed all 16 FPS/subtitle combinations at baseline size, five additional dimensions, and 2K/4K landscape and portrait at 30fps with soft/burned bilingual subtitles. Inputs are one-second test media, not AI cinema. 4K 60/120fps not explicitly tested.
- Dashboard script `node --check`: passed. Chromium loaded real dashboard HTML with controlled API responses (direct local browser navigation blocked by environment); confirmed default 60s / 2K / Auto / two takes / blank story, reset preserves story, route/upscale UI, output summary, and responsive 390px width; no JS exceptions. HTTP server exercised separately.

## Not verified

- Live ComfyUI Wan 2.2 or AI upscaler on M1 Max, live Phosphene, Ollama Vision, actual `pnpm start` on macOS, GPU memory behavior, runtime node schema variants, full end-to-end real selective revision, artistic continuity, audio/lip-sync, temporal SR. The image-based SR path may introduce temporal flicker. Do not call the visual quality identical to Seedance or the references.
- 14B/Animate/S2V, ControlNet, temporal video super-resolution, all previously incomplete Phosphene add-ons/phoneme evaluator integrations are not implemented in this release. See docs/COMFYUI.md and docs/ADVANCED.md. RIFE, Whisper, LoRA still require their respective dependencies and real inference tests.

No mock film is presented as a production film. Run a short real render first and inspect its images and sound before making a one-minute movie.
