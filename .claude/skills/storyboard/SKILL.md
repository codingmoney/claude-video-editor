---
name: storyboard
description: Open the storyboard review page for a video project, where every clip is a card (thumbnail, transcript, Keep/Cut, comment box) and the person comments directly on the clips that need changes. Use during edit-video step 3, or when the person asks to "see the storyboard", "review the clips", "open the review page again", or "I want to comment on the clips".
---

# Storyboard review

The storyboard turns the rough cut into a grid of cards, one per clip (about one sentence each). Each card has:
- a thumbnail: click it to play just that clip
- the words spoken in the clip
- **Keep / Cut**: your suggested cuts (retakes and so on) start as Cut, with the reason shown
- a **comment box**, which you read and act on

At the top: the clip count, the edit length (updates live), **Play the edit** (plays every kept clip in order) and **Finish review**. At the bottom: a box for notes on the whole video.

## Run it

`projects/<p>/cuts.json` must exist (edit-video steps 1–2).

```bash
node tools/storyboard.mjs <p>
```
Always run it with Bash `run_in_background: true`. It is a small local server (port 4321, or the next free port) that opens the page in the person's default browser. Options: `--port <n>`, `--no-open`.

It autosaves every change to `projects/<p>/review.json`. When the person clicks **Finish review**, it saves with `"done": true` and the server exits, which wakes you. Don't poll and don't sleep. End your turn after giving the person the link and instructions.

If you need the exact URL, the background task's output has a line `Storyboard is open at http://localhost:<port>`.

## After the review

```bash
node tools/clip.mjs <p> apply-review
```
Then carry out each printed comment, using the table in the **edit-video** skill (step 4).

## Running it again

Reopening is safe. `apply-review` archives each finished review as `review-applied-<n>.json`, so a new round starts from the current `cuts.json` (your changes included) with empty comment boxes. Only thumbnails of clips whose times changed are regenerated. Split clips show up as their own cards (e.g. `c04b`). If the person closed the page without finishing, the unfinished `review.json` is loaded again, so nothing is lost.

## Troubleshooting
- Port in use: it automatically tries the next 10 ports.
- A clip won't play: `source.mp4` must be H.264. `prep.mjs` converts it, so re-run prep with `--force` if the source was replaced.
- The page shows old clips: the server reads `cuts.json` on each page load, so refreshing the page is enough.
