#!/usr/bin/env node
// Check an edit before the person sees it.
//   node tools/verify.mjs <project> [--short s1] --before-render   check cuts + take frames of the built edit
//   node tools/verify.mjs <project> [--short s1]                   check the finished file in output/
//   node tools/verify.mjs <project> [--short s1] --fix-loudness    set the finished file to voice_loudness
import fs from "node:fs";
import path from "node:path";
import { ROOT, die, fmtTime, hf, probe, readJSON, readStyle, requireProject, run } from "./lib.mjs";
import { loadAudio, restoreTimes, writeCompactAudio } from "./audio.mjs";

const args = process.argv.slice(2);
const name = args[0];
const shortId = args.includes("--short") ? args[args.indexOf("--short") + 1] : null;
const before = args.includes("--before-render");
const dir = requireProject(name);
const style = readStyle(name);
const comp = shortId ? `shorts/${shortId}.html` : "index.html";
if (!fs.existsSync(path.join(dir, comp))) die(`${comp} is not built yet. Run: node tools/build.mjs ${name}${shortId ? ` --short ${shortId}` : ""}`);
const html = fs.readFileSync(path.join(dir, comp), "utf8");

// What is on the timeline, read from the built edit itself.
const num = (tag, key) => Number(tag.match(new RegExp(`${key}="([^"]*)"`))?.[1]);
const segs = [...html.matchAll(/<video id="v-([^"]+)"[^>]*>/g)].map(([tag, id]) => ({ id, at: num(tag, "data-start"), dur: num(tag, "data-duration"), from: num(tag, "data-media-start") }));
const total = num(html.match(/<div id="root"[^>]*>/)[0], "data-duration");
const norm = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
let problems = 0;
const ok = (m) => console.log(`✓ ${m}`);
const bad = (m) => (problems++, console.log(`✗ ${m}`));

// Frames worth looking at: the opening, then just after each cut (at most 20 in all).
function frameTimes() {
  const joins = segs.slice(1).map((s) => s.at + 0.2);
  const step = Math.max(1, Math.ceil(joins.length / 15));
  const list = [0.1, 0.5, 1, 1.75, 2.5, ...joins.filter((_, i) => i % step === 0)];
  return [...new Set(list.map((t) => Math.min(t, total - 0.1).toFixed(2)))].map(Number).sort((a, b) => a - b);
}

