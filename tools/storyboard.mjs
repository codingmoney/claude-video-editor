#!/usr/bin/env node
// Step 3: the storyboard review. Makes a thumbnail per clip and opens a local page where
// you keep/cut clips and leave a comment on any clip. "Finish review" saves review.json
// and stops this server (so Claude knows you're done).
// Usage: node tools/storyboard.mjs <project> [--port 4321] [--no-open]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { ROOT, isWin, readJSON, requireProject, run, writeJSON } from "./lib.mjs";

const args = process.argv.slice(2);
const name = args[0];
const dir = requireProject(name);
const portArg = args.includes("--port") ? Number(args[args.indexOf("--port") + 1]) : 4321;
const shouldOpen = !args.includes("--no-open");

const cuts = readJSON(path.join(dir, "cuts.json"));
const source = path.join(dir, "source.mp4");
const thumbs = path.join(dir, "storyboard");
fs.mkdirSync(thumbs, { recursive: true });

// ---- thumbnails (one frame from the middle of each clip) --------------------
let made = 0;
for (const c of cuts.clips) {
  const file = path.join(thumbs, `${c.id}.jpg`);
  const at = (c.start + c.end) / 2;
  const stamp = `${c.start}-${c.end}`;
  const stampFile = file + ".t";
  if (fs.existsSync(file) && fs.existsSync(stampFile) && fs.readFileSync(stampFile, "utf8") === stamp) continue;
  run("ffmpeg", ["-v", "error", "-y", "-ss", String(at), "-i", source, "-frames:v", "1", "-vf", "scale=480:-2", "-q:v", "4", file]);
  fs.writeFileSync(stampFile, stamp);
  made++;
}
if (made) console.log(`▸ Made ${made} thumbnails`);

// ---- server -----------------------------------------------------------------
const reviewFile = path.join(dir, "review.json");
const page = path.join(ROOT, "tools", "storyboard.html");

function sendFile(req, res, file, type) {
  const stat = fs.statSync(file);
  const range = req.headers.range;
  if (range) {
    const [s, e] = range.replace("bytes=", "").split("-");
    const start = Number(s);
    const end = e ? Number(e) : Math.min(start + 4 * 1024 * 1024, stat.size - 1);
    res.writeHead(206, {
      "Content-Type": type,
      "Content-Range": `bytes ${start}-${end}/${stat.size}`,
      "Accept-Ranges": "bytes",
      "Content-Length": end - start + 1,
    });
    fs.createReadStream(file, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { "Content-Type": type, "Content-Length": stat.size, "Accept-Ranges": "bytes" });
    fs.createReadStream(file).pipe(res);
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let b = "";
    req.on("data", (d) => (b += d));
    req.on("end", () => {
      try {
        resolve(JSON.parse(b || "{}"));
      } catch (e) {
        reject(e);
      }
    });
  });
}

function saveReview(body, done) {
  const review = {
    project: name,
    done,
    savedAt: new Date().toISOString(),
    general: String(body.general || ""),
    clips: body.clips || {},
  };
  writeJSON(reviewFile, review);
  return review;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  try {
    if (url.pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return fs.createReadStream(page).pipe(res);
    }
    if (url.pathname === "/api/data") {
      const project = readJSON(path.join(dir, "project.json"));
      const review = readJSON(reviewFile, null);
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ project, cuts: readJSON(path.join(dir, "cuts.json")), review }));
    }
    if (url.pathname === "/media") return sendFile(req, res, source, "video/mp4");
    const t = url.pathname.match(/^\/thumbs\/(c\d+[a-z]?)\.jpg$/);
    if (t && fs.existsSync(path.join(thumbs, `${t[1]}.jpg`))) return sendFile(req, res, path.join(thumbs, `${t[1]}.jpg`), "image/jpeg");
    if (req.method === "POST" && (url.pathname === "/api/save" || url.pathname === "/api/finish")) {
      const done = url.pathname === "/api/finish";
      const review = saveReview(await readBody(req), done);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      if (done) {
        const comments = Object.values(review.clips).filter((c) => c.comment?.trim()).length;
        console.log(`\n✓ Review finished: ${comments} clip comment(s). Saved to projects/${name}/review.json`);
        setTimeout(() => process.exit(0), 300);
      }
      return;
    }
    res.writeHead(404).end("Not found");
  } catch (e) {
    res.writeHead(500).end(String(e));
  }
});

function listen(port, tries = 10) {
  server.once("error", (e) => {
    if (e.code === "EADDRINUSE" && tries > 0) listen(port + 1, tries - 1);
    else throw e;
  });
  server.listen(port, "127.0.0.1", () => {
    const link = `http://localhost:${port}`;
    console.log(`\n▸ Storyboard is open at ${link}`);
    console.log("  Keep or cut clips, comment on any clip, then click “Finish review”.");
    if (shouldOpen) {
      const opener = isWin ? ["cmd", ["/c", "start", "", link]] : process.platform === "darwin" ? ["open", [link]] : ["xdg-open", [link]];
      spawn(opener[0], opener[1], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
    }
  });
}
listen(portArg);
