// The soundtrack, made from scratch: music.wav (100 bpm) and effects.wav, both timed to film.html.
import fs from "node:fs";
import path from "node:path";

const SR = 48000, LEN = 54, N = SR * LEN, TAU = Math.PI * 2, BEAT = 0.6;
const S = { meet: 4.2, read: 9, connect: 16.8, cite: 22.2, write: 27, team: 37.2, dash: 42, end: 46.8 };
const track = () => [new Float32Array(N), new Float32Array(N)];
const music = track(), fx = track();
let seed = 7;
const noise = () => ((seed = (seed * 16807) % 2147483647) / 1073741823.5) - 1;
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

/** Add a sound: fn(time since start, sample index) for `d` seconds from `at`. */
function add(bus, at, d, gain, fn, pan = 0) {
  const i0 = Math.round(at * SR), n = Math.min(Math.round(d * SR), N - i0);
  const l = gain * Math.cos(((pan + 1) * Math.PI) / 4), r = gain * Math.sin(((pan + 1) * Math.PI) / 4);
  for (let i = 0; i < n; i++) { const v = fn(i / SR, i); bus[0][i0 + i] += v * l; bus[1][i0 + i] += v * r; }
}
const env = (t, d, a = 0.01, r = 0.1) => Math.min(1, t / a) * Math.min(1, Math.max(0, (d - t) / r));

const kick = (at, g = 0.62) => add(music, at, 0.3, g, (t) => Math.sin(TAU * (46 * t + 4.2 * (1 - Math.exp(-t * 34)))) * Math.exp(-t * 13));
const hat = (at, g = 0.055, d = 0.05) => { let p = 0; add(music, at, d, g, (t) => { const n = noise(), v = n - p; p = n; return v * Math.exp(-t * 75); }, 0.25); };
const clap = (at, g = 0.17) => { let lp = 0, hp = 0; add(music, at, 0.2, g, (t) => { const n = noise(); lp += 0.45 * (n - lp); hp += 0.08 * (lp - hp); const e = t < 0.024 ? 1 - ((t * 125) % 1) * 0.7 : Math.exp(-(t - 0.024) * 24); return (lp - hp) * e * 1.6; }, -0.1); };
const bass = (at, m, d, g = 0.25) => add(music, at, d, g, (t) => { const f = hz(m); return Math.tanh(1.5 * (Math.sin(TAU * f * t) + 0.32 * Math.sin(TAU * 2 * f * t))) * env(t, d, 0.008, 0.06); });
const pluck = (at, m, g = 0.085, pan = 0) => { for (const [dt, k] of [[0, 1], [0.45, 0.34], [0.9, 0.13]]) add(music, at + dt, 0.42, g * k, (t) => { const f = hz(m); return (Math.sin(TAU * f * t + 1.6 * Math.exp(-t * 16) * Math.sin(TAU * f * 2 * t))) * Math.exp(-t * 9) * Math.min(1, t * 300); }, pan * (dt ? -1 : 1)); };
const pad = (at, notes, d, g = 0.035) => notes.forEach((m, i) => { for (const det of [-0.07, 0.07]) add(music, at, d, g, (t) => { const f = hz(m + det); let v = 0; for (let h = 1; h < 6; h++) v += Math.sin(TAU * f * h * t + i + det * 9) / h ** 1.9; return v * env(t, d, 0.35, 0.5); }, det * 9); });

/* chords, one bar (2.4 s) each */
const CH = [
  { pad: [57, 60, 64, 67], b: 33, arp: [69, 72, 76, 79] },
  { pad: [53, 57, 60, 64], b: 29, arp: [69, 72, 77, 76] },
  { pad: [55, 60, 64, 67], b: 36, arp: [67, 72, 76, 79] },
  { pad: [55, 59, 62, 69], b: 31, arp: [67, 71, 74, 81] },
];

/* intro: a low drone, and a tick that speeds up as the PDFs pile up */
add(music, 0, S.meet, 0.2, (t) => (Math.sin(TAU * 55 * t) + 0.5 * Math.sin(TAU * 55.4 * t) + 0.3 * Math.sin(TAU * 82.4 * t)) * Math.min(1, t / 0.8) * (0.55 + 0.45 * (t / S.meet)));
let rise = 0;
add(music, 2.4, S.meet - 2.4, 0.2, (t) => { const k = t / (S.meet - 2.4); rise += (0.02 + 0.3 * k * k) * (noise() - rise); return rise * k * k * 1.5 + Math.sin(TAU * (180 * t + 190 * t * t * k)) * 0.16 * k * k; });

