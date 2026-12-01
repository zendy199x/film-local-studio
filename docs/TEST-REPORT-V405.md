# v4.0.5 — Model readiness correction

- Removed redundant unknown H3 BF16 requirement; live H3 availability remains required.
- High / Best configuration unchanged. Active precision is not independently verified; choose Full BF16 in Phosphene.
- FLUX exact preset verification and genuine missing-pack/runtime checks unchanged.
- Existing production fingerprints unchanged for checkpoint compatibility.
- 136/136 Node tests passed on Linux Node 22.16.0 with experimental type stripping. TypeScript strict check and dashboard JS syntax check passed.
- No live inference or Mac browser test performed. Screenshot is evidence of installed files, not proof of runtime readiness or complete LTX Q8 weights.
