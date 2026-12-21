"""Voice for the three chats (General, E-Wealth client, Partner copilot).

The voice bot is the same chat with a microphone and a speaker: what the
visitor says becomes the question, the question goes through the normal
model-first chat (/api/chat or /api/nj/ask), and the answer is read out.
There is no separate answerer here.

Speech is handled by NJ's own servers when they are set up, so audio and
answers stay inside NJ:

    XRAY_STT_URL   OpenAI-compatible speech-to-text server, e.g. a self-hosted
                   faster-whisper / whisper.cpp / Speaches server
                   (POST {url}/audio/transcriptions, multipart "file").
    XRAY_TTS_URL   OpenAI-compatible text-to-speech server, e.g. a self-hosted
                   Kokoro-FastAPI / Piper / openedai-speech server
                   (POST {url}/audio/speech, JSON {model, input, voice}).

Without them the browser does it (js/voice.js): listening uses the browser's
on-device recognition when it has one, else the browser's own speech service
(Chrome sends that audio to Google; only the spoken question, never a
portfolio). Answers are read only by voices that run on the device; a cloud
browser voice would send the answer text (which can hold portfolio figures)
out, so those are never used. XRAY_VOICE_BROWSER_CLOUD=0 turns the browser's
cloud listening off too (strict on-prem).

Standard library only, like server.py.
"""
import json
import os
import re
import urllib.error
import urllib.request
import uuid

STT_URL = os.environ.get("XRAY_STT_URL", "").strip().rstrip("/")
STT_KEY = os.environ.get("XRAY_STT_API_KEY", "")
STT_MODEL = os.environ.get("XRAY_STT_MODEL", "whisper-1").strip() or "whisper-1"
TTS_URL = os.environ.get("XRAY_TTS_URL", "").strip().rstrip("/")
TTS_KEY = os.environ.get("XRAY_TTS_API_KEY", "")
TTS_MODEL = os.environ.get("XRAY_TTS_MODEL", "tts-1").strip() or "tts-1"
TTS_FORMAT = os.environ.get("XRAY_TTS_FORMAT", "mp3").strip() or "mp3"
TIMEOUT = float(os.environ.get("XRAY_VOICE_TIMEOUT", "30"))
BROWSER_CLOUD = os.environ.get("XRAY_VOICE_BROWSER_CLOUD", "1").strip().lower() not in ("0", "off", "false", "no")
MAX_AUDIO = 10 * 1024 * 1024  # ~ several minutes of opus; a question is a few seconds
MAX_TEXT = 3000
LANGS = ("en", "hi", "gu")
AUDIO_TYPES = {"mp3": "audio/mpeg", "wav": "audio/wav", "opus": "audio/ogg", "ogg": "audio/ogg", "aac": "audio/aac", "flac": "audio/flac"}


def tts_voice(lang):
    """Voice name for a language: XRAY_TTS_VOICE_HI etc., else XRAY_TTS_VOICE."""
    return (os.environ.get("XRAY_TTS_VOICE_" + lang.upper(), "").strip()
            or os.environ.get("XRAY_TTS_VOICE", "").strip() or "alloy")


def config():
    """What the page may use (GET /api/voice)."""
    return {"stt": bool(STT_URL), "tts": bool(TTS_URL), "browserCloud": BROWSER_CLOUD, "langs": list(LANGS)}


# Whisper's "prompt": words it should expect. Without it, Hindi "म्यूचुअल फंड"
# came back as "मियूचूल फण्ड" and "डेट फंड" as "DET FUND" (2026-12-21 voice
# test), and the model then repeated the misheard words in its answer.
# XRAY_STT_PROMPT_EN / _HI / _GU replace these.
STT_PROMPT = {
    "en": "WealthGenix investing questions: mutual fund, SIP, lumpsum, NAV, ELSS, debt fund, index fund, Nifty 50, "
          "Sensex, expense ratio, LTCG, STCG, NJ partner, E-Wealth, portfolio, lakh, crore, rupees.",
    "hi": "म्यूचुअल फंड, एसआईपी (SIP), डेट फंड, इक्विटी फंड, इंडेक्स फंड, एफडी (FD), एनएवी (NAV), ईएलएसएस (ELSS), "
          "पोर्टफोलियो, निवेश, रिटर्न, टैक्स, लाख, करोड़, रुपये, NJ पार्टनर।",
    "gu": "મ્યુચ્યુઅલ ફંડ, એસઆઈપી (SIP), ડેટ ફંડ, ઇક્વિટી ફંડ, ઇન્ડેક્સ ફંડ, એફડી (FD), એનએવી (NAV), પોર્ટફોલિયો, "
          "રોકાણ, રિટર્ન, ટેક્સ, લાખ, કરોડ, રૂપિયા, NJ પાર્ટનર.",
}


