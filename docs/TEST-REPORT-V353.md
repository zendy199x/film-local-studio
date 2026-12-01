# v3.5.3 — Live Model Verification

## Verified in the Linux development container
- 96/96 Node automated tests passed (Node 22.16.0 with `NODE_OPTIONS=--experimental-strip-types`).
- TypeScript strict check passed using installed Node type definitions.
- Dashboard inline JavaScript syntax passed `node --check`.
- Fake local HTTP Phosphene server: repeated checks using the same client see newly installed LTX/FLUX/TTS, download progress and the disappearance of the download lock; Q8 availability is evaluated when advertised.
- Busy GPU, paused queue, restart and global hold prevent new UI production; absent pack data remains unknown.
- HTTP Generate route: disconnected engine returns blocked and does not create a job.
- Previous 94 tests retained, including Blueprint continuity, art direction, provider profiles and output settings.

## Limitations
No live macOS Phosphene 5.0.99, Ollama/ComfyUI inference, GPU weight loading or real browser interaction was tested. The model inventory is only as accurate as the engine's live API; unknown items require explicit confirmation and the real runner can still reject them. Polling never submits a production automatically. No forced restart, licence acceptance, download initiation or GPU warm-up is performed. Node 24.16.0/pnpm 10.x target is unchanged, but that runtime was not available for these tests. Existing advanced-feature limitations remain.

## API references
- https://phosphene.video/docs/api/ (`/agents/info`, `/status`, app-model download lock, runtime state)
- https://github.com/mrbizarro/phosphene/blob/main/docs/API.md
