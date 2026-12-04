#!/usr/bin/env node
// Step 6: render the finished edit to output/.
// Usage: node tools/render.mjs <project> [--short s1] [--draft]
import fs from "node:fs";
import path from "node:path";
import { ROOT, die, hf, probe, readStyle, requireProject, fmtTime } from "./lib.mjs";

const args = process.argv.slice(2);
const name = args[0];
const shortId = args.includes("--short") ? args[args.indexOf("--short") + 1] : null;
const draft = args.includes("--draft");
const dir = requireProject(name);
const style = readStyle(name);

const comp = shortId ? `shorts/${shortId}.html` : "index.html";
if (!fs.existsSync(path.join(dir, comp))) die(`${comp} not built yet. Run: node tools/build.mjs ${name}${shortId ? " --short " + shortId : ""}`);

const outDir = path.join(ROOT, "output");
fs.mkdirSync(outDir, { recursive: true });
const base = shortId ? `${name}-short-${shortId}` : name;
const out = path.join(outDir, `${base}.mp4`);
const quality = draft ? "draft" : String(style.quality || "looks");

console.log(`▸ Rendering ${comp} → output/${base}.mp4 (quality: ${quality}). Long videos take a while.`);
const started = Date.now();
hf(["render", "-c", comp, "-o", out, "--fps", String(style.fps || 30), "--quality", quality, "--quiet"], { cwd: dir });

const srt = path.join(dir, shortId ? `shorts/${shortId}.srt` : "captions.srt");
if (style.export_srt && fs.existsSync(srt)) fs.copyFileSync(srt, path.join(outDir, `${base}.srt`));

const info = probe(out);
console.log(`\n✓ output/${base}.mp4 · ${fmtTime(info.duration)} · ${info.width}×${info.height} · rendered in ${Math.round((Date.now() - started) / 1000)}s`);
if (style.export_srt && fs.existsSync(srt)) console.log(`✓ output/${base}.srt (upload this to YouTube as subtitles)`);
