# v3.5.4 — Connection check UX

- 96/96 inherited Node tests passed in Linux, Node 22.16.0 (`NODE_OPTIONS=--experimental-strip-types`).
- Inline dashboard JavaScript passed `node --check`.
- Chromium regression script `scripts/test-connection-ui.py` passed using the real dashboard HTML and simulated API responses: busy spinner and disabled button, successful Hybrid with optional ComfyUI offline, required Ollama offline, connected Phosphene still downloading, network failure, required ComfyUI offline and successful recovery in Wan profile. No page JavaScript errors observed.
- Browser timeout configured at 15 seconds; not separately tested using an actual 15-second timeout.
- Node 24.16.0, macOS, live Phosphene/Ollama/ComfyUI and GPU inference were not tested. No changes to production model selection, ENV or existing model preflight. Browser test dependencies are optional and not included in pnpm runtime.
