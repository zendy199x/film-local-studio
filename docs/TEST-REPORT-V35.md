# v3.5.0 test report

Environment: Linux, Node 22.16.0 with `--experimental-strip-types`, installed TypeScript and Node definitions. Node 24.16.0 and pnpm 10.x remain the target, but were not executed here.

- 86/86 automated tests passed (`node --test tests/*.test.ts tests/*.test.mjs` with NODE_OPTIONS experimental strip types). Four new art-direction tests, including editable/blank styles, exact UI preset match, style propagation to shot prompts and cross-location QA instructions.
- Existing HTTP test extended to verify Film Brief style in validation response and actual persisted production.json. Dialogue, usage, provider and music rules remain enforced.
- TypeScript strict check passed.
- HTML textarea contents checked against film-preset.json, dashboard script syntax checked with node --check.
- ZIP includes .env, .env.example, .gitignore, .nvmrc, .npmrc, pnpm-lock.yaml, sources and docs.

Not tested: live Phosphene/ComfyUI/Ollama inference, actual visual style matching, Mac GPU, actual browser interactions, full film render in this revision. No new video mock presented as cinematic footage. The new style checks use sampled vision judgments and can be wrong; human review is still required. Existing advanced runtime limitations remain.
