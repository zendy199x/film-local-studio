# 4.0.3 — Exact FLUX 3 Standard Q8

- 133/133 tests passed under Linux Node 22.16.0 with experimental type stripping.
- TypeScript noEmit and dashboard JS syntax checked.
- Local HTTP fixture validates image-status refresh and exact Q8 readiness. Missing weights, incomplete pack, absent worker, incompatible RAM and different variants are not marked ready.
- Actual Apple Silicon inference and the user's installed Phosphene API remain unverified.
- Upstream reference: https://github.com/mrbizarro/Phosphene/blob/main/panel/routes_image.py and https://github.com/mrbizarro/Phosphene/blob/main/flux3_engine.py.
