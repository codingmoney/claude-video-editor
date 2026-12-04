#!/usr/bin/env node
// Small helpers Claude uses to change clips precisely.
//   node tools/clip.mjs <project> apply-review      copy Keep/Cut + comments from review.json into cuts.json
//   node tools/clip.mjs <project> words <clipId>    list a clip's words with their times
//   node tools/clip.mjs <project> split <clipId> <seconds>   split a clip at a source time
//   node tools/clip.mjs <project> trim <clipId> <start|-> <end|->   set new start/end (source seconds)
//   node tools/clip.mjs <project> list              show all clips
import fs from "node:fs";
import path from "node:path";
import { die, readJSON, requireProject, round, writeJSON, fmtTime } from "./lib.mjs";

const [name, cmd, ...rest] = process.argv.slice(2);
const dir = requireProject(name);
const cutsFile = path.join(dir, "cuts.json");
const cuts = readJSON(cutsFile);
const words = readJSON(path.join(dir, "transcript.json")).filter((w) => typeof w.start === "number");
const find = (id) => cuts.clips.find((c) => c.id === id) || die(`No clip ${id}`);
const wordsIn = (s, e) => words.filter((w) => (w.start + w.end) / 2 >= s && (w.start + w.end) / 2 <= e);
const save = () => writeJSON(cutsFile, cuts);

switch (cmd) {
  case "apply-review": {
    const review = readJSON(path.join(dir, "review.json"));
    const todo = [];
    for (const c of cuts.clips) {
      const r = review.clips?.[c.id];
      if (!r) continue;
      if (r.keep !== c.keep) {
        c.keep = r.keep;
        c.reason = r.keep ? null : "viewer";
      }
      c.comment = (r.comment || "").trim();
      if (c.comment) todo.push(c);
    }
    save();
    // Archive the review so reopening the storyboard starts from cuts.json with empty comments.
    let n = 1;
    while (fs.existsSync(path.join(dir, `review-applied-${n}.json`))) n++;
    fs.renameSync(path.join(dir, "review.json"), path.join(dir, `review-applied-${n}.json`));
    const cut = cuts.clips.filter((c) => !c.keep).map((c) => c.id);
    console.log(`✓ Applied Keep/Cut from the storyboard. Cut clips: ${cut.join(", ") || "none"}`);
    if (review.general?.trim()) console.log(`\nWHOLE-VIDEO NOTE: ${review.general.trim()}`);
    if (todo.length) {
      console.log(`\n${todo.length} clip comment(s) to handle:`);
      for (const c of todo) console.log(`- ${c.id} (${fmtTime(c.start)}-${fmtTime(c.end)}) "${c.text}"\n    → ${c.comment}`);
    } else console.log("No clip comments.");
    break;
  }
  case "words": {
    const c = find(rest[0]);
    for (const w of wordsIn(c.start, c.end)) console.log(`${w.start.toFixed(2)}-${w.end.toFixed(2)}  ${w.text}`);
    break;
  }
  case "split": {
    const c = find(rest[0]);
    const at = Number(rest[1]);
    if (!(at > c.start && at < c.end)) die(`Split time must be inside ${c.id} (${c.start}-${c.end})`);
    const i = cuts.clips.indexOf(c);
    let suffix = "b";
    while (cuts.clips.some((x) => x.id === c.id.replace(/[a-z]$/, "") + suffix)) suffix = String.fromCharCode(suffix.charCodeAt(0) + 1);
    const b = { ...c, id: c.id.replace(/[a-z]$/, "") + suffix, start: round(at), comment: "", title: null };
    c.end = round(at);
    c.text = wordsIn(c.start, c.end).map((w) => w.text).join(" ");
    b.text = wordsIn(b.start, b.end).map((w) => w.text).join(" ");
    cuts.clips.splice(i + 1, 0, b);
    save();
    console.log(`✓ ${c.id}: ${fmtTime(c.start)}-${fmtTime(c.end)} "${c.text}"\n✓ ${b.id}: ${fmtTime(b.start)}-${fmtTime(b.end)} "${b.text}"`);
    break;
  }
  case "trim": {
    const c = find(rest[0]);
    if (rest[1] && rest[1] !== "-") c.start = round(Number(rest[1]));
    if (rest[2] && rest[2] !== "-") c.end = round(Number(rest[2]));
    if (!(c.end > c.start)) die("End must be after start");
    c.text = wordsIn(c.start, c.end).map((w) => w.text).join(" ");
    save();
    console.log(`✓ ${c.id}: ${fmtTime(c.start)}-${fmtTime(c.end)} "${c.text}"`);
    break;
  }
  case "list": {
    for (const c of cuts.clips)
      console.log(`${c.keep ? " " : "✗"} ${c.id.padEnd(4)} ${fmtTime(c.start)}-${fmtTime(c.end)}${c.zoom ? ` zoom ${c.zoom}` : ""}${c.title ? ` title "${c.title}"` : ""}${c.reason && !c.keep ? ` [${c.reason}]` : ""}  ${c.text}`);
    break;
  }
  default:
    die("Commands: apply-review | words <id> | split <id> <sec> | trim <id> <start|-> <end|-> | list");
}
