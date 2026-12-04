#!/usr/bin/env node
// Step 4: build the edit as a HyperFrames composition (index.html) from cuts.json:
// the kept clips back to back, word-by-word captions, music, zooms and titles.
// Usage: node tools/build.mjs <project>               -> projects/<project>/index.html
//        node tools/build.mjs <project> --short s1     -> projects/<project>/shorts/s1.html (9:16)
import fs from "node:fs";
import path from "node:path";
import { ROOT, die, hf, probe, readJSON, readStyle, requireProject, round, srtTime, fmtTime } from "./lib.mjs";

const args = process.argv.slice(2);
const name = args[0];
const shortId = args.includes("--short") ? args[args.indexOf("--short") + 1] : null;
const dir = requireProject(name);
const style = readStyle(name);
const project = readJSON(path.join(dir, "project.json"));
const cuts = readJSON(path.join(dir, "cuts.json"));
const words = readJSON(path.join(dir, "transcript.json")).filter((w) => typeof w.start === "number");

// ---- which pieces of source.mp4 go on the timeline --------------------------
let segments = cuts.clips.filter((c) => c.keep).map((c) => ({ ...c }));
let W = project.width;
let H = project.height;
let compFile = "index.html";
let srtFile = "captions.srt";
let shortTitle = null;
let focusX = 50;

if (shortId) {
  const shorts = readJSON(path.join(dir, "shorts.json"));
  const s = shorts.shorts.find((x) => x.id === shortId) || die(`No short "${shortId}" in shorts.json`);
  segments = segments
    .filter((c) => c.end > s.start && c.start < s.end)
    .map((c) => ({ ...c, start: Math.max(c.start, s.start), end: Math.min(c.end, s.end), title: null }));
  if (s.hook) shortTitle = s.hook;
  if (typeof s.focus_x === "number") focusX = s.focus_x;
  W = 1080;
  H = 1920;
  compFile = `shorts/${shortId}.html`;
  srtFile = `shorts/${shortId}.srt`;
}
if (!segments.length) die("Nothing to build: every clip is cut.");

let t = 0;
for (const s of segments) {
  s.at = round(t);
  s.dur = round(s.end - s.start);
  t += s.dur;
}
const total = round(t);
const scale = Math.min(W, H) / 1080;
// Shorts live in projects/<p>/shorts/, so their media paths go up one folder.
const up = shortId ? "../" : "";

