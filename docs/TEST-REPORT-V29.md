# v2.9 verification report

Actual environment: Linux, Node 22.16.0 with `--experimental-strip-types`, FFmpeg/ffprobe, TypeScript global compiler. Target remains macOS M1 Max, Node 24.16.0, pnpm 10.x. Neither target macOS nor Phosphene/Ollama inference nor pnpm installed in this environment.

- PASS 54/54 `NODE_OPTIONS=--experimental-strip-types node --test tests/*.test.ts tests/*.test.mjs` (50 inherited + 4 Film Brief/encoding tests). New cases cover prompt assembly, invalid brief, exact duration / no dialogue / usage / YuE2 consent, and encoding policy.
- PASS `tsc --noEmit --typeRoots /usr/local/slides_js/node_modules/@types`.
- PASS `node --check` for extracted dashboard JS. This is not a visual browser automation test.
- PASS `NODE_OPTIONS=--experimental-strip-types node scripts/test-studio-server.mjs`: HTTP prompt request with brief, invalid duration rejection before queue, 15-second fresh technical mock, playback, subtitle files and revision.
- PASS `NODE_OPTIONS=--experimental-strip-types node scripts/test-export-matrix.ts`: 16 FPS/subtitle combinations and three extra resolution checks (1-second test media, not live inference). High encoding used by export test. Main default resolution also exercised in matrix.
- ZIP integrity and presence of .env/.env.example, .gitignore, .nvmrc, package files checked during packaging.

Not verified: native Phosphene runner API behavior on user Mac; Node 24 and pnpm on target, Ollama Vision inference, live visual quality or sound/lip-sync. LoRA training, RIFE, external phoneme evaluator and manual add-ons retain prior documented limitations. Brief semantic fidelity is not proven by schema validation. No new mock video supplied as cinematic output. Real example must be run with local AI. No guarantee of Seedance parity. Previous report files are historical.