/* body */
const END = 51.6;
for (let bar = 0; ; bar++) {
  const at = S.meet + bar * 4 * BEAT;
  if (at >= END - 0.01) break;
  const c = CH[bar % 4], calm = at + 1 > S.cite && at < S.write - 1.3, last = at >= S.end + 1.3;
  pad(at, c.pad, 4 * BEAT + 0.4, calm ? 0.045 : 0.032);
  for (let b = 0; b < 4; b++) {
    const t = at + b * BEAT, quiet = t >= S.cite - 0.05 && t < S.write - 0.05;
    if (t < S.meet) continue;
    if (!quiet && !last) {
      kick(t);
      hat(t + BEAT / 2, 0.085, 0.07);
      if (t >= S.read) { hat(t + BEAT / 4); hat(t + (BEAT * 3) / 4); if (b % 2) clap(t); }
      bass(t, c.b + 12, BEAT * 0.42); bass(t + BEAT / 2, c.b + (b === 3 ? 19 : 24), BEAT * 0.36, 0.17);
    } else if (quiet && b === 0) bass(t, c.b + 12, BEAT * 3.6, 0.17);
    for (let s = 0; s < 4; s++) { const i = (b * 4 + s) % 8; if (quiet && s % 2) continue; pluck(t + (s * BEAT) / 4, c.arp[[0, 2, 1, 3, 2, 0, 3, 1][i]] + (bar % 8 > 5 ? 12 : 0), t < S.read ? 0.05 : 0.075, s % 2 ? 0.55 : -0.55); }
  }
}
/* last chord rings out */
pad(END, [48, 55, 60, 64, 67, 74], 2.4, 0.05); bass(END, 36, 2.2, 0.28); kick(END, 0.7);
[72, 76, 79, 84].forEach((m, i) => pluck(END + i * 0.09, m, 0.12, i % 2 ? 0.5 : -0.5));

/* effects */
const whoosh = (at, g = 0.28, d = 0.75) => { let a = 0, b = 0; add(fx, at, d, g, (t) => { const k = Math.sin((t / d) * Math.PI), f = 0.03 + 0.3 * k * k; a += f * (noise() - a); b += f * 0.3 * (a - b); return (a - b) * k * k * 3; }); };
const pop = (at, m = 76, g = 0.13) => add(fx, at, 0.14, g, (t) => Math.sin(TAU * (hz(m) * t - 260 * t * t)) * Math.exp(-t * 30));
const tick = (at, g = 0.035) => { let p = 0; add(fx, at, 0.018, g, (t) => { const n = noise(), v = n - p * 0.6; p = n; return v * Math.exp(-t * 260); }); };
const thud = (at, g) => { let a = 0; add(fx, at, 0.12, g, (t) => { a += 0.13 * (noise() - a); return (a * 2 + Math.sin(TAU * 88 * t) * 0.5) * Math.exp(-t * 34); }, noise() * 0.7); };
for (let i = 0; i < 46; i++) thud(1.9 + i * 0.042, 0.13);
add(fx, S.meet, 1.6, 0.6, (t) => Math.sin(TAU * (38 * t + 5 * (1 - Math.exp(-t * 18)))) * Math.exp(-t * 3.4));
whoosh(S.meet - 0.45, 0.4, 0.7);
for (const at of [S.read, S.connect, S.cite, S.write, S.team, S.dash, S.end]) whoosh(at - 0.42);
for (let i = 0; i < 50; i += 2) tick(S.read + 0.35 + i / 46);
for (const [i, d] of [1.55, 1.72, 1.89].entries()) pop(S.read + d + 0.15, 72 + i * 2, 0.09);
for (const [i, d] of [3.6, 4.5, 5.4].entries()) pop(S.read + d, 79 + i * 2, 0.08);
for (const [i, d] of [0.95, 1.15, 1.95, 2.8].entries()) pop(S.connect + d, [76, 79, 70, 84][i], 0.1);
add(fx, S.cite + 1.64, 0.05, 0.34, (t) => (noise() * 0.5 + Math.sin(TAU * 1900 * t)) * Math.exp(-t * 170)); // the click
whoosh(S.cite + 1.75, 0.2, 0.5);
for (const d of [4.15, 4.75, 5.25]) pop(S.write + 0.35 + d, 81, 0.08);
for (const [i, d] of [6.2, 7, 7.9].entries()) pop(S.write + 0.35 + d, 74 + i * 3, 0.13);
for (let i = 0; i < 56; i++) tick(S.team + 0.75 + i / 17 + noise() * 0.012, 0.03);
for (const [at, m] of [[S.dash + 0.62, 67], [S.dash + 0.95, 76], [S.dash + 1.85, 79], [S.end + 2.95, 67]]) pop(at, m, 0.13);

function wav(file, [l, r]) {
  let peak = 0;
  for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
  const k = 0.89 / Math.max(peak, 1e-6), b = Buffer.alloc(44 + N * 4);
  b.write("RIFF", 0); b.writeUInt32LE(36 + N * 4, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(N * 4, 40);
  for (let i = 0; i < N; i++) { b.writeInt16LE(Math.round(l[i] * k * 32767), 44 + i * 4); b.writeInt16LE(Math.round(r[i] * k * 32767), 46 + i * 4); }
  fs.writeFileSync(path.join(import.meta.dirname, "audio", file), b);
}
wav("music.wav", music);
wav("effects.wav", fx);
console.log("music.wav, effects.wav");
