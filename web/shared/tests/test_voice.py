"""Voice bot: speech to text and text to speech through NJ's own speech server.

    cd web && python3 -m unittest shared/tests/test_voice.py

jenil (2026-12-17): "Can you build voice bot for me as well for this project?"
The voice bot is the same chat with a mic and a speaker (js/voice.js). The
server only turns audio into the question (/api/voice/stt) and the answer into
audio (/api/voice/tts) on a self-hosted OpenAI-compatible speech server
(XRAY_STT_URL / XRAY_TTS_URL). The answer itself still comes from /api/chat or
/api/nj/ask. Browser end-to-end checks: tests/voice-e2e.mjs.
"""
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

WEB = Path(__file__).resolve().parents[2]  # web/
sys.path.insert(0, str(WEB / "shared" / "tests"))
from test_ai_hygiene import free_port  # noqa: E402


def wait_up(url):
    for _ in range(60):
        try:
            urllib.request.urlopen(url, timeout=1)
            return
        except urllib.error.HTTPError:
            return
        except OSError:
            time.sleep(0.1)
    raise RuntimeError("did not start: " + url)


def start_server(env_extra):
    port = free_port()
    env = {**os.environ, "XRAY_LLM_BASE_URL": "", "XRAY_TOP_WARM": "0", "XRAY_LIVE_DATA": "0", "XRAY_CHAT_LOG": "0", "XRAY_MFC_ENV": "off", **env_extra}
    p = subprocess.Popen([sys.executable, str(WEB / "shared" / "tests" / "all_apps.py"), "--port", str(port)], stdin=subprocess.DEVNULL, cwd=WEB, env=env,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    wait_up(f"http://127.0.0.1:{port}/api/health")
    return p, port


def call(port, path, data=None, ctype="application/json", timeout=20):
    req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=data, method="POST" if data is not None else "GET",
                                 headers={"Content-Type": ctype})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.headers.get("Content-Type", ""), r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.headers.get("Content-Type", ""), e.read()