def stt_prompt(lang):
    return os.environ.get("XRAY_STT_PROMPT_" + lang.upper(), "").strip() or STT_PROMPT.get(lang, "")


def _lang(lang):
    lang = str(lang or "en").lower()[:2]
    return lang if lang in LANGS else "en"


def _endpoint(base, tail):
    """Accept either the server root (…/v1) or the full endpoint URL."""
    return base if base.endswith(tail) else base + tail


def _ext(ctype):
    ctype = (ctype or "").lower()
    for k, v in (("webm", "webm"), ("ogg", "ogg"), ("wav", "wav"), ("mpeg", "mp3"), ("mp4", "m4a"), ("aac", "aac"), ("flac", "flac")):
        if k in ctype:
            return v
    return "webm"


class VoiceError(Exception):
    def __init__(self, message, status=502):
        super().__init__(message)
        self.status = status


def transcribe(audio: bytes, ctype: str, lang: str, opener=None) -> str:
    """Spoken question -> text, on NJ's own speech server."""
    if not STT_URL:
        raise VoiceError("No speech-to-text server set up (XRAY_STT_URL).", 503)
    if not audio:
        raise VoiceError("No audio received.", 400)
    if len(audio) > MAX_AUDIO:
        raise VoiceError("Recording too long.", 413)
    boundary = "----wg" + uuid.uuid4().hex
    parts = []

    def field(name, value):
        parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode())
    field("model", STT_MODEL)
    field("language", _lang(lang))
    field("response_format", "json")
    field("temperature", "0")
    if stt_prompt(_lang(lang)):
        field("prompt", stt_prompt(_lang(lang)))
    parts.append((f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="question.{_ext(ctype)}"\r\n'
                  f'Content-Type: {(ctype or "audio/webm").split(";")[0]}\r\n\r\n').encode() + audio + b"\r\n")
    parts.append(f"--{boundary}--\r\n".encode())
    req = urllib.request.Request(_endpoint(STT_URL, "/audio/transcriptions"), data=b"".join(parts), method="POST",
                                 headers={"Content-Type": "multipart/form-data; boundary=" + boundary,
                                          **({"Authorization": "Bearer " + STT_KEY} if STT_KEY else {})})
    try:
        with (opener or urllib.request.urlopen)(req, timeout=TIMEOUT) as r:
            raw = r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        raise VoiceError(f"Speech server error {e.code}")
    except Exception as e:  # unreachable, timeout
        raise VoiceError(f"Speech server not reachable ({type(e).__name__})")
    try:
        text = json.loads(raw).get("text", "")
    except (ValueError, AttributeError):
        text = raw  # response_format text
    return re.sub(r"\s+", " ", str(text or "")).strip()[:500]


def synthesize(text: str, lang: str, opener=None):
    """Answer text -> (audio bytes, content type), on NJ's own speech server."""
    if not TTS_URL:
        raise VoiceError("No text-to-speech server set up (XRAY_TTS_URL).", 503)
    text = re.sub(r"\s+", " ", str(text or "")).strip()[:MAX_TEXT]
    if not text:
        raise VoiceError("Nothing to read.", 400)
    body = {"model": TTS_MODEL, "input": text, "voice": tts_voice(_lang(lang)), "response_format": TTS_FORMAT}
    req = urllib.request.Request(_endpoint(TTS_URL, "/audio/speech"), data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json",
                                          **({"Authorization": "Bearer " + TTS_KEY} if TTS_KEY else {})})
    try:
        with (opener or urllib.request.urlopen)(req, timeout=TIMEOUT) as r:
            audio = r.read()
            ctype = r.headers.get("Content-Type") or ""
    except urllib.error.HTTPError as e:
        raise VoiceError(f"Speech server error {e.code}")
    except Exception as e:
        raise VoiceError(f"Speech server not reachable ({type(e).__name__})")
    if not audio:
        raise VoiceError("Speech server sent no audio.")
    if not ctype.startswith("audio/"):
        ctype = AUDIO_TYPES.get(TTS_FORMAT, "audio/mpeg")
    return audio, ctype


def describe():
    """One line for the server's start-up banner."""
    stt = "NJ speech server" if STT_URL else ("browser (on-device if it can, else the browser's speech service)" if BROWSER_CLOUD else "browser on-device only")
    tts = "NJ speech server" if TTS_URL else "browser voices that run on the device only"
    return f"listening: {stt}; speaking: {tts}"
