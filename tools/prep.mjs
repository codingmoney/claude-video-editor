#!/usr/bin/env node
// Step 1 of an edit: make a project, clean up the audio, transcribe word by word.
// Usage: node tools/prep.mjs input/my-video.mp4 [--name my-video] [--force]
import fs from "node:fs";
import path from "node:path";
import { ROOT, die, hf, probe, projectDir, readStyle, run, slugify, writeJSON, round } from "./lib.mjs";
import { restoreTimes, writeCompactAudio } from "./audio.mjs";

const args = process.argv.slice(2);
const flag = (f) => {
  const i = args.indexOf(f);
  return i === -1 ? null : args.splice(i, 2)[1];
};
const name = flag("--name");
const force = args.includes("--force");
const inputArg = args.find((a) => !a.startsWith("--"));
if (!inputArg) die("Usage: node tools/prep.mjs input/<video file> [--name project-name]");

let input = path.resolve(inputArg);
if (!fs.existsSync(input)) input = path.join(ROOT, "input", inputArg);
if (!fs.existsSync(input)) die(`Can't find ${inputArg}. Put your video in the input/ folder.`);

const style = readStyle(name || slugify(path.basename(input)));
const project = name || slugify(path.basename(input));
const dir = projectDir(project);
const source = path.join(dir, "source.mp4");

if (fs.existsSync(path.join(dir, "transcript.json")) && !force) {
  console.log(`Project "${project}" is already prepped (use --force to redo it).`);
  console.log(`PROJECT=${project}`);
  process.exit(0);
}

console.log(`\n▸ Project: projects/${project}`);
fs.mkdirSync(path.join(ROOT, "projects"), { recursive: true });
if (!fs.existsSync(path.join(dir, "hyperframes.json"))) {
  hf(["init", project, "--non-interactive", "--skip-skills", "--example", "blank"], { cwd: path.join(ROOT, "projects") });
  // Use the HyperFrames version pinned in the repo's package.json, not a per-project one.
  fs.rmSync(path.join(dir, "package.json"), { force: true });
}
fs.mkdirSync(path.join(dir, "assets"), { recursive: true });

// ---- 1. clean audio (and make the video browser-friendly if needed) --------
const info = probe(input);
if (!info.hasAudio) die("This video has no audio track, so there is nothing to transcribe.");
const short = Math.min(info.width, info.height);
const needsReencode = info.videoCodec !== "h264" || short > 1080 || info.rotation !== 0;

const nr = { off: null, light: "afftdn=nr=10:nf=-40", strong: "afftdn=nr=20:nf=-35" }[String(style.noise_reduction)] ?? "afftdn=nr=10:nf=-40";
const audioChain = ["highpass=f=80", nr, `loudnorm=I=${style.voice_loudness}:TP=-1.5:LRA=11`].filter(Boolean).join(",");

console.log(`▸ Cleaning audio (noise reduction: ${style.noise_reduction}, loudness: ${style.voice_loudness} LUFS)`);
const videoArgs = needsReencode
  ? [
      "-vf",
      info.width >= info.height ? "scale=-2:'min(1080,ih)'" : "scale='min(1080,iw)':-2",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
    ]
  : ["-c:v", "copy"];
if (needsReencode) console.log("  (also converting the video to H.264 1080p so the browser preview can play it)");
run("ffmpeg", [
  "-v", "error", "-stats", "-y", "-i", input,
  "-map", "0:v:0", "-map", "0:a:0",
  ...videoArgs,
  "-af", audioChain, "-ar", "48000", "-c:a", "aac", "-b:a", "192k",
  "-movflags", "+faststart", source,
]);

// ---- 2. transcribe ---------------------------------------------------------
console.log("▸ Transcribing (word-level timestamps). The first run downloads the speech model.");
const lang = String(style.language || "en");
const speech = path.join(dir, "speech.wav");
const timing = writeCompactAudio(source, speech);
const tArgs = ["transcribe", speech, "--dir", dir, "--json"];
if (lang !== "en") tArgs.push("--model", "small", "--language", lang);
hf(tArgs, { capture: true });
if (!fs.existsSync(path.join(dir, "transcript.json"))) die("Transcription did not produce transcript.json");
fs.rmSync(speech, { force: true });
const words = restoreTimes(JSON.parse(fs.readFileSync(path.join(dir, "transcript.json"), "utf8")), timing);
writeJSON(path.join(dir, "transcript.json"), words);

const out = probe(source);
writeJSON(path.join(dir, "project.json"), {
  name: project,
  original: path.relative(ROOT, input),
  source: "source.mp4",
  width: out.width,
  height: out.height,
  duration: round(out.duration),
  fps: round(out.fps, 3),
  createdAt: new Date().toISOString(),
});

console.log(`\n✓ Prepped: ${out.width}×${out.height}, ${out.duration.toFixed(1)}s, ${words.length} words`);
console.log(`PROJECT=${project}`);
