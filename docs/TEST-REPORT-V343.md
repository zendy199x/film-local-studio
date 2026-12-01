# v3.4.3 usage validation fix

Verified on Linux / Node 22.16.0 using experimental type stripping:
- 82/82 automated tests passed (including HTTP validation, preflight and submit rejection of mismatch; explicit confirmation and successful alignment; rejection of YuE2 commercial alignment).
- TypeScript strict check passed using installed Node type definitions.
- Extracted dashboard script passed `node --check`.
- Prompt sample follows commercial Film Brief; explicit alignment preserves shots and music; unapproved YuE2 remains blocked.

Not tested in a real browser in this revision, or on macOS Node 24.16.0 / pnpm 10.26.2. No live AI inference performed. Existing integration limitations remain unchanged.
