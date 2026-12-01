# Phosphene Free model and add-on matrix

Based on the supplied v5.0.99 UI screenshots and public API docs; the exact installed capabilities must be checked by `pnpm run doctor`. Installed does not mean automatically used in this source. Keep GPU tasks sequential on M1 Max 64 GB.

| Model / add-on | Role in this version | Status |
| --- | --- | --- |
| Hailuo H3 Full | Complex motion, i2v, a2v, v2a, optional end keyframe | Direct adapter; default Best uses Turbo 1.3 only when advertised |
| LTX-2.5 | Dialogue, reaction, character-led motion | Direct adapter; High requires the installed Q8 pack |
| FLUX 3 | Default canonical reference + keyframe | Direct adapter (`flux3`), live untested |
| MiniMax-H3-Image | Optional alternative | Direct adapter (`h3image`), live untested |
| Qwen3-TTS | Fixed preset English voices | Direct adapter |
| YuE2 | Instrumental score | Default best-score lane when the user enables the soundtrack toggle; usage metadata does not downgrade it |
| H3 Flex, Tri-step, Turbo, Turbo 1.3 | Optional native app accelerators | Flex/Tri-step/Turbo selected by shot or ENV; 1.3 not independently pinned, runner-managed |
| H3 Restyle | Picture restyling | Manual optional |
| LTX Ingredients | Multi-reference video | Manual optional; source instead uses reference-conditioned stills |
| LTX Control | Motion reference video | Manual optional |
| Character training | Custom LoRA | Opt-in automatic LTX character training, identity verdict + dataset QA; live untested |
| Native One Shot / multi-shot | 3/5/10s LTX groups and 30–120s chained One Shot | Capability checked; combined output is split and re-gated per shot |
| Motion/depth/pose control | Local control reference | Trusted `STUDIO_CONTROL_ADAPTER` contract; Phosphene manual Control remains unsupported through the documented queue form |
| Upscale & Face Fix | Pixel Spatial x2 finishing | Auto-selected only when Phosphene advertises the 0.3 GB adapter; otherwise fit-1080p/Lanczos |
| Live preview | Inspect progress in Phosphene | Optional UI, not automated in Studio |
| Prompt helper | Phosphene internal planner | Not required; source uses ChatGPT/Ollama |
| Colorize, Ming-Image, P-H3-Image | Specialized tools | Not required for cinematic pipeline |
| H3 References, H3 Flex Turbo Pro | Paid capabilities | Not used |

## Commercial M1 Max default

The installed H3 Full bf16, LTX-2.5 Q8, FLUX 3 Q8 and Qwen3-TTS are the primary
production set. The model status shown by the live Phosphene API is authoritative.
Studio does not collect region or revenue declarations in its runtime preflight.
Phosphene model terms still apply and remain an operator responsibility; that
legal review is separate from whether installed weights and runtimes are ready.
Model files that are installed but not exposed through a verified adapter remain
manual tools; Studio does not invent queue fields for H3 Restyle, Colorize,
Ingredients, H3 References Pro or H3 Flex Turbo Pro.

No entitlement bypass, no forced license acceptance. Avoid switching on expensive high-resolution packs until the 15s smoke test succeeds. Add-on availability and model sizes change; read installed UI rather than hard-coding file sizes.
