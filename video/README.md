# NJ Wealth X-Ray — presentation video

Remotion project that renders the ~3 minute hackathon demo video. See [STORYBOARD.md](STORYBOARD.md) for the scene-by-scene script.

```bash
npm install
# voiceover (offline Kokoro TTS; model files from github.com/thewh1teagle/kokoro-onnx releases)
pip install kokoro-onnx soundfile && python3 scripts/make_vo.py --models /path/to/kokoro
npx remotion studio src/index.ts                       # preview
npx remotion render src/index.ts XRayPitch out/xray-pitch.mp4
npx remotion render src/index.ts XRayPitch out/xray-pitch-nobgm.mp4 --props='{"bgm":false}'
```

- Edit narration in `scripts/script.json` (one phrase per entry), then re-run `make_vo.py`; scene lengths and every animation/sound cue retime automatically from `src/vo.json`.
- Design tokens: `src/theme.ts`. Demo data: `src/data.ts`. Sound pin table: `src/sfx.ts`.
- Real website screenshots: drop PNGs into `public/screens/` and register them in `src/screens.ts`.
- Audio: sound effects and music bed from the video-shotcraft asset library (Mixkit-licensed free assets).
