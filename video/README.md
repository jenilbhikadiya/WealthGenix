# NJ Wealth X-Ray — presentation video

Remotion project that renders the ~3 minute pitch video for NJ leadership. Finished renders are in [renders/](renders/). See [STORYBOARD.md](STORYBOARD.md) for the scene-by-scene script.

```bash
npm install
# voiceover (offline Kokoro TTS; model files from github.com/thewh1teagle/kokoro-onnx releases)
pip install kokoro-onnx soundfile && python3 scripts/make_vo.py --models /path/to/kokoro
npx remotion studio src/index.ts                       # preview
npx remotion render src/index.ts XRayPitch out/xray-pitch.mp4
npx remotion render src/index.ts XRayPitch out/xray-pitch-nobgm.mp4 --props=props-nobgm.json
# delivery encode + loudness normalisation (-16 LUFS)
ffmpeg -i out/xray-pitch.mp4 -c:v libx264 -crf 21 -preset slow -pix_fmt yuv420p -af loudnorm=I=-16:TP=-1.5 -c:a aac -b:a 192k renders/nj-wealth-xray-pitch.mp4
```

- Edit narration in `scripts/script.json` (one phrase per entry), then re-run `make_vo.py`; scene lengths and every animation/sound cue retime automatically from `src/vo.json`.
- Design tokens: `src/theme.ts`. Demo data: `src/data.ts`. Sound pin table: `src/sfx.ts`.
- Leadership elements (business lens panel): `node scripts/capture-biz.cjs`.
- Real website screens: run the site (`cd website && python3 server.py`), then `node scripts/capture.cjs` re-captures everything in `public/screens/` (+ `layout.json` element boxes used by the camera moves).
- Fonts: install Sora, Inter and JetBrains Mono system-wide for deterministic renders (bundled web-font fallbacks live in `public/fonts/`).
- Rendering in a sandbox without internet: set `REMOTION_BROWSER` to a local chrome-headless-shell binary.
- Audio: sound effects and music bed from the video-shotcraft asset library (Mixkit-licensed free assets).
