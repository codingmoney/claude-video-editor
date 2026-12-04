// Shared helpers for the Claude Video Editor tools. No dependencies beyond Node.
import { spawnSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const HF_VERSION = "0.10.15";
export const isWin = process.platform === "win32";

export const projectDir = (name) => path.join(ROOT, "projects", name);

export function die(msg) {
  console.error(`\n✗ ${msg}\n`);
  process.exit(1);
}

export function readJSON(file, fallback) {
  if (!fs.existsSync(file)) {
    if (fallback !== undefined) return fallback;
    die(`Missing file: ${path.relative(ROOT, file)}`);
  }
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

export function writeJSON(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
}

// Turn a file name into a safe project name: "My Video (final).mov" -> "my-video-final"
export function slugify(s) {
  return (
    s
      .replace(/\.[^.]+$/, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "video"
  );
}

// ---- style.md -------------------------------------------------------------
// Reads "key: value   # comment" lines. Values: yes/no -> boolean, numbers -> number.
// Global style.md, then projects/<name>/style.md (only the keys it sets) on top.
export function readStyle(project) {
  const files = [path.join(ROOT, "style.md")];
  if (project) files.push(path.join(ROOT, "projects", project, "style.md"));
  const style = {};
  for (const file of files) if (fs.existsSync(file)) Object.assign(style, parseStyle(fs.readFileSync(file, "utf8")));
  return withDefaults(style);
}

function parseStyle(text) {
  const style = {};
  for (const raw of text.split(/\r?\n/)) {
    const m = raw.match(/^\s*([a-z][a-z0-9_]*)\s*:\s*(.*)$/i);
    if (!m) continue;
    let v = m[2];
    // strip trailing "# comment" unless the value is quoted (colours)
    const q = v.match(/^\s*"([^"]*)"/) || v.match(/^\s*'([^']*)'/);
    if (q) v = q[1];
    else v = v.replace(/\s+#.*$/, "").trim();
    if (/^(yes|true|on)$/i.test(v)) v = true;
    else if (/^(no|false|off)$/i.test(v)) v = false;
    else if (v !== "" && !isNaN(Number(v))) v = Number(v);
    style[m[1].toLowerCase()] = v;
  }
  return style;
}

function withDefaults(s) {
  return {
    silence_threshold: 0.6,
    padding: 0.12,
    remove_filler_words: true,
    remove_retakes: true,
    voice_loudness: -14,
    noise_reduction: "light",
    music_file: "auto",
    music_volume: -28,
    music_fade: 2,
    captions: true,
    caption_words: 3,
    caption_font: "Inter",
    caption_size: 72,
    caption_color: "#FFFFFF",
    caption_highlight: "#FFD60A",
    caption_outline: "#000000",
    caption_position: 0.72,
    fps: 30,
    quality: "looks",
    export_srt: true,
    shorts_count: 3,
    shorts_min_seconds: 20,
    shorts_max_seconds: 60,
    ...s,
  };
}

// ---- running tools --------------------------------------------------------
export function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: opts.capture ? "pipe" : "inherit", encoding: "utf8", shell: false, ...opts });
  if (r.error) die(`Could not run ${cmd}: ${r.error.message}. Run the setup skill ("set me up").`);
  if (r.status !== 0 && !opts.allowFail) {
    if (opts.capture) console.error(r.stderr || r.stdout);
    die(`${cmd} ${args.slice(0, 3).join(" ")} ... failed (exit ${r.status})`);
  }
  return r;
}

// The HyperFrames CLI pinned by this repo (installed by `npm install`), else npx.
export function hfCommand() {
  const local = path.join(ROOT, "node_modules", ".bin", isWin ? "hyperframes.cmd" : "hyperframes");
  if (fs.existsSync(local)) return { cmd: local, pre: [] };
  return { cmd: isWin ? "npx.cmd" : "npx", pre: ["--yes", `hyperframes@${HF_VERSION}`] };
}

export function hf(args, opts = {}) {
  const { cmd, pre } = hfCommand();
  return run(cmd, [...pre, ...args], { shell: isWin, ...opts });
}

export function hfSpawn(args, opts = {}) {
  const { cmd, pre } = hfCommand();
  return spawn(cmd, [...pre, ...args], { stdio: "inherit", shell: isWin, ...opts });
}

// ---- media info -----------------------------------------------------------
export function probe(file) {
  const r = run("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file], { capture: true });
  const info = JSON.parse(r.stdout);
  const v = info.streams.find((s) => s.codec_type === "video");
  const a = info.streams.find((s) => s.codec_type === "audio");
  let width = v?.width ?? 0;
  let height = v?.height ?? 0;
  // Phones store portrait video as landscape + a rotation flag.
  const rot = Math.abs(
    Number(v?.tags?.rotate ?? v?.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0)
  );
  if (rot === 90 || rot === 270) [width, height] = [height, width];
  const [n, d] = (v?.avg_frame_rate || v?.r_frame_rate || "30/1").split("/").map(Number);
  return {
    duration: Number(info.format.duration),
    width,
    height,
    fps: d ? n / d : 30,
    rotation: rot,
    videoCodec: v?.codec_name ?? null,
    hasAudio: !!a,
  };
}

export const round = (x, p = 3) => Math.round(x * 10 ** p) / 10 ** p;

export function fmtTime(t) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
}

export function srtTime(t) {
  const ms = Math.round(t * 1000);
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  const p = (x, n = 2) => String(x).padStart(n, "0");
  return `${p(h)}:${p(m)}:${p(s)},${p(r, 3)}`;
}

export function requireProject(name) {
  if (!name) die("Give the project name, e.g. node tools/build.mjs my-video");
  const dir = projectDir(name);
  if (!fs.existsSync(dir)) die(`No project called "${name}" in projects/. Run prep first.`);
  return dir;
}
