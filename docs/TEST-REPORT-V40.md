# 4.0 research integration candidate — validation

- Node 22.16.0 Linux, `NODE_OPTIONS=--experimental-strip-types` (target deployment Node 24.16.0).
- 124/124 automated tests passed before last spatial CLI and prompt edits; see updated TAP output for final rerun.
- Strict TypeScript check with available global Node typings; dashboard JS and Python syntax checked.
- Actual HTTP 15-second fixture production passed, including subtitles, final frame decode gate and audio checks, byte-range playback. Mock/technical fixtures explicitly identified; no AI output asserted.
- OpenCV optical flow executed on 72 decoded fixture frames, 35 comparisons, no spike detected.
- Static mask compositor executed on a three-second fixture (same video on both inputs, so this confirms plumbing/encoding only, not generative editing).
- DINO, MMAudio, SeedVR2 weights not installed/tested; no real Phosphene/Ollama/Wan Apple GPU inference or browser interaction in this turn.
- Exact lip sync, native multi-shot orchestration, tracked inpainting, end-to-end acoustic event synchronization and production-grade physical QA are incomplete. See RESEARCH-V40.md.
