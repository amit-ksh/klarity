// frames/ + narration + music -> out/klarity-launch.mp4, captions and a poster.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const dir = import.meta.dirname, out = path.join(dir, "out"), audio = path.join(dir, "audio");
const scenes = JSON.parse(fs.readFileSync(path.join(dir, "scenes.json"), "utf8"));
const durations = JSON.parse(fs.readFileSync(path.join(dir, "durations.json"), "utf8"));
// Same scene starts as film.html; the voice comes in just after each cut.
const STARTS = [0, 4.2, 9, 16.8, 22.2, 27, 37.2, 42, 46.8], END = 54;
const at = STARTS.map((s, i) => s + (i ? 0.35 : 0.3));
fs.mkdirSync(out, { recursive: true });

const inputs = ["-framerate", "30", "-i", path.join(dir, "frames", "%05d.jpg"), "-i", path.join(audio, "music.wav"), "-i", path.join(audio, "effects.wav")];
scenes.forEach((s) => inputs.push("-i", path.join(audio, `${s.id}.mp3`)));
const filter = [
  ...scenes.map((_, i) => `[${i + 3}:a]aresample=48000,adelay=${Math.round(at[i] * 1000)}:all=1[v${i}]`),
  `${scenes.map((_, i) => `[v${i}]`).join("")}amix=inputs=${scenes.length}:normalize=0,highpass=f=80,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=140:makeup=2,apad,atrim=0:${END},aformat=channel_layouts=stereo,asplit=2[voice][key]`,
  // The music steps back while someone speaks.
  `[1:a]volume=0.7[m];[m][key]sidechaincompress=threshold=0.03:ratio=5:attack=25:release=380[duck]`,
  `[2:a]volume=0.42[e]`,
  `[voice][duck][e]amix=inputs=3:normalize=0,alimiter=limit=0.95,loudnorm=I=-14:TP=-1.2:LRA=9,afade=t=out:st=${END - 0.9}:d=0.9,aresample=48000[a]`,
].join(";");
const mp4 = path.join(out, "klarity-launch.mp4");
execFileSync("ffmpeg", ["-y", "-v", "error", ...inputs, "-filter_complex", filter, "-map", "0:v", "-map", "[a]", "-t", String(END), "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", mp4], { stdio: "inherit" });
execFileSync("ffmpeg", ["-y", "-v", "error", "-ss", "51.4", "-i", mp4, "-frames:v", "1", "-q:v", "3", path.join(out, "klarity-launch-poster.jpg")]);

const stamp = (s) => new Date(s * 1000).toISOString().slice(11, 23);
const spoken = (t) => t.replaceAll("P.D.F.s", "PDFs").replaceAll("P.D.F.", "PDF.");
fs.writeFileSync(path.join(out, "klarity-launch.vtt"), "WEBVTT\n\n" + scenes.map((s, i) => `${i + 1}\n${stamp(at[i])} --> ${stamp(at[i] + durations[s.id])}\n${spoken(s.text)}\n`).join("\n"));
console.log(`${mp4}  ${(fs.statSync(mp4).size / 1e6).toFixed(1)} MB`);
