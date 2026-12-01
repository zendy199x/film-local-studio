# v3.5.2 continuity update — test report

- 94/94 automated tests passed under Linux, Node 22.16.0, with `NODE_OPTIONS='--experimental-strip-types --disable-warning=ExperimentalWarning'` inherited by HTTP child processes. Initial run without inherited flags had two HTTP startup failures; rerun passed all tests.
- TypeScript strict check passed using installed Node type definitions; extracted dashboard JavaScript passed `node --check`.
- New tests: aggregate diagnostics, explicit offscreen transition, invalid transition rejection, revision field lock, shared prompt contract, dashboard repair routing (source assertion, not browser interaction).
- Original user Blueprint produced 17 continuity diagnostics, including eight mismatched prop states. Corrected Blueprint passed `validate` and `previewBlueprint`: 20 shots, 75 s, 1920x1080, 30fps, high quality, both subtitles. Corrections include explicit offscreen transitions, wardrobe reasons as character-keyed maps, empty prop maps and ordered story beats. No media generation performed.
- No new runtime dependencies. Node 24.16.0 and pnpm 10.x remain target versions, not verified on this Linux runtime. No actual Phosphene/Ollama/ComfyUI inference, browser clipboard or macOS run in this update. Validator checks structural consistency, not truth of the narrative or artistic output.
