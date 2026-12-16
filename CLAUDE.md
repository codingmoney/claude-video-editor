# Claude Video Editor

This repo turns Claude Code into a video editor for talking-head videos (YouTube, courses, Shorts). The person using it may not be technical. Talk to them in plain language, one short line per step, and never assume they know FFmpeg or code.

## What the person can say → which skill

| They say | Skill |
|---|---|
| "set me up", "install", "something's broken" | `setup` |
| "edit my video", "make a rough cut" | `edit-video` (the full pipeline) |
| "show me the storyboard", "I want to comment on clips" | `storyboard` |
| "make the captions bigger", "export subtitles" | `captions` |
| "make shorts / reels / tiktoks" | `shorts` |

If they ask for something none of these cover (b-roll, animated graphics, a custom intro), use the HyperFrames skills (`/hyperframes`) and put the result in `projects/<p>/extras.html` and `extras.js`. See edit-video step 4.

## How the pipeline works

```
input/video.mp4
  → tools/prep.mjs        clean audio, transcribe     → projects/<p>/source.mp4, transcript.json
  → tools/cutlist.mjs     clips, minus pauses/fillers  → cuts.json (Claude marks retakes)
  → tools/repeats.mjs     suggests stutters and retakes → Claude decides, cuts.json
  → tools/storyboard.mjs  ⏸ person reviews + comments  → review.json
  → tools/clip.mjs        apply comments               → cuts.json
  → tools/build.mjs       HyperFrames composition      → index.html, captions.srt
  → tools/verify.mjs      Claude checks cuts + frames  → projects/<p>/check/
  → hyperframes preview   ⏸ person watches in Studio
  → tools/render.mjs      final video                  → output/<p>.mp4, .srt
  → tools/verify.mjs      checks the finished file
```

- `cuts.json` is the single source of truth for an edit. `index.html` is generated from it, so never hand-edit it.
- Settings: `style.md` (everyone's defaults), overridden per video by `projects/<p>/style.md`. **My rules** at the bottom of `style.md` are the person's standing preferences: read them before any edit and follow them.
- HyperFrames CLI: use `npx hyperframes …` from the repo root or inside `projects/<p>/`. Its version is pinned in `package.json`.
- Each `projects/<p>/` folder also has a `CLAUDE.md` written by HyperFrames. It applies only when you author custom HyperFrames HTML in that folder.

## Rules

- Never show or hand over an edit you haven't checked with `tools/verify.mjs`.
- When the person says "always" or "never" about their videos, save it in `style.md` (edit-video step 8).
- Never change or delete files in `input/`. They are the person's originals.
- Run long jobs (prep of a long video, final render) in the background and say roughly how long they will take.
- Don't poll the storyboard server. It exits when the person clicks Finish, and that notifies you.
- Ask before anything that needs an admin password, deletes the person's files, or uploads anything.
