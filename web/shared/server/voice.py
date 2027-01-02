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
    return {"stt": bool(STT_URL), "tts": bool(TTS_URL), "browserCloud": BROWSER_CLOUD, "langs": list(LANGS),
            "autoLang": bool(STT_URL) and AUTO}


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


# Spoken-language auto-detect (default on): the visitor may speak any language,
# whatever language the site is in. Whisper detects it from the audio itself;
# XRAY_STT_AUTO=0 goes back to "the site's language only".
AUTO = os.environ.get("XRAY_STT_AUTO", "1").strip().lower() not in ("0", "off", "false", "no")
# Whisper's language names (verbose_json gives "hindi" on OpenAI, "hi" on others) -> codes.
WHISPER_CODES = {
    "english": "en", "hindi": "hi", "gujarati": "gu", "marathi": "mr", "tamil": "ta", "telugu": "te", "kannada": "kn",
    "malayalam": "ml", "bengali": "bn", "punjabi": "pa", "urdu": "ur", "odia": "or", "oriya": "or", "assamese": "as",
    "nepali": "ne", "sindhi": "sd", "sanskrit": "sa", "arabic": "ar", "spanish": "es", "french": "fr", "german": "de",
    "chinese": "zh", "japanese": "ja", "russian": "ru", "portuguese": "pt", "italian": "it", "korean": "ko",
}
SCRIPTS = [("gu", r"[\u0A80-\u0AFF]"), ("hi", r"[\u0900-\u097F]"), ("bn", r"[\u0980-\u09FF]"), ("pa", r"[\u0A00-\u0A7F]"),
           ("or", r"[\u0B00-\u0B7F]"), ("ta", r"[\u0B80-\u0BFF]"), ("te", r"[\u0C00-\u0C7F]"), ("kn", r"[\u0C80-\u0CFF]"),
           ("ml", r"[\u0D00-\u0D7F]"), ("ur", r"[\u0600-\u06FF]")]


# Languages that share a script with the one SCRIPTS names (Marathi in Devanagari, Assamese in Bengali script...).
SAME_SCRIPT = {"hi": ("mr", "ne", "sa"), "bn": ("as",), "ur": ("ar", "sd")}


def lang_code(name) -> str:
    """'hindi' / 'hi' / 'Hindi' -> 'hi'; '' if unknown."""
    n = str(name or "").strip().lower()
    if n in WHISPER_CODES:
        return WHISPER_CODES[n]
    return n[:2] if re.fullmatch(r"[a-z]{2}(-[a-z]{2})?", n) else ""


def script_lang(text) -> str:
    """The language a transcript's script points to ('' for Latin text)."""
    for code, rx in SCRIPTS:
        if len(re.findall(rx, text or "")) >= 3:
            return code
    return ""


def transcribe(audio: bytes, ctype: str, lang: str, opener=None, auto=None):
    """Spoken question -> (text, language code), on NJ's own speech server.
    With auto-detect, Whisper picks the language from the audio (the visitor
    may speak any language); `lang` (the site's language) only chooses the
    vocabulary hint. The code comes from the server's answer, else from the
    transcript's script, else it is the site's language."""
    auto = AUTO if auto is None else auto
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
    if not auto:
        field("language", _lang(lang))
    field("response_format", "verbose_json" if auto else "json")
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
    detected = ""
    try:
        data = json.loads(raw)
        text = data.get("text", "")
        detected = lang_code(data.get("language"))
    except (ValueError, AttributeError):
        text = raw  # response_format text
    text = re.sub(r"\s+", " ", str(text or "")).strip()[:500]
    if not auto:
        return text, _lang(lang)
    by_script = script_lang(text)
    # Whisper often labels Hindi speech "ur" while writing Devanagari: the script wins for Indic scripts.
    if by_script and by_script != detected and detected not in SAME_SCRIPT.get(by_script, ()):
        detected = by_script
    return text, detected or ("en" if re.search(r"[a-z]", text, re.I) else _lang(lang))


def synthesize(text: str, lang: str, opener=None):
    """Answer text -> (audio bytes, content type), on NJ's own speech server."""
    if not TTS_URL:
        raise VoiceError("No text-to-speech server set up (XRAY_TTS_URL).", 503)
    text = re.sub(r"\s+", " ", str(text or "")).strip()[:MAX_TEXT]
    if not text:
        raise VoiceError("Nothing to read.", 400)
    code = lang_code(lang) or "en"
    if code not in LANGS and not os.environ.get("XRAY_TTS_VOICE_" + code.upper(), "").strip():
        # A language the visitor spoke that has no voice set up: an English voice
        # would garble it, so the answer stays on screen only.
        raise VoiceError(f"No voice set up for language '{code}' (XRAY_TTS_VOICE_{code.upper()}).", 404)
    body = {"model": TTS_MODEL, "input": text, "voice": tts_voice(code), "response_format": TTS_FORMAT}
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
