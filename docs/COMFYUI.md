# Multi-engine production — Local ComfyUI / Wan 2.2

This optional engine is not a replacement for Phosphene. The Studio still uses Phosphene for character references, storyboard images, dialogue, H3 native audio and Add Sound, and licensed music. Ollama is used for sampled quality judgments. Wan 2.2 TI2V-5B is a local **picture-only** alternate for compatible shots. No partner nodes, cloud workflow or paid API is used by the built-in graphs.

## Install once on macOS Apple Silicon

1. Install the macOS version of [ComfyUI](https://www.comfy.org/download) or follow the [official local installation guide](https://docs.comfy.org/installation). Start it; confirm `curl http://127.0.0.1:8188/system_stats` works. If your installed Desktop uses a different local port, use that actual port in `.env`.
2. Update ComfyUI to a version with the built-in `Wan22ImageToVideoLatent`, `CreateVideo`, `SaveVideo` nodes. Open the official Wan 2.2 5B template and verify one short image-to-video generation. The Studio's graph is built in TypeScript, not an arbitrary downloaded custom-node graph.
3. From [Comfy-Org/Wan_2.2_ComfyUI_Repackaged](https://huggingface.co/Comfy-Org/Wan_2.2_ComfyUI_Repackaged), download the following weights to the corresponding directories inside the model location used by your ComfyUI installation. Desktop may have a user-selected model root; inspect Settings/Model Library rather than assuming `/Applications` is the weight directory.

| File | Relative model directory | ENV |
|---|---|---|
| `wan2.2_ti2v_5B_fp16.safetensors` | `models/diffusion_models/` | `COMFYUI_WAN_UNET` |
| `umt5_xxl_fp8_e4m3fn_scaled.safetensors` | `models/text_encoders/` | `COMFYUI_WAN_CLIP` |
| `wan2.2_vae.safetensors` | `models/vae/` | `COMFYUI_WAN_VAE` |
| Optional `RealESRGAN_x2plus.pth` (or matching local compatible image upscaler) | `models/upscale_models/` | `COMFYUI_UPSCALE_MODEL` |

The text encoder filename follows the official template. Some Apple Silicon / PyTorch MPS combinations may not support FP8 operators. If the official workflow fails, use a supported equivalent compatible text encoder and set its exact filename; do not rename unrelated model weights. 5B is the initial baseline, not a guarantee of speed, memory fit or quality. 14B I2V requires distinct high/low noise weights and a different graph; do not substitute it in the 5B loader. Animate/S2V/14B/GGUF workflows remain outside this release's adapter.

4. Set `.env`:

```dotenv
STUDIO_PROVIDER=hybrid
STUDIO_ENABLE_COMFYUI=1
COMFYUI_URL=http://127.0.0.1:8188
STUDIO_COMFYUI_APP=ComfyUI
COMFYUI_WAN_UNET=wan2.2_ti2v_5B_fp16.safetensors
COMFYUI_WAN_CLIP=umt5_xxl_fp8_e4m3fn_scaled.safetensors
COMFYUI_WAN_VAE=wan2.2_vae.safetensors
COMFYUI_UPSCALE_MODEL=RealESRGAN_x2plus.pth
STUDIO_AUTO_AI_UPSCALE=0
```

If Desktop is installed under a custom name or path, set `STUDIO_COMFYUI_APP=/Applications/ComfyUI.app` or the real path. `pnpm start` will attempt to open the installed app on macOS when enabled; for manual Python installs, start the local ComfyUI process yourself first. The Studio never silently downloads or accepts licenses. Use trusted local core nodes only, do not expose the APIs to the network.

## Routing in Film Brief

- Auto (default): with ComfyUI disabled, uses Phosphene only. When enabled, takes 2, 4... of eligible wide/establishing/tracking/landscape shots use Wan. The available attempt count is normally at most 3. Model preflight blocks if a selected applicable route is missing a required node/model. Disable the optional service or choose Phosphene only if unavailable.
- Phosphene only: no Wan generation. An explicit AI super-resolution selection is independent and may still need ComfyUI.
- Wan priority: eligible shots use Wan; other shots use their original H3/LTX engine. This is not a standalone Wan studio.
- Multi-engine: eligible odd takes use Phosphene, even takes Wan. High + Vision compares accepted takes; if attempt budget/QA allows only one take, comparison is not guaranteed.

Eligibility: no dialogue, no explicit end keyframe, no trained single-character LTX take, and `soundMode` must be `regenerate` or `silent`. For `regenerate`, H3 Add Sound receives a native trimmed picture, preserving the chosen shot picture independently. Native sound stays with Phosphene. No automatic fallback after ambiguous submission or a failed ComfyUI job; reconcile `/queue` and `/history`, then recover the step only after confirming it is not running. This avoids duplicate renders.

## Super resolution and quality

Auto uses Lanczos by default; opt into AI for Auto via `STUDIO_AUTO_AI_UPSCALE=1`. Explicit AI uses `UpscaleModelLoader` and `ImageUpscaleWithModel` in ComfyUI, one frame at a time with per-frame checkpoints and decode validation. This is a slow experimental image-based SR path, **not** native 2K/4K or a temporally trained video SR model. It can alter features/flicker. Try a short shot first, review the output, and switch back to Lanczos if artifacts occur. Intermediate frame images consume substantial disk space; no claim of guaranteed quality. Audio stays on the original timeline. Quality gates inspect normalized video after upscale; temporal QA samples frames and cannot certify every frame. No forced face-restoration or global color grading that might alter identity or art direction.

Preflight checks `/object_info` for supported core nodes and model filename options, `/queue` for active work; uses `/upload/image`, `/prompt`, `/history/{id}`, `/view`, `/free`. `COMFYUI_POLL_MS` and `COMFYUI_TIMEOUT_MS` control polling and timeout. The 4-hour default timeout is a bound per prompt, not a render estimate. Workflows are sequential in Studio; do not run heavy jobs manually in Phosphene/Ollama/ComfyUI at the same time. Phosphene idle is not proof all its GPU buffers are freed. Watch Memory Pressure and use Phosphene only if MPS/MLX contend for memory.

## Sources

- https://docs.comfy.org/tutorials/video/wan/wan2_2
- https://github.com/comfyanonymous/ComfyUI_examples/blob/master/wan22/image_to_video_wan22_5B.json
- https://docs.comfy.org/development/comfyui-server/comms_routes
- https://docs.comfy.org/built-in-nodes/SaveVideo
- https://docs.comfy.org/built-in-nodes/CreateVideo

The code was tested using a local test HTTP service with fixture responses. This is not a successful Wan GPU render. Run the official template and a short Studio render on the M1 Max before any long production.