// ---- captions: map words from source time to edit time ---------------------
const FILLERS = new Set(["um", "umm", "uh", "uhh", "uhm", "er", "erm", "ah", "ahh", "hmm", "mm", "mhm"]);
const norm = (s) => String(s).toLowerCase().replace(/[^a-z']/g, "");
const placed = [];
for (const s of segments) {
  for (const w of words) {
    const mid = (w.start + w.end) / 2;
    if (mid < s.start || mid > s.end) continue;
    if (style.remove_filler_words && FILLERS.has(norm(w.text))) continue;
    const a = Math.max(s.at, s.at + (w.start - s.start));
    const b = Math.min(s.at + s.dur, s.at + (w.end - s.start));
    placed.push({ text: String(w.text).trim(), start: round(a), end: round(Math.max(b, a + 0.05)), seg: s.id });
  }
}

function chunk(list, maxWords, maxGap) {
  const out = [];
  let cur = [];
  for (const w of list) {
    const prev = cur.at(-1);
    if (prev && (cur.length >= maxWords || w.start - prev.end > maxGap || /[.?!,]$/.test(prev.text) || w.seg !== prev.seg)) {
      out.push(cur);
      cur = [];
    }
    cur.push(w);
  }
  if (cur.length) out.push(cur);
  return out;
}

const capChunks = chunk(placed, Math.max(1, Number(style.caption_words)), 0.4);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---- music -------------------------------------------------------------------
let musicEls = "";
const mf = String(style.music_file || "none");
if (mf !== "none" && style.music_file !== false) {
  const mdir = path.join(ROOT, "music");
  const files = fs.existsSync(mdir) ? fs.readdirSync(mdir).filter((f) => /\.(mp3|wav|m4a|aac|ogg)$/i.test(f)).sort() : [];
  const pick = mf === "auto" ? files[0] : files.find((f) => f === mf);
  if (mf !== "auto" && !pick) console.warn(`! music_file "${mf}" not found in music/ — building without music`);
  if (pick) {
    const ext = path.extname(pick).toLowerCase();
    const dest = path.join(dir, "assets", `music${ext}`);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(mdir, pick), dest);
    const len = probe(dest).duration;
    const vol = round(Math.pow(10, Number(style.music_volume) / 20), 4);
    const fade = Number(style.music_fade) || 0;
    let at = 0;
    let i = 0;
    while (at < total - 0.05 && len > 1) {
      const d = round(Math.min(len, total - at));
      const isFirst = i === 0;
      const isLast = at + d >= total - 0.05;
      musicEls += `\n      <audio id="music-${i}" src="${up}assets/music${ext}" data-start="${round(at)}" data-duration="${d}" data-track-index="4" data-volume="${vol}"${isFirst && fade ? ` data-fade-in="${fade}"` : ""}${isLast && fade ? ` data-fade-out="${fade}"` : ""}></audio>`;
      at += d;
      i++;
    }
    console.log(`▸ Music: ${pick} at ${style.music_volume} dB`);
  }
}

// ---- HTML --------------------------------------------------------------------
const portraitInLandscape = shortId && project.width > project.height;
const videoEls = segments
  .map((s) => {
    const z = Number(s.zoom) > 1 ? Number(s.zoom) : 1;
    const tf = z > 1 ? `transform:scale(${z});transform-origin:50% 40%;` : "";
    return `      <video id="v-${s.id}" class="clip" src="${up}source.mp4" playsinline data-has-audio="true" data-start="${s.at}" data-duration="${s.dur}" data-media-start="${round(s.start)}" data-track-index="0" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;${portraitInLandscape ? `object-position:${focusX}% 50%;` : ""}${tf}"></video>`;
  })
  .join("\n");

const titles = [];
for (const s of segments) if (s.title) titles.push({ id: `t-${s.id}`, text: s.title, at: s.at, dur: round(Math.min(3, s.dur)) });
if (shortTitle) titles.push({ id: "t-hook", text: shortTitle, at: 0, dur: round(Math.min(3, total)) });
const titleEls = titles
  .map((x) => `      <div id="${x.id}" class="clip title" data-start="${x.at}" data-duration="${x.dur}" data-track-index="1"><span>${esc(x.text)}</span></div>`)
  .join("\n");

let capEls = "";
const tlLines = [];
if (style.captions) {
  let wi = 0;
  capEls = capChunks
    .map((c, i) => {
      const start = c[0].start;
      const next = capChunks[i + 1]?.[0].start ?? total;
      const end = Math.min(next, c.at(-1).end + 0.35, total);
      const dur = round(Math.max(0.2, end - start));
      tlLines.push(`tl.from("#cap-${i}", { scale: 0.9, opacity: 0, duration: 0.1, ease: "power2.out" }, ${start});`);
      const spans = c
        .map((w) => {
          const id = `w-${wi++}`;
          tlLines.push(`tl.set("#${id}", { color: HL }, ${w.start}); tl.set("#${id}", { color: BASE }, ${w.end});`);
          return `<span id="${id}">${esc(w.text)}</span>`;
        })
        .join(" ");
      return `      <div id="cap-${i}" class="clip cap" data-start="${start}" data-duration="${dur}" data-track-index="2">${spans}</div>`;
    })
    .join("\n");
}

const extrasHtml = fs.existsSync(path.join(dir, "extras.html")) ? fs.readFileSync(path.join(dir, "extras.html"), "utf8") : "";
const extrasJs = fs.existsSync(path.join(dir, "extras.js")) ? fs.readFileSync(path.join(dir, "extras.js"), "utf8") : "";
const font = String(style.caption_font);
const fontUrl = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(font).replace(/%20/g, "+")}:wght@700;800;900&display=swap`;
const capSize = Math.round(Number(style.caption_size) * scale);
const stroke = Math.max(2, Math.round(capSize / 12));

const html = `<!doctype html>
<!-- Built by tools/build.mjs from cuts.json. Don't edit by hand: changes are overwritten on the next build.
     For custom overlays put HTML in extras.html and GSAP code in extras.js (they are included below). -->
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${W}, height=${H}" />
    <link rel="stylesheet" href="${fontUrl}" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${W}px; height: ${H}px; overflow: hidden; background: #000; }
      #root { position: relative; width: ${W}px; height: ${H}px; overflow: hidden; font-family: "${font}", Inter, system-ui, sans-serif; }
      .cap { position: absolute; left: ${Math.round(W * 0.06)}px; right: ${Math.round(W * 0.06)}px; top: ${Math.round(H * Number(style.caption_position))}px;
        transform-origin: 50% 50%; translate: 0 -50%; text-align: center; font-weight: 900; font-size: ${capSize}px; line-height: 1.1;
        color: ${style.caption_color}; -webkit-text-stroke: ${stroke}px ${style.caption_outline}; paint-order: stroke fill;
        text-shadow: 0 ${Math.round(4 * scale)}px ${Math.round(14 * scale)}px rgba(0,0,0,.45); }
      .title { position: absolute; left: 0; right: 0; top: ${Math.round(H * 0.1)}px; display: flex; justify-content: center; }
      .title span { background: ${style.caption_highlight}; color: #111; font-weight: 900; font-size: ${Math.round(64 * scale)}px;
        padding: ${Math.round(14 * scale)}px ${Math.round(28 * scale)}px; border-radius: ${Math.round(14 * scale)}px; max-width: 88%; text-align: center; line-height: 1.1; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${total}" data-width="${W}" data-height="${H}">
${videoEls}
${titleEls}
${capEls}${musicEls}
${extrasHtml}
    </div>
    <script>
      const tl = gsap.timeline({ paused: true });
      const HL = ${JSON.stringify(style.caption_highlight)}, BASE = ${JSON.stringify(style.caption_color)};
${titles.map((x) => `      tl.from("#${x.id} span", { y: -30, opacity: 0, duration: 0.25, ease: "back.out(2)" }, ${x.at});`).join("\n")}
      ${tlLines.join("\n      ")}
${extrasJs}
      window.__timelines = window.__timelines || {};
      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
`;
fs.mkdirSync(path.dirname(path.join(dir, compFile)), { recursive: true });
fs.writeFileSync(path.join(dir, compFile), html);

// ---- SRT sidecar ---------------------------------------------------------------
const srtChunks = chunk(placed, 8, 0.6);
const srt = srtChunks
  .map((c, i) => `${i + 1}\n${srtTime(c[0].start)} --> ${srtTime(c.at(-1).end)}\n${c.map((w) => w.text).join(" ")}\n`)
  .join("\n");
fs.writeFileSync(path.join(dir, srtFile), srt);

console.log(`✓ Built projects/${name}/${compFile}: ${segments.length} clips, ${fmtTime(total)} long (${W}×${H})`);
console.log(`  captions: ${style.captions ? capChunks.length + " lines" : "off"} · zooms: ${segments.filter((s) => Number(s.zoom) > 1).length} · titles: ${titles.length}`);

// quick validity check with the HyperFrames linter
const lint = hf(["lint", "--json"], { cwd: dir, capture: true, allowFail: true });
try {
  const j = JSON.parse(lint.stdout.slice(lint.stdout.indexOf("{")));
  if (j.errorCount) {
    console.log(`! HyperFrames lint: ${j.errorCount} error(s)`);
    for (const f of j.findings || []) if (f.severity === "error") console.log(`  - ${f.message || JSON.stringify(f)}`);
    process.exitCode = 1;
  } else console.log(`  lint: ok${j.warningCount ? ` (${j.warningCount} warnings)` : ""}`);
} catch {
  console.log("  lint: could not read result (skipped)");
}
