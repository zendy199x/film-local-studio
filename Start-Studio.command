#!/bin/bash
set -eo pipefail
cd "$(dirname "$0")"
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
if [ -s "$NVM_DIR/nvm.sh" ]; then
  . "$NVM_DIR/nvm.sh"
elif command -v brew >/dev/null 2>&1 && [ -s "$(brew --prefix nvm 2>/dev/null)/nvm.sh" ]; then
  . "$(brew --prefix nvm)/nvm.sh"
fi
if command -v nvm >/dev/null 2>&1; then
  nvm use || { echo 'Run nvm install (reads .nvmrc), then reopen Studio.'; exit 1; }
fi
for cmd in node pnpm ffmpeg ffprobe; do
  command -v "$cmd" >/dev/null || { echo "Missing $cmd. See README-VI.md (NVM Node 24.16.0, pnpm, FFmpeg)."; exit 1; }
done
[ "$(node -v)" = "v$(cat .nvmrc)" ] || { echo 'Wrong Node version. Run nvm install 24.16.0 && nvm use 24.16.0'; exit 1; }
[ -f .env ] || cp .env.example .env
printf '\nOpen http://127.0.0.1:4177 (or STUDIO_PORT in .env).\nKeep this Terminal open for production; Studio launches installed apps.\n'
exec pnpm start
