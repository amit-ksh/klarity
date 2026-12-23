// Cut the raw recording to the narration: sped-up segments are squeezed to their target length,
// each clip is laid at its scene's start, and captions (VTT) + a poster are written.
// Usage: node assemble.mjs <outDir>   (silent preview if audio/ is missing)
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const dir = path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, "$1");
const outDir = process.argv[2] ?? path.join(dir, "out");
fs.mkdirSync(outDir, { recursive: true });
const { video, marks, target } = JSON.parse(fs.readFileSync(path.join(dir, "marks.json"), "utf8"));
const scenes = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(dir, "scenes.json"), "utf8")).map((s) => [s.id, s.text]));
const audioOf = (id) => path.join(dir, "audio", `${id}.mp3`);
const hasAudio = marks.every((m) => fs.existsSync(audioOf(m.id)));
const LEAD = 0.25;

let t = 0;
const parts = [], cues = [];
marks.forEach((m, i) => {
  // Leave out page loads, both between scenes and inside them.
  const clips = [];
  let from = m.start;
  for (const [a, b] of m.cuts ?? []) { clips.push([from, a]); from = b; }
  clips.push([from, m.end]);
  const kept = clips.filter(([a, b]) => b - a > 0.05);
  const real = kept.reduce((sum, [a, b]) => sum + b - a, 0);
  // sped segments squeeze to the narration; others may speed up to 1.7x rather than leave dead air
  const outLen = m.speedup ? target[m.id] : Math.max(target[m.id], real / 1.7);
  const speed = real / outLen;
  for (const [a, b] of kept) {
    parts.push(`[0:v]trim=start=${a.toFixed(3)}:end=${b.toFixed(3)},setpts=(PTS-STARTPTS)/${speed.toFixed(5)}[v${parts.length}]`);
  }
  cues.push({ id: m.id, at: t + LEAD, len: target[m.id] - 0.7 });
  t += outLen;
});
const total = t;
const fc = [
  ...parts,
  `${parts.map((_, i) => `[v${i}]`).join("")}concat=n=${parts.length}:v=1:a=0,fps=30,scale=1280:800:flags=lanczos,fade=t=in:st=0:d=0.6,fade=t=out:st=${(total - 0.8).toFixed(2)}:d=0.8[vout]`,
];
const args = ["-y", "-v", "error", "-i", video];
if (hasAudio) {
  marks.forEach((m) => args.push("-i", audioOf(m.id)));
  marks.forEach((m, i) => fc.push(`[${i + 1}:a]adelay=${Math.round(cues[i].at * 1000)}:all=1[a${i}]`));
  fc.push(`${marks.map((_, i) => `[a${i}]`).join("")}amix=inputs=${marks.length}:normalize=0,apad,atrim=0:${total.toFixed(3)},loudnorm=I=-16:TP=-1.5[aout]`);
}
const mp4 = path.join(outDir, "klarity-demo.mp4");
args.push("-filter_complex", fc.join(";"), "-map", "[vout]");
if (hasAudio) args.push("-map", "[aout]", "-c:a", "aac", "-b:a", "128k");
args.push("-c:v", "libx264", "-preset", "slow", "-crf", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4);
execFileSync("ffmpeg", args, { stdio: ["ignore", "ignore", "inherit"] });
const posterAt = (cues.find((c) => c.id === "s06-evidence")?.at ?? 1) + 1.8;
execFileSync("ffmpeg", ["-y", "-ss", posterAt.toFixed(2), "-i", mp4, "-frames:v", "1", "-q:v", "3", path.join(outDir, "klarity-demo-poster.jpg")], { stdio: "ignore" });

const ts = (s) => new Date(s * 1000).toISOString().slice(11, 23);
fs.writeFileSync(path.join(outDir, "klarity-demo.vtt"),
  "WEBVTT\n\n" + cues.map((c, i) => `${i + 1}\n${ts(c.at)} --> ${ts(c.at + c.len)}\n${scenes[c.id]}\n`).join("\n"));
console.log(`${mp4}  ${total.toFixed(1)}s  ${(fs.statSync(mp4).size / 1e6).toFixed(1)} MB  audio:${hasAudio}`);
