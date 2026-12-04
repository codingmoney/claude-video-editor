#!/usr/bin/env node
// One-minute test that FFmpeg, transcription and HyperFrames rendering all work.
// Makes a 6-second test video, preps it, renders a tiny HyperFrames clip, then cleans up.
// Usage: node tools/selftest.mjs [--keep]
import fs from "node:fs";
import path from "node:path";
import { ROOT, hf, probe, run } from "./lib.mjs";

const keep = process.argv.includes("--keep");
const name = "_setup-test";
const input = path.join(ROOT, "input", `${name}.mp4`);
const dir = path.join(ROOT, "projects", name);
const out = path.join(ROOT, "output", `${name}.mp4`);

console.log("1/3 Making a test video with FFmpeg…");
run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000", "-t", "6", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", input]);

console.log("2/3 Cleaning audio + transcribing (the first run downloads the speech model, ~500 MB)…");
run(process.execPath, [path.join(ROOT, "tools", "prep.mjs"), input, "--name", name, "--force"], { capture: true });

console.log("3/3 Rendering with HyperFrames…");
fs.writeFileSync(
  path.join(dir, "index.html"),
  `<!doctype html><html><head><meta charset="UTF-8"><script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script><style>html,body{margin:0;width:1280px;height:720px;background:#111}</style></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="3" data-width="1280" data-height="720">
<video id="v" class="clip" src="source.mp4" playsinline data-has-audio="true" data-start="0" data-duration="3" data-media-start="1" data-track-index="0" style="position:absolute;inset:0;width:100%;height:100%"></video>
<h1 id="t" class="clip" data-start="0" data-duration="3" data-track-index="1" style="position:absolute;top:40%;width:100%;text-align:center;color:#fff;font:800 80px system-ui">It works ✓</h1>
</div><script>window.__timelines = window.__timelines || {}; const tl = gsap.timeline({ paused: true }); tl.from("#t", { opacity: 0, duration: 0.5 }, 0); window.__timelines.main = tl;</script></body></html>`
);
fs.mkdirSync(path.dirname(out), { recursive: true });
hf(["render", "--quality", "draft", "-o", out, "--quiet"], { cwd: dir, capture: true });

const info = probe(out);
const ok = info.duration > 2.5 && info.hasAudio;
if (!keep) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(input, { force: true });
  fs.rmSync(out, { force: true });
}
console.log(ok ? "\n✓ SELFTEST PASSED: FFmpeg, transcription and HyperFrames rendering all work." : "\n✗ SELFTEST FAILED: the render came out wrong.");
process.exit(ok ? 0 : 1);
