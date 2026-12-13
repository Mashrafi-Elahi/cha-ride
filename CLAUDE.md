# Notes for AI agents working on Cha Ride

- Edit `src/` (modules concatenated in filename order), then `python3 tools/build.py` → `dist/cha-ride.html` (standalone) + `dist/pwa/`. Never edit `dist/`.
- Code style trap: many lines are long one-liners. Never put a `//` comment in the middle of a line or inside a GLSL string; use `/* */`.
- The sound synth (`synth()` in `src/85_audio.js`) runs in a Web Worker: it may only use its own helpers and `Math.*` (no `PI`, `TAU` from outside, no DOM).

## Seeing
- `node tools/shoot.mjs dist/cha-ride.html <outdir> <t1,t2,...> [--w 1280 --h 720]` renders exact film frames (JPEG). `--mobile --mem 3 --cpu 4` emulates a phone; `--live ms --eval JS` drives the live player.
- Close-up from any camera: `--eval` returning `Main.R.domElement.toDataURL('image/jpeg')` after `await __renderFrame(t*60)`, moving `Main.cam` and calling `Post.render(Main.scene, Main.cam, {focus: d})` → saved as `<outdir>/eval.jpg`.

## Hearing (models cannot listen; look instead)
- `tools/hear.sh <any audio file>` → text (duration, peak/RMS dBFS, LUFS, per-second loudness) + `<file>.png` labelled spectrogram (time across, log Hz up the side, brighter = louder) + `<file>.wave.png`. Needs only ffmpeg.
- `node tools/listen.mjs [outdir] [names]` exports this film's sounds (every one-shot in the bank, plus `full` = the whole ambience track) as WAV and runs hear.sh on each; read `report.txt` and the PNGs.
- MCP: `tools/audio-mcp.mjs` (stdio, no deps) exposes tool `hear {path}` returning the same text + images. Registered for Claude Code in `.mcp.json`.
- What to look for: a voice/animal call should show harmonics (stacked lines) that glide smoothly; sudden vertical edges = clicks or jumps; even, regularly spaced blobs = mechanical repetition; a crowd should be a dense smear 200–3000 Hz with no steady pitch lines; crickets are short repeating ticks at 4–5 kHz. Numbers alone never prove it sounds natural: ask the human to listen.
