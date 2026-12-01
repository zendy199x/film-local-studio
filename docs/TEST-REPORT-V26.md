# v2.6 verification — NVM / ChatGPT-first workflow

- Target runtime: Node 24.16.0 via `.nvmrc`, pnpm 10.11.0. Native TypeScript stripping is stable in Node 24.12+; obsolete experimental flags removed from production scripts and worker spawn.
- Actual test environment: Linux Node 22.16.0, with `NODE_OPTIONS=--experimental-strip-types` only for the verification commands. The Node 24 binary and pnpm were unavailable; DNS to nodejs.org failed. Do not claim Node 24, pnpm or Mac inference was tested.
- 39/39 automated tests passed, including three new tests for prompt generation, invalid settings/empty idea, and Blueprint preview with preserved story and output overrides.
- TypeScript strict check passed using installed Node type definitions. Dashboard JavaScript and shell script syntax checks passed.
- Actual HTTP integration passed: create prompt, preview a Blueprint, POST the pasted `studio-demo.json` with mock=true, run fresh 15s production, verify report and bilingual output, subtitle playback, byte ranges, revision validation, invalid settings and origin rejection. The test uses synthetic media, not Hailuo inference.
- Historical v2.5 technical/artistic limitations remain; see TEST-REPORT-V25.md, ADVANCED.md and MODEL-MATRIX.md. RIFE, real LoRA, external phoneme evaluator, add-on automation, real Phosphene/Ollama and Mac compatibility are not newly validated. No guarantee of Seedance-equivalent visuals or perfect sound synchronization.
- `scripts/smoke-test.sh`: corrected prior `ppnpm` typos. Full smoke/resume matrix was not rerun.
