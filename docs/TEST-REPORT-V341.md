# 3.4.1 dialogue validation hotfix — test report

Base: FilmStudio-3.4.zip (all existing source and fixtures preserved). No user failing JSON supplied; reproduced the generic failure using invalid s002 dialogue variants.

- 80/80 automated tests PASS (73 inherited, 7 new). Existing HTTP test expanded to check validation, preflight and submission errors before media discovery, and valid normalized dialogue preview.
- TypeScript strict check PASS (`tsc --noEmit --typeRoots` with available Node types).
- Dashboard JS syntax PASS (`node --check`). UI repair button not browser-tested in this turn.
- No Phosphene/Ollama/ComfyUI inference or macOS run; Node 22.16.0 with experimental type stripping on Linux. Node 24.16.0 and pnpm 10.x target configuration unchanged.
- No media generation performed; this is a Blueprint validation hotfix. Exact offending field in the user's original JSON is unknown until the original JSON is checked.
