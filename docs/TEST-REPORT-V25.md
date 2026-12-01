# v2.5 verification — 2026-12-01

- 36/36 Node tests passed (28 inherited, 8 added: providers, interpolation config, speed guard, keyframe validation and capability, LoRA verdict/trigger, external phoneme report gate, dataset count and FFmpeg freeze detection).
- TypeScript strict check passed using installed Node type definitions (`tsc --noEmit --typeRoots .../ts-node/node_modules/@types`); runtime uses Node 22.16.0 native type stripping.
- Actual HTTP server test printed PASS: fresh 15s mock, dashboard, origin checks, invalid settings, revision patch, byte ranges, subtitles.
- CLI fresh 15s mock exported final.mp4 and bilingual.mp4. FFmpeg gates ran. Final report: 1280x720 30fps, 15 seconds, -15.3 LUFS, -1.4 dBTP, EN/VI tracks. The animation is the original A Paper Star fixture, not AI inference.
- Subsequent CLI resume hit container execution timeout; not marked passed. Previous v2.4 export matrix tests not rerun in this turn. pnpm executable not available here; underlying Node commands executed directly. No live Phosphene, Ollama, RIFE, LoRA training, phoneme evaluator, or Apple GPU available in test environment. End-keyframe network request shape is derived from public docs, not validated on installed Mac. Optical interpolation runtime not exhaustively tested.
- No claim of perfect visual identity, lip sync, music quality or cinematic equivalence. Add-ons listed as manual remain manual. External evaluator is not supplied. See ADVANCED.md and MODEL-MATRIX.md.
