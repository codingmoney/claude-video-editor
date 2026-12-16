---
name: shorts
description: Find the best self-contained moments in an edited video and turn them into vertical 9:16 Shorts / Reels / TikToks with captions and an optional hook title. Use when the person asks for "shorts", "reels", "tiktoks", "clips for social", "vertical versions", or accepts the Shorts offer at the end of an edit.
---

# Make Shorts

Needs a project whose rough cut is done (`projects/<p>/cuts.json`). Only kept clips are used, so the Shorts get the same cuts as the main edit.

## 1. Pick the moments

Read the kept clips (`node tools/clip.mjs <p> list`). Choose `shorts_count` moments (from `style.md`, default 3), each `shorts_min_seconds` to `shorts_max_seconds` long. A good Short:
- **Makes sense without the rest of the video.** Not "as I said earlier" or "this one".
- **Opens strong.** Its first sentence is a claim, a question or a surprising fact. Start on that sentence, not before it.
- **Has a payoff**: a tip, an answer, a punchline or a clear takeaway. End right after it.
- Doesn't overlap another Short.

Start and end on clip boundaries (copy the clips' exact `start` and `end` from `cuts.json`, not the rounded times in the list). A Short can span several neighbouring clips.

Write `projects/<p>/shorts.json`:
```json
{
  "shorts": [
    { "id": "s1", "start": 12.4, "end": 48.9, "hook": "I suck at video editing", "why": "opens with a confession, ends with the goal", "focus_x": 50 }
  ]
}
```
- `hook`: optional text shown in the first 3 seconds (≤ 6 words). Leave it out if the first line is already the hook.
- `focus_x`: only for landscape sources, where the Short is a centre crop. Use 0 = left edge, 100 = right edge. If the speaker sits off-centre, take a frame (`ffmpeg -ss <t> -i projects/<p>/source.mp4 -frames:v 1 frame.jpg`), look at it, and set this to the speaker's position.

Show the person the list (time range, first line, why) and ask which to make. All is fine.

## 2. Build and check

```bash
node tools/build.mjs <p> --short s1
```
This writes `projects/<p>/shorts/s1.html` (1080×1920) and `shorts/s1.srt`. To review, the HyperFrames Studio preview (see edit-video step 6) lists every composition in the left panel. The person picks `shorts/s1.html` there.

Check the cuts before rendering: `node tools/verify.mjs <p> --short s1 --before-render`.

## 3. Render

```bash
node tools/render.mjs <p> --short s1
```
Output: `output/<p>-short-s1.mp4` (+ `.srt`). Shorts are short, so they render in about a minute each. Run several one after another, not in parallel.

Then check each one with `node tools/verify.mjs <p> --short s1` and look at its frames: the hook and captions must not cover the face, and the speaker must be in the crop (adjust `focus_x`). See edit-video steps 5 and 7.

Finish with the list of files and each Short's hook or first line, which the person can use as the post caption.
