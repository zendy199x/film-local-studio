# v3.5.6 — Scoped loading overlay, render gating and branding

## Highlights
- Added a scoped loading overlay only inside the **Generate Cinematic Video** panel.
- Added extra spacing between the status hint and action buttons in the model check area.
- Updated readiness logic so **Model download** does **not** block rendering when the required packs are already ready.
- Applied the provided **Firm Local Studio** logo to the sidebar brand, favicon, and thumbnail assets.

## Files changed
- `src/dashboard.html`
- `src/preflight.ts`
- `src/server.ts`
- `package.json`
- `public/logo.png`
- `public/thumbnail.png`
- `public/favicon.png`

## Notes
- Local draft persistence from v3.5.5 remains unchanged.
- The panel overlay is shown for **Check model** and **Generate** flows only.
