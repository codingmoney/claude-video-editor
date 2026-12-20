# Claude Video Editor

**Edit your videos by chatting with Claude.** Drop in a raw recording, and Claude:

- 🎧 cleans up your audio (noise reduction + YouTube loudness)
- ✂️ cuts the long pauses, filler words, stutters and retakes, without clipping your words
- 🗂️ shows you a **storyboard** where you comment directly on any clip that needs a change
- 💬 adds word-by-word captions, music, zooms and titles
- 🔍 checks its own work before you see it: cuts, captions, missing words and loudness
- 🎬 opens the edit in **HyperFrames Studio** for a final watch
- 📱 renders the final video, a subtitle file for YouTube, and vertical Shorts
- 🧠 remembers your notes, so you don't have to repeat them on the next video

Made by **Coding Money**: [YouTube](https://youtube.com/@codingmoney) · [codingmoney.com](https://www.codingmoney.com)

[![Watch: How to Edit Videos with Claude AI in 3 Steps](https://img.youtube.com/vi/-nw0Bbr5E10/maxresdefault.jpg)](https://youtu.be/-nw0Bbr5E10)

▶️ **Watch the 8-min tutorial:** [How to Edit Videos with Claude AI in 3 Steps](https://youtu.be/-nw0Bbr5E10)

---

## Quick start

You need [Claude Code](https://claude.com/claude-code).

**1. Get this folder**
```bash
git clone https://github.com/codingmoney/claude-video-editor.git
cd claude-video-editor
claude
```

**2. Set up.** Type this to Claude:
> set me up

Claude installs everything it needs (Node.js, FFmpeg, HyperFrames) and runs a one-minute test.

**3. Edit.** Put your video in the `input/` folder (and a music track in `music/` if you want one), then type:
> edit my video

Claude does the rough cut, then opens the storyboard for you to review. When you finish, it builds the edit and opens it in HyperFrames Studio. Say "looks good" and your video lands in `output/`.

---

## Make it yours

Open **`style.md`** and change any value: pause length, music volume, caption colour and size, how many Shorts. Or just tell Claude: *"make the captions yellow and one word at a time."*

After an edit, Claude offers to remember your notes for next time. They're saved under **My rules** at the bottom of `style.md`, where you can change or delete them.

Want a setting for one video only? Ask Claude to put it in that video's own `style.md`.

Want to change *how* Claude edits? The instructions live in `.claude/skills/`. Each skill is a plain-English `SKILL.md` file you (or Claude) can edit:

| Skill | What it does |
|---|---|
| `setup` | installs and tests the tools |
| `edit-video` | the full editing pipeline |
| `storyboard` | the clip-by-clip review page |
| `captions` | caption look, fixes, SRT subtitles |
| `shorts` | finds the best moments and makes 9:16 Shorts |

## What's in the folder

```
input/      your raw videos (never changed)
music/      background music (use tracks you have the rights to)
output/     finished videos, subtitles and Shorts
projects/   Claude's working files, one folder per video
style.md    your editing settings
tools/      the small scripts Claude runs
```

## Good to know

- **Everything runs on your computer.** Your videos are never uploaded.
- **Speed:** transcription runs at about 5–10× real time. The final render takes about 1–2× the video's length.
- **Best for** talking-head videos: tutorials, vlogs, courses, podcasts on camera.
- **Works on** macOS, Windows and Linux.
- Built on [HyperFrames](https://github.com/heygen-com/hyperframes) (open source, by HeyGen) and [FFmpeg](https://ffmpeg.org).

## License

MIT
