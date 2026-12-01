# v2.8 Test Report

Target: NVM Node 24.16.0, pnpm >=10 <11 (10.26.2 allowed), Apple M1 Max 64 GB, Phosphene Free + Ollama. Actual environment: Linux Node 22.16.0 with experimental type stripping, FFmpeg/ffprobe, global tsc and Node type declarations. pnpm not installed; Node 24 and macOS GPU/app not present. Do not interpret tests as real inference.

- Automated tests: 50/50 passed (`NODE_OPTIONS=--experimental-strip-types node --test tests/*.test.ts tests/*.test.mjs`). Includes 3 new ranking/policy tests, plus existing production mock block, model preflight, startup, continuity, subtitles, audio gates and revision tests.
- TypeScript strict check passed with `tsc --noEmit --typeRoots /usr/local/slides_js/node_modules/@types`.
- HTTP integration passed with `NODE_OPTIONS=--experimental-strip-types node scripts/test-studio-server.mjs`: fresh 15s mock job, validation, playback ranges, WebVTT, bilingual MP4 and revision. This is a technical fixture, not a real AI film. No mock video is delivered as a reference-quality output.
- Real live candidate generation, ranking with actual Ollama, H3/LTX audio-driven result, LoRA, RIFE, external phoneme evaluator, macOS launch and pnpm 10.26.2 remain unverified. Add-ons not automated in v2.7 remain manual. Existing projects require a new ID after pipeline change.
- Source reference review: 8 files probed; `57c3(3)` partial decode in later samples. No unsupported quality claims or original footage reuse.
