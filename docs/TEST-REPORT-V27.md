# v2.7 Test Report — one-command startup and cinematic guard

Environment: Linux; Node v22.16.0 with `NODE_OPTIONS=--experimental-strip-types`; FFmpeg and ffprobe present. No pnpm, NVM Node 24.16.0 or Apple Silicon inference in this environment. Node 24.16.0 is the pinned target; startup intentionally rejects other versions.

- `node --test tests/*.test.ts tests/*.test.mjs` with the Node 22 compatibility flag: 47/47 PASS.
- `tsc --noEmit --typeRoots /usr/local/slides_js/node_modules/@types`: PASS.
- `node --check scripts/start.mjs`, `node --check src/startup.mjs` and extracted dashboard JS: PASS.
- `node scripts/test-studio-server.mjs` with the Node 22 compatibility flag: PASS (fresh 15s mock, API, subtitle tracks and revision). This explicitly opts in to mock; not production output.
- New startup tests: provider selection, loopback restriction, bounded polling, Ollama tags fixture, model requirements, Phosphene download state. Real macOS `open`, app startup, and CLI serve fallback need device verification.
- Production API policy: rejects mock/demo requests when `STUDIO_ALLOW_MOCK_UI=0`; accepts non-mock Blueprint into queue. Does not test actual video inference.
- Cinematic guard: native dimensions, High H3 Best, reject low native dimensions, prompt preservation, freeze intent. No claim of artistic quality or actual model response; on-device smoke test necessary.
- Real Phosphene/Ollama generation, LoRA training, RIFE runtime and external phoneme evaluator remain unverified. Some add-ons still require manual use. No new video is presented as real generation.