if (before) {
  // ---- cuts: does each one land in silence? -----------------------------------
  const audio = loadAudio(path.join(dir, "source.mp4"));
  const loud = (t) => !audio.silence(t - 0.04, t + 0.04, 0.02);
  const risky = [];
  segs.forEach((s, i) => {
    const prev = segs[i - 1];
    if (prev && Math.abs(prev.from + prev.dur - s.from) < 0.02) return; // plays straight on: not a cut
    if (s.from > 0.05 && loud(s.from)) risky.push(`start of ${s.id} (${fmtTime(s.at)})`);
  });
  segs.forEach((s, i) => {
    const next = segs[i + 1];
    const end = s.from + s.dur;
    if (next && Math.abs(next.from - end) < 0.02) return;
    if (end < audio.length - 0.05 && loud(end)) risky.push(`end of ${s.id} (${fmtTime(s.at + s.dur)})`);
  });
  if (risky.length) bad(`${risky.length} cut(s) land on sound and may clip a word: ${risky.join(", ")}\n    Move each edge with: node tools/clip.mjs ${name} words <id>, then trim`);
  else ok("Every cut lands in silence");

  // ---- long pauses left in the edit --------------------------------------------
  const limit = Number(style.silence_threshold) + 0.3;
  const pauses = audio.silences(limit).filter((p) => segs.some((s) => p.start >= s.from && p.end <= s.from + s.dur));
  if (pauses.length) bad(`Pauses longer than ${limit.toFixed(1)}s still inside clips, at source time ${pauses.map((p) => `${fmtTime(p.start)}-${fmtTime(p.end)}`).join(", ")}`);
  else ok("No long pauses left");

  if (!shortId) {
    const frames = path.join(dir, "check", "frames");
    const r = hf(["snapshot", "--at", frameTimes().join(","), "--no-end", "--json", "-o", frames], { cwd: dir, capture: true, allowFail: true });
    const sheets = r.status === 0 && fs.existsSync(frames) ? fs.readdirSync(frames).filter((f) => f.startsWith("contact-sheet")) : [];
    if (sheets.length) console.log(`→ Look at the frames: ${sheets.map((f) => `projects/${name}/check/frames/${f}`).join(", ")}`);
    else bad("Could not take frames of the edit (hyperframes snapshot failed)");
  } else console.log("→ Frames of a Short are taken after it is rendered.");
} else {
  // ---- the finished file ---------------------------------------------------------
  const base = shortId ? `${name}-short-${shortId}` : name;
  const file = path.join(ROOT, "output", `${base}.mp4`);
  if (!fs.existsSync(file)) die(`output/${base}.mp4 doesn't exist yet. Render it first.`);
  const measure = () => {
    const r = run("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-map", "0:a:0", "-af", "loudnorm=print_format=json", "-f", "null", "-"], { capture: true });
    const j = JSON.parse(r.stderr.slice(r.stderr.lastIndexOf("{"), r.stderr.lastIndexOf("}") + 1));
    return { lufs: Number(j.input_i), peak: Number(j.input_tp) };
  };
  const target = Number(style.voice_loudness);
  let sound = measure();
  if (args.includes("--fix-loudness") && Number.isFinite(sound.lufs)) {
    const tmp = file.replace(/\.mp4$/, ".fixing.mp4");
    run("ffmpeg", ["-v", "error", "-y", "-i", file, "-map", "0", "-c:v", "copy", "-af", `volume=${(target - sound.lufs).toFixed(2)}dB,aresample=192000,alimiter=limit=0.79:level=false,aresample=48000`, "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", tmp]);
    fs.renameSync(tmp, file);
    sound = measure();
  }
  if (!Number.isFinite(sound.lufs)) bad("The finished video is silent");
  else if (Math.abs(sound.lufs - target) > 1.5 || sound.peak > -0.5) bad(`Loudness is ${sound.lufs} LUFS, peak ${sound.peak} dB (target ${target}). Fix: node tools/verify.mjs ${name}${shortId ? ` --short ${shortId}` : ""} --fix-loudness`);
  else ok(`Loudness ${sound.lufs} LUFS, peak ${sound.peak} dB`);

  const info = probe(file);
  if (Math.abs(info.duration - total) > 0.25) bad(`Length is ${info.duration.toFixed(1)}s but the edit is ${total.toFixed(1)}s`);
  else ok(`Length ${fmtTime(info.duration)}, ${info.width}×${info.height}`);

  const black = run("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-an", "-vf", "blackdetect=d=0.06:pix_th=0.05", "-f", "null", "-"], { capture: true });
  const holes = [...black.stderr.matchAll(/black_start:([\d.]+)/g)].map((m) => fmtTime(Number(m[1])));
  if (holes.length) bad(`Black frames at ${holes.join(", ")}`);
  else ok("No black frames");

  // ---- words: listen to the finished video again and compare --------------------
  const tmp = path.join(dir, "check", "listen");
  fs.mkdirSync(tmp, { recursive: true });
  const wav = path.join(tmp, "speech.wav");
  const timing = writeCompactAudio(file, wav);
  const lang = String(style.language || "en");
  hf(["transcribe", wav, "--dir", tmp, "--json", ...(lang === "en" ? [] : ["--model", "small", "--language", lang])], { capture: true });
  const heard = restoreTimes(readJSON(path.join(tmp, "transcript.json")), timing).map((w) => norm(w.text)).filter(Boolean);
  fs.rmSync(tmp, { recursive: true, force: true });
  const want = [];
  const transcript = readJSON(path.join(dir, "transcript.json")).filter((w) => typeof w.start === "number" && norm(w.text));
  for (const s of segs)
    for (const w of transcript) {
      const mid = (w.start + w.end) / 2;
      if (mid >= s.from && mid <= s.from + s.dur) want.push({ key: norm(w.text), text: w.text, at: s.at + w.start - s.from, id: s.id });
    }
  // line the two word lists up and collect the words that were not heard again
  const L = Array.from({ length: want.length + 1 }, () => new Uint16Array(heard.length + 1));
  for (let i = want.length - 1; i >= 0; i--) for (let j = heard.length - 1; j >= 0; j--) L[i][j] = want[i].key === heard[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const missing = [];
  for (let i = 0, j = 0; i < want.length; ) {
    if (j < heard.length && want[i].key === heard[j]) i++, j++;
    else if (j < heard.length && L[i][j + 1] >= L[i + 1][j]) j++;
    else missing.push(want[i++]);
  }
  const edges = missing.filter((w) => segs.some((s) => Math.abs(w.at - s.at) < 0.6 || Math.abs(w.at - s.at - s.dur) < 0.8));
  const share = want.length ? 1 - missing.length / want.length : 0;
  if (edges.length || share < 0.85) bad(`Words not heard clearly near a cut (${Math.round(share * 100)}% of all words matched): ${(edges.length ? edges : missing).slice(0, 12).map((w) => `"${w.text}" ${fmtTime(Math.max(0, w.at))} (${w.id})`).join(", ")}\n    These can be spelling differences ("10" and "ten"). Compare with the transcript before changing a cut.`);
  else ok(`Words: ${Math.round(share * 100)}% heard again, none missing at a cut`);

  // ---- frames --------------------------------------------------------------------
  const out = path.join(dir, "check");
  const times = frameTimes();
  const portrait = info.height > info.width;
  const cols = portrait ? 5 : 4;
  const inputs = times.flatMap((t) => ["-ss", String(t), "-i", file]);
  const one = times.map((_, i) => `[${i}:v]trim=end_frame=1,scale=${portrait ? 300 : 480}:-2,setsar=1[f${i}]`).join(";");
  const sheet = path.join(out, `${base}-frames.jpg`);
  run("ffmpeg", ["-v", "error", "-y", ...inputs, "-filter_complex", `${one};${times.map((_, i) => `[f${i}]`).join("")}concat=n=${times.length}:v=1,tile=${cols}x${Math.ceil(times.length / cols)}:padding=6[o]`, "-map", "[o]", "-frames:v", "1", "-update", "1", sheet]);
  console.log(`→ Look at the frames: projects/${name}/check/${base}-frames.jpg\n  Left to right, row by row: ${times.map((t) => `${t}s`).join(", ")}`);
}
console.log(problems ? `\nCHECK: ${problems} thing(s) to look at` : "\nCHECK: passed (now look at the frames)");
process.exitCode = problems ? 1 : 0;
