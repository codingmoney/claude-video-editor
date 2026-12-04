#!/usr/bin/env node
// Checks that everything the editor needs is installed. Prints one line per tool and
// a final READY / NOT READY line. Used by the setup skill.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ROOT, HF_VERSION, isWin } from "./lib.mjs";

const results = [];
const ok = (name, detail) => results.push({ name, ok: true, detail });
const bad = (name, detail, fix) => results.push({ name, ok: false, detail, fix });
const sh = (cmd, args) => spawnSync(cmd, args, { encoding: "utf8", shell: isWin });

// Node 22.19+ (HyperFrames needs it)
const [maj, min] = process.versions.node.split(".").map(Number);
if (maj > 22 || (maj === 22 && min >= 19)) ok("Node.js", process.versions.node);
else bad("Node.js", `${process.versions.node} (need 22.19 or newer)`, "install Node.js LTS");

for (const tool of ["ffmpeg", "ffprobe"]) {
  const r = sh(tool, ["-version"]);
  if (r.status === 0) ok(tool, r.stdout.split("\n")[0].split(" ").slice(0, 3).join(" "));
  else bad(tool, "not found", "install FFmpeg");
}

const local = path.join(ROOT, "node_modules", "hyperframes", "package.json");
if (fs.existsSync(local)) {
  const v = JSON.parse(fs.readFileSync(local, "utf8")).version;
  ok("HyperFrames CLI", v === HF_VERSION ? v : `${v} (repo expects ${HF_VERSION})`);
} else bad("HyperFrames CLI", "not installed in this folder", "run: npm install");

if (fs.existsSync(local)) {
  const bin = path.join(ROOT, "node_modules", ".bin", isWin ? "hyperframes.cmd" : "hyperframes");
  const r = sh(bin, ["doctor"]);
  const text = (r.stdout || "") + (r.stderr || "");
  const chrome = text.split("\n").find((l) => /Chrome/.test(l) && !/Docker/.test(l));
  if (chrome && /✓/.test(chrome)) ok("Chrome (for rendering)", "found");
  else bad("Chrome (for rendering)", "not found", "run: npx hyperframes browser ensure");
}

const music = fs.existsSync(path.join(ROOT, "music"))
  ? fs.readdirSync(path.join(ROOT, "music")).filter((f) => /\.(mp3|wav|m4a|aac|ogg)$/i.test(f))
  : [];
results.push({ name: "Music (optional)", ok: true, detail: music.length ? `${music.length} track(s) in music/` : "none yet: add an .mp3 to music/ or set music_file: none" });

for (const r of results) console.log(`${r.ok ? "✓" : "✗"} ${r.name.padEnd(24)} ${r.detail}${r.fix ? `  → ${r.fix}` : ""}`);
const ready = results.every((r) => r.ok);
console.log(ready ? "\nREADY" : "\nNOT READY");
process.exit(ready ? 0 : 1);
