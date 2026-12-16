---
name: edit-video
description: Edit a talking-head video end to end: clean the audio, transcribe, cut pauses, filler words and retakes, then a storyboard review where the person comments on clips, then build the edit in HyperFrames with captions, music, zooms and titles, a HyperFrames Studio review, and the final render. Use when the person says "edit my video", "edit this", "make a rough cut", "cut my recording", or drops a video in input/.
---

# Edit a video

The pipeline, in order. ⏸ marks the two places where you stop and wait for the person.

```
1 prep         clean audio + word-level transcript          (tools/prep.mjs)
2 rough cut    pauses + fillers (script), retakes (you)      (tools/cutlist.mjs + your judgement)
3 ⏸ storyboard  person keeps/cuts clips, comments on clips    (tools/storyboard.mjs)
4 apply        you carry out every comment                   (tools/clip.mjs)
5 build+check  HyperFrames composition, then check it yourself (tools/build.mjs, tools/verify.mjs)
6 ⏸ studio     person watches the edit in HyperFrames Studio  (npx hyperframes preview)
7 render+check final MP4 + SRT into output/, checked again   (tools/render.mjs, tools/verify.mjs)
8 learn        offer to turn their notes into rules          (style.md)
```

Why this order: cutting from the transcript is quick, and the storyboard is the easiest place to judge content (what is said), so that comes first. The HyperFrames build is slower and is for judging the look (captions, music, zooms). By then the content is settled, so the Studio review stays short.

All commands run from the repo root. `<p>` is the project name that prep prints (`PROJECT=<p>`).

## 0. Before you start

