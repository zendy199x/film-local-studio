# Firm Local Studio 3.6.0 — continuity-first local production

## Start on Apple Silicon
Use Node 24.16.0 (NVM), pnpm 10.x (10.26.2 is fine), FFmpeg and FFprobe. Keep the previous `.env` and `workspace/` if customized. The ZIP includes both `.env` and `.env.example`. Hidden files are visible in Finder with Cmd+Shift+period.

```sh
nvm use 24.16.0
pnpm install --frozen-lockfile
pnpm start
```
Open http://127.0.0.1:4177. Existing film IDs with old checkpoint fingerprints cannot resume in 3.6.0: use a new Blueprint ID; previous completed exports are not deleted. The draft autosave remains compatible.

## Local execution profiles
- Recommended: `STUDIO_PROVIDER=hybrid`, `STUDIO_ENABLE_COMFYUI=0`: Phosphene Free generates assets, motion, voices and sound; Ollama handles QA and optional planning/revision. No cloud generation API keys.
- `phosphene`: media production and technical QA, without Ollama. This is weaker for visual continuity; a human review is needed.
- `ollama`: local planning/revision only, not a video engine.
- Hybrid + ComfyUI: set `STUDIO_ENABLE_COMFYUI=1` or select installed ComfyUI in the UI. Auto compares Wan only for eligible independent shots. Explicit Wan/Multi routes still require the matching local nodes/weights. Dialogue, native sound, end keyframes and some LoRA workflows stay with Phosphene. See COMFYUI.md.

Default remains Painterly Cinematic 3D/2.5D, ~60 seconds, 2K/30 FPS, High, two accepted takes within the Blueprint budget. Start with the live 15s example. Model downloads and the optional manual ChatGPT copy/paste workflow need internet; once weights are downloaded, run offline for strongest assurance. Studio uses loopback HTTP, no cloud generation adapters; external engines/custom nodes can have their own network behavior. Do not use remote/cloud Ollama tags or untrusted custom nodes. For entirely offline writing, use the installed Ollama director model instead of ChatGPT. No GPU inference has been run in this Linux test environment.

## New pipeline
1. Validate Blueprint and live model requirements.
2. Create sequence planning report grouped by consecutive location; generate canonical character, world and prop assets.
3. Create and review independent storyboard anchors before starting video inference. Linked shots still wait for the preceding accepted frame.
4. Render candidate shot, check media and native audio, then sampled vision QA. Check adjacent-shot boundary **before** approval; feed failed boundary repair into the next bounded take. Never accept a failed take. If all fail, preserve checkpoints and stop.
5. H3 Add Sound: retain the selected picture; retry a completed but invalid/silent sound take within review attempt budget. Ambiguous submissions, missing weights and engine failures require explicit recovery, not blind retries.
6. Master and verify output. `exports/sequence-plan.json` and `exports/timeline.json` record planned groups and chosen takes, including `approvedSoundTake` for regenerated sound. Per-take reports in `qa/`.

## Local-only limitations and roadmap
This release is sequence-aware shot orchestration, **not** native continuous latent/video generation. No unverified One Shot, Extend or H3 continuation endpoint is added. Existing previous-frame image conditioning and prompt-based continuity are used; next research phase is to validate the exact Phosphene runner contract on the user's version and then integrate native continuation. Cross-shot Ollama QA is sampled/heuristic; it cannot guarantee perfect motion, exact lip sync, or synchronized Foley events. Audio retakes check coverage, decoding and audibility, not event-level semantic alignment. No benchmark parity with Seedance, Sora, Higgsfield, Veo or Kling is claimed. SeedVR2, MMAudio, DINO, VBench and independent phoneme QA remain optional research/validation targets. No Pro dependencies are added.
