// Generate one ElevenLabs clip per scene. Keys: ELEVENLABS_API_KEY, plus ELEVENLABS_* lines in $ELEVENLABS_KEYS_FILE,
// Keys are tried in order until one has quota. Usage: ELEVENLABS_KEYS_FILE=path node tts.mjs
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const dir = path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, "$1");
const scenes = JSON.parse(fs.readFileSync(path.join(dir, "scenes.json"), "utf8"));
const VOICE = process.env.VOICE_ID ?? "EXAVITQu4vr4xnSDxMaL"; // Sarah — warm female narrator
const keys = [
  process.env.ELEVENLABS_API_KEY,
  ...(process.env.ELEVENLABS_KEYS_FILE ? fs.readFileSync(process.env.ELEVENLABS_KEYS_FILE, "utf8") : "").split(/\r?\n/)
    .filter((l) => /^ELEVEN/i.test(l)).map((l) => l.split("=").slice(1).join("=").replace(/["\s]/g, "")),
].filter(Boolean);

fs.mkdirSync(path.join(dir, "audio"), { recursive: true });
let key = 0;
const durations = {};
for (const [i, s] of scenes.entries()) {
  const out = path.join(dir, "audio", `${s.id}.mp3`);
  if (!fs.existsSync(out)) {
    for (;;) {
      if (key >= keys.length) throw new Error("No ElevenLabs key with remaining quota");
      const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE}?output_format=mp3_44100_128`, {
        method: "POST",
        headers: { "xi-api-key": keys[key], "content-type": "application/json" },
        body: JSON.stringify({
          text: s.text,
          model_id: "eleven_multilingual_v2",
          previous_text: scenes[i - 1]?.text,
          next_text: scenes[i + 1]?.text,
          voice_settings: { stability: 0.5, similarity_boost: 0.75, style: 0.15, use_speaker_boost: true },
        }),
      });
      if (res.ok) { fs.writeFileSync(out, Buffer.from(await res.arrayBuffer())); break; }
      const err = await res.text();
      console.error(`key #${key + 1} failed (${res.status}): ${err.slice(0, 160)}`);
      key++;
    }
  }
  durations[s.id] = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out]).toString().trim());
  console.log(s.id, durations[s.id].toFixed(2) + "s");
}
fs.writeFileSync(path.join(dir, "durations.json"), JSON.stringify(durations, null, 1));
