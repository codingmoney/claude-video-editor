// Finds the quiet moments in a recording, so cuts land in silence and not inside a word.
// Transcript times are only approximate; the sound itself decides.
import fs from "node:fs";
import { die, round, run } from "./lib.mjs";

const RATE = 8000;
const FRAME = 0.01; // seconds per measurement

export function loadAudio(file) {
  const r = run("ffmpeg", ["-v", "error", "-i", file, "-map", "0:a:0", "-ac", "1", "-ar", String(RATE), "-f", "s16le", "-"], {
    stdio: ["ignore", "pipe", "pipe"],
    encoding: "buffer",
    maxBuffer: 2 ** 30,
    allowFail: true,
  });
  if (r.status !== 0 || !r.stdout?.length) die(`Could not read the audio of ${file}`);
  const size = RATE * FRAME;
  const n = Math.floor(r.stdout.length / 2 / size);
  const db = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = 0; k < size; k++) {
      const s = r.stdout.readInt16LE((i * size + k) * 2) / 32768;
      sum += s * s;
    }
    db[i] = 10 * Math.log10(sum / size + 1e-9);
  }
  // "Quiet" is relative to this recording: a bit above the room noise, well below the voice.
  const sorted = Float32Array.from(db).sort();
  const at = (p) => sorted[Math.floor((n - 1) * p)] ?? -90;
  const voice = at(0.9);
  const quiet = Math.min(voice - 14, Math.max(at(0.05) + 8, voice - 30));
  const idx = (t) => Math.max(0, Math.min(n - 1, Math.round(t / FRAME)));

  return {
    quiet,
    length: n * FRAME,
    isQuiet: (t) => db[idx(t)] <= quiet,
    // longest silent stretch between two times, or null if there is none of at least `min` seconds
    silence(from, to, min = 0.05) {
      let best = null;
      let start = -1;
      const b = idx(to);
      for (let i = idx(from); i <= b + 1; i++) {
        const q = i <= b && db[i] <= quiet;
        if (q && start < 0) start = i;
        if (!q && start >= 0) {
          if (!best || i - start > best.n) best = { n: i - start, start: start * FRAME, end: i * FRAME };
          start = -1;
        }
      }
      return best && best.n * FRAME >= min - 1e-9 ? { start: best.start, end: best.end } : null;
    },
    // every silent stretch of at least `min` seconds
    silences(min) {
      const out = [];
      let start = -1;
      for (let i = 0; i <= n; i++) {
        const q = i < n && db[i] <= quiet;
        if (q && start < 0) start = i;
        if (!q && start >= 0) {
          if ((i - start) * FRAME >= min) out.push({ start: start * FRAME, end: i * FRAME });
          start = -1;
        }
      }
      return out;
    },
    // seconds of sound (not silence) between two times
    sound(from, to) {
      let k = 0;
      for (let i = idx(from); i < idx(to); i++) if (db[i] > quiet) k++;
      return k * FRAME;
    },
    // the quietest instant between two times (averaged over 30 ms)
    quietest(from, to) {
      let best = idx((from + to) / 2);
      let low = Infinity;
      for (let i = idx(from); i <= idx(to); i++) {
        const v = (db[Math.max(0, i - 1)] + db[i] + db[Math.min(n - 1, i + 1)]) / 3;
        if (v < low) (low = v), (best = i);
      }
      return best * FRAME;
    },
  };
}

// The speech model loses track of time across long pauses: it stretches words over them, which
// hides the pause and puts captions in the wrong place. So it listens to a copy with the long
// pauses shortened, and the word times are converted back afterwards.
const KEEP = 0.4; // seconds of each long pause left on either side (less than this and it drops punctuation)

export function writeCompactAudio(source, wav) {
  const pauses = loadAudio(source).silences(0.45);
  const long = pauses.filter((s) => s.end - s.start > 2 * KEEP + 0.05);
  const rate = 16000;
  const r = run("ffmpeg", ["-v", "error", "-i", source, "-map", "0:a:0", "-ac", "1", "-ar", String(rate), "-f", "s16le", "-"], {
    stdio: ["ignore", "pipe", "pipe"],
    encoding: "buffer",
    maxBuffer: 2 ** 31 - 1,
  });
  const pcm = r.stdout;
  const pieces = []; // { from, to } in source seconds, at = position in the short copy
  let pos = 0;
  let at = 0;
  const add = (to) => {
    if (to > pos) pieces.push({ from: pos, to, at }), (at += to - pos);
  };
  for (const s of long) add(s.start + KEEP), (pos = s.end - KEEP);
  add(pcm.length / 2 / rate);
  const data = Buffer.concat(pieces.map((p) => pcm.subarray(Math.round(p.from * rate) * 2, Math.round(p.to * rate) * 2)));
  const h = Buffer.alloc(44);
  h.write("RIFF", 0), h.writeUInt32LE(36 + data.length, 4), h.write("WAVEfmt ", 8), h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20), h.writeUInt16LE(1, 22), h.writeUInt32LE(rate, 24), h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32), h.writeUInt16LE(16, 34), h.write("data", 36), h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(wav, Buffer.concat([h, data]));
  return { pieces, pauses };
}

export function restoreTimes(words, { pieces, pauses }) {
  const back = (t) => {
    const p = pieces.findLast((x) => t >= x.at) ?? pieces[0];
    return Math.min(p.to, p.from + (t - p.at));
  };
  const out = words.map((w) => {
    if (typeof w.start !== "number") return w;
    let start = back(w.start);
    let end = back(w.end);
    // A word can't span a pause: keep it on the side where most of it is.
    for (const s of pauses) {
      if (s.start >= end || s.end <= start) continue;
      if (s.start - start >= end - s.end) end = Math.max(s.start, start + 0.05);
      else start = Math.min(s.end, end - 0.05);
    }
    return { ...w, start: round(start), end: round(Math.max(end, start + 0.05)) };
  });  // A sentence's first word sometimes gets squeezed in just before the pause it really follows.
  // No one says a word in a tenth of a second, so move it to the other side.
  for (let i = 1; i < out.length - 1; i++) {
    const [prev, w, next] = [out[i - 1], out[i], out[i + 1]];
    if (typeof w.start !== "number" || !/[.?!,]["')\]]*$/.test(String(prev.text).trim())) continue;
    const s = pauses.find((x) => x.start >= w.start - 0.05 && x.start <= w.end + 0.15 && x.end <= next.start + 0.2);
    if (!s || s.start - prev.end > 0.12) continue;
    w.end = next.start;
    w.start = round(Math.max(s.start, next.start - 0.06));
  }
  return out;
}
