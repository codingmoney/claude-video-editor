#!/usr/bin/env node
// Step 2b: point out possible stutters ("the the"), restarted phrases and repeated takes.
// It only suggests. Claude reads each one in context and decides; nothing is changed here.
// Usage: node tools/repeats.mjs <project>
import path from "node:path";
import { fmtTime, readJSON, requireProject } from "./lib.mjs";
import { loadAudio } from "./audio.mjs";

const name = process.argv[2];
const dir = requireProject(name);
const { clips } = readJSON(path.join(dir, "cuts.json"));
const norm = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");
const words = readJSON(path.join(dir, "transcript.json"))
  .filter((w) => typeof w.start === "number" && norm(w.text))
  .map((w) => ({ text: String(w.text).trim(), key: norm(w.text), start: w.start, end: w.end }));
const audio = loadAudio(path.join(dir, "source.mp4"));
const kept = clips
  .filter((c) => c.keep)
  .map((c) => ({ ...c, words: words.filter((w) => (w.start + w.end) / 2 >= c.start && (w.start + w.end) / 2 <= c.end) }));
// People repeat these on purpose: "very, very good", "no, no".
const EMPHASIS = new Set("very really so much many more no never yes yeah far long way big again now go bye ha".split(" "));
const say = (ws) => ws.map((w) => w.text).join(" ");
let n = 0;

// ---- the same words twice in a row, inside one clip ---------------------------
for (const c of kept) {
  const w = c.words;
  for (let i = 0; i < w.length; i++) {
    for (let len = Math.min(6, Math.floor((w.length - i) / 2)); len >= 1; len--) {
      const first = w.slice(i, i + len);
      const second = w.slice(i + len, i + 2 * len);
      if (!first.every((x, k) => x.key === second[k].key)) continue;
      const from = first[0].start;
      const to = second[0].start;
      const clean = (i === 0 || audio.silence(from - 0.12, from + 0.12, 0.03)) && audio.silence(to - 0.12, to + 0.12, 0.03);
      const emphasis = first.every((x) => EMPHASIS.has(x.key));
      console.log(`${++n}. ${len === 1 ? "repeated word" : "restarted phrase"} in ${c.id} at ${fmtTime(from)}: "${say(first)}" / "${say(second)}"${emphasis ? "  (probably emphasis: keep)" : ""}`);
      console.log(`   in: …${say(w.slice(Math.max(0, i - 5), i + 2 * len + 5))}…`);
      if (!emphasis) console.log(clean ? `   cut the first one: node tools/clip.mjs ${name} drop ${c.id} ${from.toFixed(2)} ${to.toFixed(2)} stutter` : "   no silence around it: leave it, cutting would clip a word");
      i += len - 1;
      break;
    }
  }
}

// ---- two nearby clips that say nearly the same thing ---------------------------
// Share of the shorter clip's words that appear, in order, in the other one.
function overlap(a, b) {
  const row = new Array(b.length + 1).fill(0);
  for (const x of a) {
    let diag = 0;
    for (let j = 1; j <= b.length; j++) {
      const up = row[j];
      row[j] = x.key === b[j - 1].key ? diag + 1 : Math.max(up, row[j - 1]);
      diag = up;
    }
  }
  return row[b.length] / Math.min(a.length, b.length);
}
for (let i = 0; i < kept.length; i++) {
  for (let j = i + 1; j < kept.length && j <= i + 10 && kept[j].start - kept[i].end < 90; j++) {
    const a = kept[i].words;
    const b = kept[j].words;
    if (Math.min(a.length, b.length) < 2) continue;
    let opening = 0;
    while (opening < Math.min(a.length, b.length) && a[opening].key === b[opening].key) opening++;
    const share = overlap(a, b);
    const short = Math.min(a.length, b.length) < 4;
    const alike = short ? opening >= 2 && share === 1 : share >= 0.7 || (opening >= 3 && share >= 0.5);
    if (!alike) continue;
    const abandoned = a.length < b.length && opening >= 2;
    console.log(`${++n}. ${abandoned ? "possible false start" : "possible retake"}: ${kept[i].id} and ${kept[j].id} (${Math.round(share * 100)}% the same words)`);
    console.log(`   ${kept[i].id} ${fmtTime(kept[i].start)}  ${kept[i].text}\n   ${kept[j].id} ${fmtTime(kept[j].start)}  ${kept[j].text}`);
  }
}
console.log(n ? `\n${n} to look at. Read each one in context: people also repeat themselves on purpose.` : "✓ No stutters or repeated takes found. Still read the clip list: reworded retakes are easy to miss.");
