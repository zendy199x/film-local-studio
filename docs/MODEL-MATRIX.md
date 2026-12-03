# Phosphene Free model and add-on matrix

Based on the supplied v5.0.99 UI screenshots and public API docs; the exact installed capabilities must be checked by `pnpm run doctor`. Installed does not mean automatically used in this source. Keep GPU tasks sequential on M1 Max 64 GB.

| Model / add-on | Role in this version | Status |
| --- | --- | --- |
| Hailuo H3 Full | Complex motion, i2v, a2v, v2a, optional end keyframe | Direct adapter; default Best uses Turbo 1.3 only when advertised |
| LTX-2.5 | Dialogue, reaction, character-led motion | Direct adapter; High requires the installed Q8 pack |
| FLUX 3 | Canonical character/profile/wardrobe base | Direct adapter (`flux3`) with one style-only reference; clean Noah 9:16 benchmark ~140s, 12 GB peak |
| MiniMax-H3-Image | Canonical location/prop/shot-anchor base | Local 1 MP streamed adapter (`h3image`); ~221s portrait/location, ~265s prop, 4.8–5.1 GB peak |
| H3 Restyle | Opt-in experiment only | Not default; 215–225s, ~42 GB peak; no reliable quality gain at 0.85–1.0 and toy drift at 1.3 |
| Qwen3-VL 4B Instruct | Fast content/style risk QA | `qwen3-vl:4b-instruct`; local structured JSON |
| Qwen3-VL 4B Instruct tie-break | Ambiguous style tie-break | Same local Instruct model; bounded 128-token one-field medium score to avoid thinking truncation |
| Qwen3-TTS | Fixed preset English voices | Direct adapter |
| YuE2 | Instrumental score | Default best-score lane when the user enables the soundtrack toggle; usage metadata does not downgrade it |
| H3 Flex, Tri-step, Turbo, Turbo 1.3 | Optional native app accelerators | Flex/Tri-step/Turbo selected by shot or ENV; 1.3 not independently pinned, runner-managed |
| LTX Ingredients | Multi-reference video | Manual optional; source instead uses reference-conditioned stills |
| LTX Control | Motion reference video | Manual optional |
| Character training | Custom LoRA | Opt-in automatic LTX character training, identity verdict + dataset QA; live untested |
| Native One Shot / multi-shot | 3/5/10s LTX groups and 30–120s chained One Shot | Capability checked; combined output is split and re-gated per shot |
| Motion/depth/pose control | Local control reference | Trusted `STUDIO_CONTROL_ADAPTER` contract; Phosphene manual Control remains unsupported through the documented queue form |
| Upscale & Face Fix | Pixel Spatial x2 finishing | Auto-selected only when Phosphene advertises the 0.3 GB adapter; otherwise fit-1080p/Lanczos |
| Live preview | Inspect progress in Phosphene | Optional UI, not automated in Studio |
| Prompt helper | Phosphene internal planner | Not required; source uses ChatGPT/Ollama |
| Colorize, Ming-Image, P-H3-Image | Specialized tools | Benchmarked but not canonical: Ming/FLUX drifted layout or medium, P-H3 drifted toy proportions |
| H3 References, H3 Flex Turbo Pro | Paid capabilities | Not used |

## Commercial M1 Max default

The installed H3 Full bf16, MiniMax-H3-Image, FLUX 3 Q8, LTX-2.5 Q8,
Qwen3-VL and Qwen3-TTS are the primary production set. H3 Restyle remains
installed but opt-in because its measured quality gain did not justify the
extra time and 42 GB peak on validated candidates. The model status shown by
the live Phosphene API is authoritative.
Studio does not collect region or revenue declarations in its runtime preflight.
Phosphene model terms still apply and remain an operator responsibility; that
legal review is separate from whether installed weights and runtimes are ready.
Model files that are installed but not exposed through a verified adapter remain
manual tools; when explicitly enabled, Studio uses H3 Restyle only through the
installed pinned script. Studio does not invent queue fields for Colorize,
Ingredients, H3 References Pro or H3 Flex Turbo Pro.

No entitlement bypass, no forced license acceptance. Avoid switching on expensive high-resolution packs until the 15s smoke test succeeds. Add-on availability and model sizes change; read installed UI rather than hard-coding file sizes.
