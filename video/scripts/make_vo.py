"""Generate per-scene voiceover WAVs + cue times with Kokoro (offline TTS).

Each scene's `vo` is a list of phrases. Phrases are synthesised separately and joined
with short pauses so we know exactly when each phrase starts (used to time visuals).

Usage: python3 scripts/make_vo.py [--models DIR] [--only SCENE_ID]
Model files (kokoro-v1.0.onnx, voices-v1.0.bin):
https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0
"""
import argparse, json, os
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ap = argparse.ArgumentParser()
ap.add_argument("--models", default=os.environ.get("KOKORO_DIR", "/tmp/tts"))
ap.add_argument("--only", default=None)
args = ap.parse_args()

script = json.load(open(os.path.join(HERE, "script.json")))
k = Kokoro(os.path.join(args.models, "kokoro-v1.0.onnx"), os.path.join(args.models, "voices-v1.0.bin"))
out_dir = os.path.join(ROOT, "public", "vo"); os.makedirs(out_dir, exist_ok=True)
meta_path = os.path.join(ROOT, "src", "vo.json")
meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}

def trim(a, sr):
    idx = np.where(np.abs(a) > 0.01)[0]
    return a[max(0, idx[0] - int(0.02 * sr)): idx[-1] + int(0.06 * sr)] if len(idx) else a

for s in script["scenes"]:
    if args.only and s["id"] != args.only:
        continue
    parts, cues, t = [], [], 0.0
    sr = 24000
    for i, phrase in enumerate(s["vo"]):
        a, sr = k.create(phrase, voice=s.get("voice", script["voice"]), speed=s.get("speed", script["speed"]), lang="en-us")
        a = trim(a, sr)
        if i:
            # sentence end -> longer pause; comma/list -> short pause
            gap = 0.42 if s["vo"][i - 1].rstrip()[-1] in ".:!?" else 0.12
            parts.append(np.zeros(int(gap * sr), dtype=np.float32)); t += gap
        cues.append(round(t, 3)); parts.append(a.astype(np.float32)); t += len(a) / sr
    audio = np.concatenate(parts)
    audio = audio / (np.max(np.abs(audio)) or 1) * 0.89
    sf.write(os.path.join(out_dir, f"{s['id']}.wav"), audio, sr)
    meta[s["id"]] = {"dur": round(len(audio) / sr, 3), "cues": cues}
    print(s["id"], meta[s["id"]]["dur"], cues)

json.dump(meta, open(meta_path, "w"), indent=2)
print("total", round(sum(m["dur"] for m in meta.values()), 2))
