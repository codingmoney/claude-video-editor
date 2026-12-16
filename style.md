# My Editing Style

These are the settings Claude uses every time it edits a video.
Change any value after the colon and save. That's it.
Lines starting with `#` are notes and are ignored.

## Language
language: en                  # language you speak in the video: en, es, fr, de, hi, ar, ...

## Cutting
silence_threshold: 0.6        # cut pauses longer than this many seconds
padding: 0.12                 # seconds of breathing room kept before/after each clip
remove_filler_words: yes      # um, uh, er, ah
remove_retakes: yes           # when you restart a sentence, keep only the last take

## Audio
voice_loudness: -14           # target loudness in LUFS (-14 is YouTube's standard)
noise_reduction: light        # off, light, or strong
music_file: auto              # a file in the music/ folder, "auto" (first file found), or "none"
music_volume: -28             # dB under the voice (more negative = quieter)
music_fade: 2                 # seconds of fade in and fade out

## Captions
captions: yes                 # burn captions into the video
caption_words: 3              # max words on screen at once
caption_font: Inter
caption_size: 72              # px on a 1080-wide video (scaled for other sizes)
caption_color: "#FFFFFF"
caption_highlight: "#FFD60A"  # colour of the word being spoken
caption_outline: "#000000"
caption_position: 0.72        # 0 = top of screen, 1 = bottom

## Output
fps: 30
quality: looks                # draft (fast preview), looks (default), or delivery (best)
export_srt: yes               # also save a .srt subtitle file for YouTube

## Shorts
shorts_count: 3
shorts_min_seconds: 20
shorts_max_seconds: 60

## My rules
# Things Claude should always do in your videos, one per line, starting with "- ".
# Claude offers to add your notes here after an edit. You can add, change or delete lines yourself.
# Example:  - Never zoom in on the first clip.
