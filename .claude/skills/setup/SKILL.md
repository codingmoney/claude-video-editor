---
name: setup
description: Install and check everything the video editor needs (Node.js, FFmpeg, HyperFrames, Chrome for rendering, HyperFrames skills), then run a one-minute self-test. Use when the person says "set me up", "install", "setup", "it's not working", "check my tools", or before the first edit on a new computer.
---

# Set up the video editor

Goal: the checker prints `READY` and the self-test passes. Keep messages short and friendly. Many people using this are not programmers, so say what each step does in plain words ("Installing FFmpeg, the tool that cuts video…").

## 1. Check what is already there

```bash
node tools/check.mjs
```

If `node` itself is missing, the command fails. Install Node.js (step 2) first, then come back.
If it prints `READY`, go to step 4.

## 2. Install what's missing

Find the operating system first (`uname -s`; on Windows, PowerShell is in use). Install only what the checker marked ✗. Anything that asks for an admin password (`sudo`, the Homebrew installer) is run **by the person**: give them the exact command and wait.

| Tool | macOS | Windows (PowerShell) | Linux (Debian/Ubuntu) |
|---|---|---|---|
| Homebrew (macOS, only if `brew` is missing) | person runs: `/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"` | – | – |
| Node.js 22.19+ | `brew install node` | `winget install OpenJS.NodeJS.LTS` | `curl -fsSL https://deb.nodesource.com/setup_22.x \| sudo -E bash - && sudo apt-get install -y nodejs` |
| FFmpeg | `brew install ffmpeg` | `winget install Gyan.FFmpeg` | `sudo apt-get install -y ffmpeg` |

On Windows, newly installed tools only appear in a **new** terminal. Ask the person to restart Claude Code after winget installs.

## 3. Install HyperFrames, the video engine

HyperFrames (open source, by HeyGen) builds the edit from HTML, transcribes speech with Whisper, shows the edit in its Studio for review, and renders the MP4. The version is pinned in `package.json`.

```bash
npm install                        # the pinned HyperFrames CLI, into this folder
npx hyperframes browser ensure     # finds Chrome, or downloads one, for rendering
npx hyperframes skills update      # HyperFrames skills for Claude (custom animations and overlays)
```

The HyperFrames skills (`/hyperframes`, `/hyperframes-cli`, `/media-use` …) are only needed for custom visuals beyond what this repo builds. They load in a **new** Claude Code session.

If `npm install` fails, show the error and stop. Never use `sudo npm`.

Run `node tools/check.mjs` again until it prints `READY`.

## 4. Self-test (about 1 minute)

```bash
node tools/selftest.mjs
```

It makes a test video, cleans and transcribes it, renders it with HyperFrames, then deletes the test files. The first run downloads the speech model (~500 MB, once). Say so before you start it. If it fails, read the error, fix that one thing, and run it again.

## 5. Finish

Tell the person, in 3 short lines:
- ✅ Everything is installed and tested.
- 🎵 Put a music track in `music/`, or set `music_file: none` in `style.md`.
- ▶️ Next: put a video in `input/` and say **"edit my video"**. If you installed the HyperFrames skills, restart Claude Code first.
