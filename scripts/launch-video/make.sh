#!/usr/bin/env bash
# The launch film: narration, soundtrack, frames, then one file. About three minutes.
# Preview in a browser with film.html#play. Needs a running app for Dash (see capture-dash.mjs) and ELEVENLABS_KEYS_FILE or ELEVENLABS_API_KEY for new narration.
set -euo pipefail
cd "$(dirname "$0")"
node tts.mjs
node music.mjs
node capture-dash.mjs
node render.mjs
node assemble.mjs
# a lighter copy for the web; out/ keeps the full quality one
ffmpeg -y -v error -i out/klarity-launch.mp4 -c:v libx264 -preset slow -crf 25 -pix_fmt yuv420p -c:a aac -b:a 128k -movflags +faststart ../../public/demo/klarity-launch.mp4
cp out/klarity-launch.vtt out/klarity-launch-poster.jpg ../../public/demo/
