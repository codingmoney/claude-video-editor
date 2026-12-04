#!/usr/bin/env node
// Step 2: split the transcript into clips (one per sentence or phrase), dropping long
// pauses and filler words. Retakes are marked afterwards by Claude, who reads cuts.json.
// Usage: node tools/cutlist.mjs <project> [--force]
import fs from "node:fs";
import path from "node:path";
import { readJSON, readStyle, requireProject, round, writeJSON, fmtTime } from "./lib.mjs";

const name = process.argv[2];
const force = process.argv.includes("--force");
const dir = requireProject(name);
const out = path.join(dir, "cuts.json");
if (fs.existsSync(out) && !force) {
  console.log("cuts.json already exists (use --force to rebuild it from the transcript; this discards review edits).");
  process.exit(0);
}

const style = readStyle(name);
const project = readJSON(path.join(dir, "project.json"));
const words = readJSON(path.join(dir, "transcript.json"))
  .filter((w) => w && typeof w.start === "number" && String(w.text).trim())
  .map((w) => ({ ...w, text: String(w.text).trim() }));

const FILLERS = new Set(["um", "umm", "uh", "uhh", "uhm", "er", "erm", "ah", "ahh", "hmm", "mm", "mhm"]);
const norm = (t) => t.toLowerCase().replace(/[^a-z']/g, "");
const isFiller = (w) => style.remove_filler_words && FILLERS.has(norm(w.text));
const endsSentence = (w) => /[.?!]["')\]]*$/.test(w.text);

const PAD = Number(style.padding);
const GAP = Number(style.silence_threshold);
const MAX_CLIP = 20;

// group words into raw clips
const groups = [];
let cur = [];
const fillers = [];
for (let i = 0; i < words.length; i++) {
  const w = words[i];
  if (isFiller(w)) {
    fillers.push(w);
    if (cur.length) groups.push(cur), (cur = []);
    continue;
  }
  const prev = cur[cur.length - 1];
  if (prev) {
    const gap = w.start - prev.end;
    const long = prev.end - cur[0].start > MAX_CLIP && gap > 0.15;
    if (gap > GAP || endsSentence(prev) || long) groups.push(cur), (cur = []);
  }
  cur.push(w);
}
if (cur.length) groups.push(cur);

// turn groups into clips with padding; neighbours that touch share a boundary
const clips = [];
let removedSilence = 0;
for (let i = 0; i < groups.length; i++) {
  const g = groups[i];
  const prevEnd = i > 0 ? groups[i - 1].at(-1).end : 0;
  const nextStart = i < groups.length - 1 ? groups[i + 1][0].start : project.duration;
  const first = g[0].start;
  const last = g.at(-1).end;
  let start = Math.max(0, first - PAD);
  let end = Math.min(project.duration, last + PAD);
  if (i > 0 && first - prevEnd <= 2 * PAD) start = (first + prevEnd) / 2;
  if (i < groups.length - 1 && nextStart - last <= 2 * PAD) end = (last + nextStart) / 2;
  clips.push({
    id: `c${String(i + 1).padStart(2, "0")}`,
    start: round(start),
    end: round(end),
    text: g.map((w) => w.text).join(" "),
    keep: true,
    reason: null,
    comment: "",
    zoom: null,
    title: null,
  });
}
for (let i = 0; i < clips.length; i++) {
  const gapBefore = clips[i].start - (i ? clips[i - 1].end : 0);
  if (gapBefore > 0) removedSilence += gapBefore;
}
removedSilence += Math.max(0, project.duration - (clips.at(-1)?.end ?? 0));

writeJSON(out, {
  project: name,
  note: "keep:false removes a clip. reason says why (retake, filler, silence, off-topic, viewer). Times are seconds in source.mp4.",
  clips,
  fillersRemoved: fillers.map((w) => ({ text: w.text, at: w.start })),
});

const kept = clips.reduce((s, c) => s + c.end - c.start, 0);
console.log(`✓ ${clips.length} clips. Pauses removed: ${removedSilence.toFixed(1)}s. Filler words removed: ${fillers.length}.`);
console.log(`  ${fmtTime(project.duration)} → ${fmtTime(kept)} before retakes are marked.\n`);
for (const c of clips) console.log(`${c.id}  ${fmtTime(c.start)}-${fmtTime(c.end)}  ${c.text}`);
