# V3.4 verification

- Automated: 73/73 PASS (67 inherited + 5 execution profile unit tests + 1 HTTP profile test).
- Node 22.16.0, NODE_OPTIONS=--experimental-strip-types, Linux.
- TypeScript strict check: PASS using existing Node type definitions.
- Dashboard JS syntax: PASS.
- Chromium with fixture fetch: default hybrid, Wan options enabled/disabled, reset incompatible selections, Ollama render blocking, navigation, 390px responsive width; no page errors. Network navigation blocked by environment; actual HTTP API checked separately.
- HTTP: invalid provider combinations rejected, Ollama-only cannot submit a render even with planOnly flag, ComfyUI-disabled explicit Wan rejected, selected profile persisted without changing defaults.
- No new real video generation, no macOS/Apple GPU, Node 24.16.0 or pnpm 10.26.2 execution. Existing v3.3 media/inference limitations still apply.
