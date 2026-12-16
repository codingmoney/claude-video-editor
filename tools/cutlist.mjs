#!/usr/bin/env node
// Step 2: split the transcript into clips (one per sentence or phrase), dropping long
// pauses, and filler words that have silence on both sides. Retakes are marked afterwards by Claude, who reads cuts.json.
// Usage: node tools/cutlist.mjs <project> [--force]
import fs from "node:fs";
import path from "node:path";
import { die, readJSON, readStyle, requireProject, round, writeJSON, fmtTime } from "./lib.mjs";
import { loadAudio } from "./audio.mjs";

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

const audio = loadAudio(path.join(dir, project.source || "source.mp4"));
const EDGE = 0.12; // transcript times can be off by about this much

// A filler is only cut when there is real silence before and after it. One that runs
// straight into the next word stays, because cutting it would clip the words around it.
const fillers = [];
const fillersKept = [];
const cutBefore = new Map(); // index of the first word after a cut filler -> the silence on each side
const dropped = new Set();
for (let i = 0; i < words.length; i++) {
  if (!isFiller(words[i])) continue;
  let j = i;
  while (j + 1 < words.length && isFiller(words[j + 1])) j++;
  const run = words.slice(i, j + 1);
  const prev = words[i - 1];
  const next = words[j + 1];
  const before = prev ? audio.silence(prev.end - EDGE, words[i].start + EDGE) : null;
  const after = next ? audio.silence(words[j].end - EDGE, next.start + EDGE) : null;
  if ((!prev || before) && (!next || after) && !(before && after && after.start <= before.end)) {
    fillers.push(...run);
    for (let k = i; k <= j; k++) dropped.add(k);
    cutBefore.set(j + 1, { before, after });
  } else fillersKept.push(...run);
  i = j;
}

// group words into raw clips
const groups = [];
let cur = [];
let join = null; // the cut filler just before the current group, if any
const flush = () => {
  if (cur.length) groups.push({ words: cur, join });
  if (cur.length) join = null;
  cur = [];
};
for (let i = 0; i < words.length; i++) {
  if (dropped.has(i)) continue;
  const w = words[i];
  if (cutBefore.has(i)) flush(), (join = cutBefore.get(i));
  const prev = cur.at(-1);
  if (prev) {
    const gap = w.start - prev.end;
    const long = prev.end - cur[0].start > MAX_CLIP && gap > 0.15;
    if (gap > GAP || endsSentence(prev) || long) flush();
  }
  cur.push(w);
}
flush();

if (!groups.length) die("No speech found in the transcript, so there is nothing to cut.");

// turn groups into clips with padding; neighbours that touch share a boundary
const clamp = (x, r) => Math.min(r.end, Math.max(r.start, x));
const clips = [];
let removedSilence = 0;
const startOf = [];
const endOf = [];
for (let i = 0; i <= groups.length; i++) {
  // the join between group i-1 and group i
  const a = groups[i - 1]?.words.at(-1);
  const b = groups[i]?.words[0];
  const filler = groups[i]?.join;
  if (!a) {
    startOf[i] = filler?.after ? clamp(b.start - PAD, filler.after) : Math.max(0, b.start - PAD);
  } else if (!b) {
    const tail = cutBefore.get(words.length)?.before;
    endOf[i - 1] = tail ? clamp(a.end + PAD, tail) : Math.min(project.duration, a.end + PAD);
  } else if (filler?.before && filler?.after) {
    endOf[i - 1] = clamp(a.end + PAD, filler.before);
    startOf[i] = clamp(b.start - PAD, filler.after);
  } else if (b.start - a.end <= 2 * PAD) {
    const lo = Math.max((a.start + a.end) / 2, a.end - 0.08);
    const hi = Math.min((b.start + b.end) / 2, b.start + 0.08);
    startOf[i] = endOf[i - 1] = audio.quietest(lo, Math.max(lo, hi));
  } else {
    // a real pause: if the word is still ringing out at the cut, wait until it has finished
    const mid = (a.end + b.start) / 2;
    let end = a.end + PAD;
    let start = b.start - PAD;
    while (!audio.isQuiet(end) && end + 0.01 < Math.min(mid, a.end + PAD + 0.25)) end += 0.01;
    while (!audio.isQuiet(start) && start - 0.01 > Math.max(mid, b.start - PAD - 0.25)) start -= 0.01;
    endOf[i - 1] = end;
    startOf[i] = start;
  }
}
for (let i = 0; i < groups.length; i++) {
  clips.push({
    id: `c${String(i + 1).padStart(2, "0")}`,
    start: round(startOf[i]),
    end: round(endOf[i]),
    text: groups[i].words.map((w) => w.text).join(" "),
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
  fillersKept: fillersKept.map((w) => ({ text: w.text, at: w.start })),
});

// Sound inside a removed pause that the transcript has no word for: an "um", a laugh, or a missed word.
const unheard = [];
for (let i = 0; i <= clips.length; i++) {
  const from = i ? clips[i - 1].end : 0;
  const to = clips[i]?.start ?? project.duration;
  const isKnownFiller = fillers.some((f) => f.start < to && f.end > from);
  if (!isKnownFiller && to > from && audio.sound(from, to) > 0.15) unheard.push(`${fmtTime(from)}-${fmtTime(to)}`);
}

const kept = clips.reduce((s, c) => s + c.end - c.start, 0);
console.log(`✓ ${clips.length} clips. Pauses removed: ${removedSilence.toFixed(1)}s. Filler words removed: ${fillers.length}.`);
console.log(`  ${fmtTime(project.duration)} → ${fmtTime(kept)} before retakes are marked.`);
if (fillersKept.length) console.log(`  ${fillersKept.length} filler word(s) kept: they run into the words around them, so cutting them would sound clipped.`);
if (unheard.length) console.log(`  Sound without words was cut at ${unheard.join(", ")}. Usually an "um" or a breath; mention it if it could be a missed word.`);
console.log("");
for (const c of clips) console.log(`${c.id}  ${fmtTime(c.start)}-${fmtTime(c.end)}  ${c.text}`);