- Run `node tools/check.mjs`. If it does not print `READY`, use the **setup** skill first.
- Choose the video. If `input/` has one video, use it. If it has several, ask which one (list them). If it is empty, ask the person to drop their video into `input/`.
- Settings come from `style.md`, plus `projects/<p>/style.md` if that exists, which overrides for that video only. Don't change settings unasked.
- Read **My rules** at the bottom of `style.md` (and of the project's `style.md`). They are things this person has already told you once. Follow them in every step. What they ask for now wins over an older rule.

## 1. Prep

```bash
node tools/prep.mjs "input/<file>"
```
This cleans the audio (high-pass, noise reduction, loudness to `voice_loudness`), converts the video to H.264 if needed, and transcribes word by word into `projects/<p>/transcript.json`. Run it in the background if the video is longer than ~10 minutes, and tell the person roughly how long it takes: transcription runs at about 5–10× real time.

## 2. Rough cut

```bash
node tools/cutlist.mjs <p>
```
This splits the talk into clips, one per sentence, and drops pauses longer than `silence_threshold` and filler words (um, uh). A filler is only cut when there is silence on both sides of it; one that runs into the next word stays, because cutting it would clip the words around it. Whisper often leaves fillers out of the transcript altogether, so 0 fillers is normal. If it lists places where sound without words was cut, pass that on when it might be a missed word.

```bash
node tools/repeats.mjs <p>
```
This lists possible stutters, restarted phrases and repeated takes. It only suggests: read each one in context. For a real stutter, run the `drop` command it prints, which cuts just that piece and shows it in the storyboard as its own cut clip. Leave repeats that are there for emphasis ("very, very simple") and lists that share an opening. If `drop` says there is no silence, leave the words in.

**Then do the part only you can do: retakes.** The script misses retakes that were reworded, so read the clip list it prints (or `node tools/clip.mjs <p> list`). When the person restarts a sentence, two or more nearby clips say nearly the same thing. Keep the **last complete** take and mark the earlier ones in `projects/<p>/cuts.json`:
```json
"keep": false, "reason": "retake"
```
Also mark clearly broken clips: a sentence abandoned halfway, "wait, let me do that again", "cut that". Use `"reason": "false start"` or `"mistake"`.
To drop only part of a clip, use `node tools/clip.mjs <p> words <id>` to see the word times, then `node tools/clip.mjs <p> trim <id> <newStart|-> <newEnd|->`.

Be conservative. Never cut content just because it is long or you find it less interesting. The person decides that in the storyboard. Your cuts are only suggestions there, shown with their reason.

Tell the person in 2–3 lines what you found, for example: "12 clips, removed 41 s of pauses, marked 3 retakes."

## 3. ⏸ Storyboard review

Use the **storyboard** skill. In short: start `node tools/storyboard.mjs <p>` **in the background** (Bash `run_in_background`). The page opens in their browser. Tell the person:

> Your storyboard is open at http://localhost:4321. Each card is one clip. Click a picture to play it, switch Keep/Cut, and type a comment on any clip you want changed (for example "cut the first sentence", "zoom in here", "add title: My setup"). Use "Play the edit" to watch it in order. When you're done, click **Finish review**.

Then end your turn. The server exits when they click Finish, and you are notified then. Don't poll. If they type "done" in chat instead, read `projects/<p>/review.json`; it autosaves, so it has their work even if they didn't click Finish.

## 4. Apply the review

```bash
node tools/clip.mjs <p> apply-review
```
This copies Keep/Cut into `cuts.json` and prints every comment. Carry out **each** comment. Common ones:

| Comment says | Do |
|---|---|
| cut / remove this | `keep: false` |
| keep this, restore it | `keep: true` |
| cut the first sentence / start at "word" / drop the end | `clip.mjs words <id>`, then `clip.mjs trim <id> …` |
| zoom in, punch in, closer | `"zoom": 1.2` (range 1.1–1.3) on the clip. For part of a clip: `clip.mjs split <id> <sec>` at the word, then zoom the right part |
| add text / title / label "X" | `"title": "X"` (shows for the first 3 s of the clip) |
| cut these words in the middle | `clip.mjs words <id>`, then `clip.mjs drop <id> <from> <to> viewer` |
| tighter, too slow, faster | trim the clip edges to the first and last word (`words`, then `trim`) |
| move this after clip N | move the clip's object in the `clips` array: the order of the array is the order of the edit |
| music, captions, loudness, for this video | write the key into `projects/<p>/style.md` (only the keys that change), e.g. `music_volume: -32` |
| b-roll, image, animated graphic, lower third, anything visual and custom | build it with the HyperFrames skills (`/hyperframes`) as HTML in `projects/<p>/extras.html` and GSAP code in `projects/<p>/extras.js` (it can use `tl`). `build.mjs` includes both. Never hand-edit `index.html`: it is regenerated on every build |

If a comment is unclear, ask one short question rather than guessing. The general note at the bottom of the storyboard applies to the whole video.

## 5. Build

```bash
node tools/build.mjs <p>
```
This writes `projects/<p>/index.html` (HyperFrames) and `captions.srt`, then lints. Fix any lint **error** before continuing. The "timeline_track_too_dense" warning is expected and harmless.

**Check it before you show it.**
```bash
node tools/verify.mjs <p> --before-render
```
It checks that every cut lands in silence and that no long pauses are left, and takes frames of the opening and just after each cut (at most 20). Fix every ✗ and rebuild. Then open the contact sheets it names and look for:
- a caption or title over the mouth, chin or eyes, above all in the first frames → move it with `caption_position` in `projects/<p>/style.md`, or shorten the title
- a caption that can't be read against what is behind it → change `caption_color` or `caption_outline`
- a head cropped by a zoom → lower the zoom
- an empty or black frame, or text running off the edge

If a cut was something the person asked for and can't be made clean, keep it and tell them. Don't go round more than three times: show them what is left.

## 6. ⏸ HyperFrames Studio review

```bash
cd projects/<p> && npx hyperframes preview --background --no-open
```
Read the `studioUrl` from `npx hyperframes preview --status --json` (run inside `projects/<p>`), open it for the person (macOS `open <url>`, Windows `start <url>`, Linux `xdg-open <url>`), and tell them:

> The edit is open in HyperFrames Studio. Press play to watch it with captions and music. To change something, **click the clip in the timeline** and tell me here, e.g. "this one: cut the last word" or "captions are too big". Say **"looks good"** when you're happy.

When they say "this one" or "the selected clip", run `npx hyperframes preview --selection --json` in `projects/<p>`. `selection.target.id` is `v-<clipId>` for a video clip, `cap-…` for a caption, `t-<clipId>` for a title. Make the change in `cuts.json` or style, re-run `node tools/build.mjs <p>`, and Studio reloads by itself.

If they edited directly in Studio (dragging clips), those changes are in `index.html` and the next build would overwrite them. Ask before rebuilding, and copy their change into `cuts.json` first.

For deeper content changes ("let me see all the clips again"), you can rerun the storyboard (step 3). It keeps their earlier comments.

## 7. Render

```bash
node tools/render.mjs <p>
```
Rendering runs at about 1–2× real time at the default quality (a 10-minute video takes about 10–20 minutes). For anything over ~2 minutes, run it in the background and say how long it will take. `--draft` is much faster, for a quick check.

**Check the finished file** before you say it's done (add `--short <id>` for a Short):
```bash
node tools/verify.mjs <p>
```
It measures loudness, looks for black frames, checks the length, listens to the finished video again to find missing words, and saves a sheet of frames to look at. If loudness is off, run the `--fix-loudness` command it prints. A word listed as not heard can be a spelling difference ("10" and "ten"), so compare before changing anything. Report honestly: say what you checked, and anything you could not fix. You can't hear the video, so don't claim it sounds good.

Afterwards: `cd projects/<p> && npx hyperframes preview --stop`.

Finish with a short summary: original length → final length, what was cut, and the files in `output/` (`<p>.mp4`, and `<p>.srt` to upload to YouTube as subtitles). Then offer Shorts: "Want me to find the best moments for Shorts?" (the **shorts** skill).

## 8. Learn from their notes

Look back at the changes they asked for, in the storyboard, in Studio and in chat. Pick the ones that would apply to their next video too. "Captions are too low" does; "cut the part about my dog" doesn't. If there are any, ask once, listing them in plain words:

> You asked for bigger captions and slower cuts. Want me to remember these for every video?

Only if they say yes, save each one in the first place that fits:
1. **A setting exists for it** → change that value in the main `style.md` (and remove it from `projects/<p>/style.md`).
2. **It's a preference or a judgement** → add one line under **My rules** in `style.md`, starting with `- `, e.g. `- Never zoom in on the first clip.` Write what to do, not the story behind it. If an older rule says the opposite, replace it.
3. **The steps themselves should change** → edit the skill. Show them the change first.

Tell them what you saved and where. If they say no, don't ask again about the same note. If they say "always do this" or "never do that" at any point, save it straight away without asking.

## Rules
- Never modify or delete the person's original in `input/`.
- `cuts.json` is the single source of truth for the edit. `index.html` is generated from it.
- Times in `cuts.json` are seconds in `projects/<p>/source.mp4`, which has the same timing as the original.
- Keep the person informed with one line per step. They are likely watching, maybe recording a tutorial.
