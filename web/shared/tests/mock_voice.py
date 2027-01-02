"""Fake self-hosted speech server (OpenAI-compatible) for testing the voice bot.

    python3 shared/tests/mock_voice.py PORT [MODE]

POST /v1/audio/transcriptions  (multipart: file, model, language?, response_format) -> {"text": ...}
     With response_format=verbose_json also {"language": MOCK_STT_LANG or "english"} (auto-detect).
     The text is the content of MOCK_STT_FILE, else MOCK_STT_TEXT, else a fixed question per language (en/hi/gu).
POST /v1/audio/speech          (JSON: model, input, voice) -> a short WAV tone
MODE: ok | error (every call fails with HTTP 500) | slow (answers after 40 s)
MOCK_TTS_SECONDS: length of the spoken answer (default 3).
MOCK_LOG=file: one JSON line per request (path, fields, voice, input), so a test
can check exactly what left the app for the speech server.
"""
import io, json, math, os, re, struct, sys, time, wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MODE = sys.argv[2] if len(sys.argv) > 2 else os.environ.get("MOCK_MODE", "ok")
LOG = open(os.environ.get("MOCK_LOG") or os.devnull, "a")
QUESTIONS = {"en": "What is a SIP?", "hi": "SIP क्या है?", "gu": "SIP શું છે?"}


def tone(seconds=0.6, rate=16000):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate)
        w.writeframes(b"".join(struct.pack("<h", int(6000 * math.sin(2 * math.pi * 440 * i / rate))) for i in range(int(seconds * rate))))
    return buf.getvalue()


def fields(body, ctype):
    """Text fields and the file size of a multipart body (enough for a test)."""
    b = re.search(r"boundary=(.+)", ctype).group(1).encode()
    out = {}
    for part in body.split(b"--" + b)[1:-1]:
        head, _, data = part.partition(b"\r\n\r\n")
        name = re.search(rb'name="([^"]+)"', head).group(1).decode()
        data = data[:-2]
        if b"filename=" in head:
            out[name] = {"bytes": len(data), "type": re.search(rb"Content-Type: ([^\r\n]+)", head).group(1).decode(),
                         "filename": re.search(rb'filename="([^"]+)"', head).group(1).decode()}
        else:
            out[name] = data.decode("utf-8", "replace")
    return out


class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def send(self, code, raw, ctype):
        self.send_response(code); self.send_header("Content-Type", ctype); self.send_header("Content-Length", str(len(raw)))
        self.end_headers(); self.wfile.write(raw)

    def do_POST(self):
        raw = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        if MODE == "slow":
            time.sleep(40)
        if MODE == "error":
            return self.send(500, b'{"error":"boom"}', "application/json")
        if self.path.endswith("/audio/transcriptions"):
            f = fields(raw, self.headers.get("Content-Type", ""))
            LOG.write(json.dumps({"path": self.path, "fields": f, "auth": self.headers.get("Authorization")}, ensure_ascii=False) + "\n"); LOG.flush()
            file = os.environ.get("MOCK_STT_FILE")  # a test can change the heard question between rounds
            text = (open(file, encoding="utf-8").read().strip() if file and os.path.exists(file) else "") \
                or os.environ.get("MOCK_STT_TEXT") or QUESTIONS.get(f.get("language"), QUESTIONS["en"])
            out = {"text": " " + text + " "}
            if f.get("response_format") == "verbose_json":  # auto-detect: say which language was heard, as Whisper does
                out["language"] = os.environ.get("MOCK_STT_LANG") or f.get("language") or "english"
            return self.send(200, json.dumps(out, ensure_ascii=False).encode(), "application/json")
        if self.path.endswith("/audio/speech"):
            body = json.loads(raw or b"{}")
            LOG.write(json.dumps({"path": self.path, **body}, ensure_ascii=False) + "\n"); LOG.flush()
            return self.send(200, tone(float(os.environ.get("MOCK_TTS_SECONDS") or 3)), "audio/wav")
        self.send(404, b"{}", "application/json")


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
