#!/usr/bin/env bash
# Final demo: ElevenLabs voiceover -> record to its timing -> assemble -> copy into the app.
# Needs: app on :4317 (INNGEST_DEV=1 KLARITY_RUNTIME=inngest KLARITY_FIXTURES=1 KLARITY_AUTH_DISABLED=1 KLARITY_BILLING_TEST=1) + Inngest Dev Server on :8288
set -euo pipefail
cd "$(dirname "$0")"
node tts.mjs
node record.mjs
node assemble.mjs out
cp out/klarity-demo.mp4 out/klarity-demo.vtt out/klarity-demo-poster.jpg ../../public/demo/
echo "done -> public/demo"
