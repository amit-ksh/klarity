#!/usr/bin/env bash
# Final demo: ElevenLabs voiceover -> record to its timing -> assemble -> copy into the app.
# Needs: app on :4317 (KLARITY_RUNTIME=inline KLARITY_FIXTURES=1 KLARITY_AUTH_DISABLED=1 LLM_API_KEY=),
# a second one on :4318 with another KLARITY_DEMO_USER_ID (the co-author), and ELEVENLABS_KEYS_FILE or ELEVENLABS_API_KEY
set -euo pipefail
cd "$(dirname "$0")"
node tts.mjs
node record.mjs
node assemble.mjs out
cp out/klarity-demo.mp4 out/klarity-demo.vtt out/klarity-demo-poster.jpg ../../public/demo/
echo "done -> public/demo"