class WithSpeechServer(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.log = tempfile.NamedTemporaryFile("w+", suffix=".jsonl", delete=False).name
        cls.vport = free_port()
        cls.mock = subprocess.Popen([sys.executable, str(WEB / "shared" / "tests" / "mock_voice.py"), str(cls.vport)],
                                    env={**os.environ, "MOCK_LOG": cls.log})
        time.sleep(0.4)
        base = f"http://127.0.0.1:{cls.vport}/v1"
        cls.proc, cls.port = start_server({"XRAY_STT_URL": base, "XRAY_TTS_URL": base, "XRAY_STT_API_KEY": "stt-key",
                                           "XRAY_TTS_VOICE_HI": "hindi-voice", "XRAY_TTS_VOICE": "default-voice",
                                           "XRAY_VOICE_BROWSER_CLOUD": "0"})

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate(); cls.mock.terminate()

    def entries(self):
        with open(self.log, encoding="utf-8") as f:
            return [json.loads(x) for x in f if x.strip()]

    def test_config(self):
        code, _, raw = call(self.port, "/api/voice")
        self.assertEqual(code, 200)
        self.assertEqual(json.loads(raw), {"stt": True, "tts": True, "browserCloud": False, "langs": ["en", "hi", "gu"],
                                           "autoLang": True})

    def test_speech_to_text_detects_the_language(self):
        """jenil 2026-12-21: "in audio user can speak in any language so it should be
        auto detectable". The site's language is not forced on Whisper."""
        code, _, raw = call(self.port, "/api/voice/stt?lang=gu", b"\x1aE\xdf\xa3fake-webm", "audio/webm;codecs=opus")
        self.assertEqual(code, 200, raw)
        self.assertEqual(json.loads(raw), {"text": "What is a SIP?", "lang": "en"})  # trimmed, language from Whisper
        last = self.entries()[-1]
        self.assertNotIn("language", last["fields"])
        self.assertEqual(last["fields"]["response_format"], "verbose_json")
        self.assertEqual(last["fields"]["file"]["type"], "audio/webm")
        self.assertEqual(last["fields"]["file"]["filename"], "question.webm")
        self.assertEqual(last["auth"], "Bearer stt-key")

    def test_empty_audio_is_rejected(self):
        code, _, _ = call(self.port, "/api/voice/stt?lang=en", b"", "audio/webm")
        self.assertEqual(code, 400)

    def test_text_to_speech(self):
        code, ctype, raw = call(self.port, "/api/voice/tts", json.dumps({"text": "SIP का मतलब है  हर महीने निवेश।", "lang": "hi"}).encode())
        self.assertEqual(code, 200)
        self.assertEqual(ctype, "audio/wav")
        self.assertTrue(raw.startswith(b"RIFF"))
        last = self.entries()[-1]
        self.assertEqual(last["voice"], "hindi-voice")
        self.assertEqual(last["input"], "SIP का मतलब है हर महीने निवेश।")
        call(self.port, "/api/voice/tts", json.dumps({"text": "Hello", "lang": "gu"}).encode())
        self.assertEqual(self.entries()[-1]["voice"], "default-voice")

    def test_tts_text_is_capped_and_needs_text(self):
        call(self.port, "/api/voice/tts", json.dumps({"text": "a " * 5000, "lang": "en"}).encode())
        self.assertLessEqual(len(self.entries()[-1]["input"]), 3000)
        code, _, _ = call(self.port, "/api/voice/tts", json.dumps({"text": "  ", "lang": "en"}).encode())
        self.assertEqual(code, 400)

    def test_voice_module_is_not_served(self):
        code, _, _ = call(self.port, "/voice.py")
        self.assertEqual(code, 404)
        code, _, raw = call(self.port, "/js/voice.js")
        self.assertEqual(code, 200)


class FixedLanguage(unittest.TestCase):
    """XRAY_STT_AUTO=0: Whisper is told the site's language, as before."""
    @classmethod
    def setUpClass(cls):
        cls.log = tempfile.NamedTemporaryFile("w+", suffix=".jsonl", delete=False).name
        cls.vport = free_port()
        cls.mock = subprocess.Popen([sys.executable, str(WEB / "shared" / "tests" / "mock_voice.py"), str(cls.vport)],
                                    env={**os.environ, "MOCK_LOG": cls.log})
        time.sleep(0.4)
        base = f"http://127.0.0.1:{cls.vport}/v1"
        cls.proc, cls.port = start_server({"XRAY_STT_URL": base, "XRAY_TTS_URL": base, "XRAY_STT_AUTO": "0"})

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate(); cls.mock.terminate()

    def entries(self):
        with open(self.log, encoding="utf-8") as f:
            return [json.loads(x) for x in f if x.strip()]

    def test_speech_to_text_per_language(self):
        for lang, want in (("en", "What is a SIP?"), ("hi", "SIP क्या है?"), ("gu", "SIP શું છે?")):
            code, _, raw = call(self.port, f"/api/voice/stt?lang={lang}", b"fake", "audio/webm")
            self.assertEqual(code, 200, raw)
            self.assertEqual(json.loads(raw), {"text": want, "lang": lang})
            self.assertEqual(self.entries()[-1]["fields"]["language"], lang)
        self.assertFalse(json.loads(call(self.port, "/api/voice")[2])["autoLang"])

    def test_unknown_language_falls_back_to_english(self):
        call(self.port, "/api/voice/stt?lang=xx", b"abc", "audio/ogg")
        self.assertEqual(self.entries()[-1]["fields"]["language"], "en")


class AutoDetectUnits(unittest.TestCase):
    """voice.transcribe with a fake opener: what language comes back."""
    def run_stt(self, reply, site="en"):
        import importlib
        sys.path[:0] = [str(WEB / "shared" / "server"), str(WEB / "general")]
        os.environ["XRAY_STT_URL"] = "http://stt.invalid/v1"
        voice = importlib.reload(importlib.import_module("voice"))
        sent = {}

        class R:
            def __init__(self, req): sent["body"] = req.data
            def __enter__(self): return self
            def __exit__(self, *a): pass
            def read(self): return json.dumps(reply, ensure_ascii=False).encode()
        try:
            return voice.transcribe(b"audio", "audio/webm", site, opener=lambda req, timeout=0: R(req), auto=True), sent
        finally:
            os.environ.pop("XRAY_STT_URL", None)

    def test_whisper_language_names_and_codes(self):
        self.assertEqual(self.run_stt({"text": "What is SIP", "language": "english"}, "hi")[0], ("What is SIP", "en"))
        self.assertEqual(self.run_stt({"text": "SIP म्हणजे काय आहे", "language": "mr"})[0][1], "mr")  # Marathi kept
        self.assertEqual(self.run_stt({"text": "எஸ்ஐபி என்றால் என்ன", "language": "tamil"})[0][1], "ta")

    def test_script_beats_a_wrong_label(self):
        # Whisper often labels Hindi "ur" while it writes Devanagari.
        self.assertEqual(self.run_stt({"text": "SIP क्या होता है", "language": "ur"})[0][1], "hi")
        self.assertEqual(self.run_stt({"text": "SIP શું છે ભાઈ", "language": "hi"})[0][1], "gu")

    def test_no_label_falls_back_to_script_then_english(self):
        self.assertEqual(self.run_stt({"text": "SIP क्या है"}, "gu")[0][1], "hi")
        self.assertEqual(self.run_stt({"text": "what is sip"}, "gu")[0][1], "en")
        (_, _), sent = self.run_stt({"text": "x"})
        self.assertNotIn(b'name="language"', sent["body"])


class NoSpeechServer(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.proc, cls.port = start_server({"XRAY_STT_URL": "", "XRAY_TTS_URL": ""})

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()

    def test_config_says_browser(self):
        _, _, raw = call(self.port, "/api/voice")
        self.assertEqual(json.loads(raw), {"stt": False, "tts": False, "browserCloud": True, "langs": ["en", "hi", "gu"],
                                           "autoLang": False})

    def test_endpoints_say_not_set_up(self):
        self.assertEqual(call(self.port, "/api/voice/stt?lang=en", b"abc", "audio/webm")[0], 503)
        self.assertEqual(call(self.port, "/api/voice/tts", b'{"text":"hi"}')[0], 503)


class SpeechServerDown(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.vport = free_port()
        cls.mock = subprocess.Popen([sys.executable, str(WEB / "shared" / "tests" / "mock_voice.py"), str(cls.vport), "error"])
        time.sleep(0.4)
        dead = f"http://127.0.0.1:{free_port()}/v1"
        cls.proc, cls.port = start_server({"XRAY_STT_URL": f"http://127.0.0.1:{cls.vport}/v1", "XRAY_TTS_URL": dead})

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate(); cls.mock.terminate()

    def test_errors_are_502_with_a_plain_reason(self):
        code, _, raw = call(self.port, "/api/voice/stt?lang=en", b"abc", "audio/webm")
        self.assertEqual(code, 502)
        self.assertIn("Speech server error 500", json.loads(raw)["error"])
        code, _, raw = call(self.port, "/api/voice/tts", b'{"text":"hello"}')
        self.assertEqual(code, 502)
        self.assertIn("not reachable", json.loads(raw)["error"])


if __name__ == "__main__":
    unittest.main()


def test_env_file_is_read_before_the_modules_that_use_it():
    """voice.py, websearch.py, chatlog.py and marketdata.py read their settings
    when imported, so server.py must load web/.env before importing them
    (before 2026-12-21 XRAY_STT_URL / XRAY_TTS_URL in .env were ignored)."""
    src = (Path(__file__).resolve().parents[1] / "server" / "server.py").read_text(encoding="utf-8")
    at = src.index('load_env(ROOT / ".env")')
    for mod in ("voice", "websearch", "chatlog", "marketdata", "ctxbudget"):
        assert src.index(f"\nimport {mod}") > at, mod
