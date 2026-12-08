# NJ WealthGenix — presentation video

Remotion project that renders the full-feature pitch video (about 5:54) for NJ leadership. Finished renders are in [renders/](renders/). See [STORYBOARD.md](STORYBOARD.md) for the scene-by-scene script.

```bash
npm install
# voiceover (offline Kokoro TTS; model files from github.com/thewh1teagle/kokoro-onnx releases)
pip install kokoro-onnx soundfile && python3 scripts/make_vo.py --models /path/to/kokoro
npx remotion studio src/index.ts                       # preview
npx remotion render src/index.ts XRayPitch out/xray-pitch.mp4
npx remotion render src/index.ts XRayPitch out/xray-pitch-nobgm.mp4 --props=props-nobgm.json
# delivery encode + loudness normalisation (-16 LUFS)
ffmpeg -i out/xray-pitch.mp4 -c:v libx264 -crf 21 -preset slow -pix_fmt yuv420p -af loudnorm=I=-16:TP=-1.5 -c:a aac -b:a 192k ../artifacts/8_december/nj-wealthgenix-pitch-full.mp4
```

Renders: the current full cut is in `../artifacts/<date>/` (e.g. `artifacts/8_december/nj-wealthgenix-pitch-full.mp4` and `-no-music`). `renders/nj-wealth-xray-pitch.mp4` is the earlier 3:18 short cut under the old name.

- Edit narration in `scripts/script.json` (one phrase per entry), then re-run `make_vo.py`; scene lengths and every animation/sound cue retime automatically from `src/vo.json`.
- Design tokens: `src/theme.ts`. Demo data: `src/data.ts`. Sound pin table: `src/sfx.ts`.
- Feature screens for the full cut (CAS upload, AA consent, what-if, Vikram multi-asset, Tax X-Ray, Family X-Ray, Hindi/Gujarati, proof of trust): `node scripts/capture-features.cjs` writes `public/screens2/` (always uses `?demo=1`).
- Upload check screens (rejected document, mixed .zip): `SAMPLES=../website/samples node scripts/capture-upload.cjs`.
- Leadership elements (business lens panel): `node scripts/capture-biz.cjs`.
- Real website screens: run the site (`cd website && python3 server.py`), then `node scripts/capture.cjs` re-captures everything in `public/screens/` (+ `layout.json` element boxes used by the camera moves).
- Fonts: install Sora, Inter and JetBrains Mono system-wide for deterministic renders (bundled web-font fallbacks live in `public/fonts/`).
- Rendering in a sandbox without internet: set `REMOTION_BROWSER` to a local chrome-headless-shell binary.
- Audio: sound effects and music bed from the video-shotcraft asset library (Mixkit-licensed free assets).
