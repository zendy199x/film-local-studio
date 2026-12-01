# Test report — v3.6.0

- Linux, Node 22.16.0 with `NODE_OPTIONS=--experimental-strip-types`; 106 tests passed, 0 failed. Target Node 24.16.0/macOS not available here.
- `tsc --noEmit` passed using installed Node type definitions via `--typeRoots` (no dependency changes in the ZIP).
- New tests cover sequence plan/order/duration, conditional continuation prompt, loopback-only Phosphene origin, rejection of obvious cloud Ollama model tags, Auto Wan avoidance for linked shots, and candidate boundary failure -> retry -> approval with a technical fixture and stubbed QA.
- Existing HTTP tests use local test servers. No live inference, no cinematic demo generated, no real GPU benchmark, no UI browser regression test in this release. Sound-only retry and storyboard scheduling are implemented but not separately exercised end-to-end against real services.
- Native continuous video generation, temporal super-resolution, phoneme and event-level audio verification remain unverified/optional research.
