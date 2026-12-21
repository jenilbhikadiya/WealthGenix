"""Context and token budget for every call to the model.

Every request to the model (chats, tool rounds, report, document check) goes
through server.post_model, which calls fit() here first. fit() makes sure

    prompt tokens + answer tokens + a safety margin  <=  the model's context window

so a long conversation, a big scan or a large tool result can never make the
model server refuse the request ("maximum context length exceeded") or cut the
answer to a few words. What it does, in order, only as far as needed:

  1. Shortens tool results from earlier lookups (the newest stay whole longer).
  2. Shortens earlier answers in the conversation (oldest first).
  3. Drops the oldest conversation turns (a question and its answer together;
     the latest question and everything after it are always kept).
  4. Shortens the tool results of the current question.
  5. Lowers the answer budget (never below a floor), as a last resort.

The window comes from XRAY_LLM_CTX, else from the model server itself (vLLM
reports max_model_len, llama.cpp reports n_ctx), else 32768.

Tokens are counted with the real Qwen tokenizer when XRAY_TOKENIZER is set
(see agentprompt.tokens), else estimated per script: Latin text is about 3.6
characters per token, a digit is one token, Hindi about 1.1 and Gujarati about
0.7 characters per token (measured with the Qwen3 tokenizer). The estimate is kept on
the safe side, and if the server still says the prompt is too long, the
caller retries once with a tighter budget (tighten()).

Standard library only, like server.py.
"""
import json
import os
import re
import threading
import time
import urllib.request

MARGIN_MIN = 256           # tokens kept free on top of the answer budget
ANSWER_FLOOR = 350         # never lower the answer budget below this to make room
TURN_OVERHEAD = 6          # role markers and separators per message (Qwen chat template)
OLD_TOOL_CHARS = 1500      # earlier tool results shrink to this
OLD_ANSWER_CHARS = 700     # earlier answers shrink to this
TAIL_TOOL_CHARS = 4000     # current tool results, last resort
DEFAULT_CTX = 32768

# Characters per Qwen token, measured with the Qwen3 tokenizer (llama.cpp /tokenize)
# on agent.md, the site's Hindi and Gujarati strings and the NJ book JSON.
_DIGIT = re.compile(r"[0-9]")                # Qwen splits numbers into single digits
_DEVA = re.compile(r"[\u0900-\u097F]")      # Hindi: ~1.1 characters per token
_GUJ = re.compile(r"[\u0A80-\u0AFF]")       # Gujarati: ~0.7 characters per token
_INDIC = re.compile(r"[\u0980-\u0A7F\u0B00-\u0D7F]")
_OTHER = re.compile(r"[^\x00-\x7F\u0900-\u0D7F]")

_lock = threading.Lock()
_window = {"n": 0, "src": "", "at": 0.0}
_scale = [1.0]  # grows after the server says a prompt was too long


def tokens(text) -> int:
    """Token count of a string (real tokenizer if configured, else a safe estimate)."""
    s = text if isinstance(text, str) else json.dumps(text, ensure_ascii=False)
    if not s:
        return 0
    try:
        import agentprompt
        tok = agentprompt._tokenizer()
    except Exception:  # pragma: no cover - agentprompt always importable in the app
        tok = None
    if tok:
        return tok(s)
    digits, deva, guj = len(_DIGIT.findall(s)), len(_DEVA.findall(s)), len(_GUJ.findall(s))
    indic, other = len(_INDIC.findall(s)), len(_OTHER.findall(s))  # other: ₹, emoji, other scripts
    latin = len(s) - digits - deva - guj - indic - other
    return int((latin / 3.5 + digits + deva / 0.9 + guj / 0.6 + indic / 0.7 + other / 1.1) * _scale[0]) + 1


def message_tokens(m) -> int:
    n = TURN_OVERHEAD + tokens(m.get("content") or "")
    if m.get("tool_calls"):
        n += tokens(json.dumps(m["tool_calls"], ensure_ascii=False))
    return n


def prompt_tokens(messages, tools=None) -> int:
    n = sum(message_tokens(m) for m in messages)
    if tools:
        n += tokens(json.dumps(tools, ensure_ascii=False)) + 40
    return n


def _probe(base_url, api_key):
    """Ask the model server for its context window. Returns (n, source) or (0, '')."""
    hdr = {"Authorization": f"Bearer {api_key}"} if api_key else {}

    def get(url):
        with urllib.request.urlopen(urllib.request.Request(url, headers=hdr), timeout=5) as r:
            return json.loads(r.read())
    try:  # vLLM / SGLang / LM Studio: /v1/models -> data[].max_model_len
        d = get(base_url + "/models")
        for m in d.get("data") or []:
            n = m.get("max_model_len") or m.get("context_length") or (m.get("meta") or {}).get("n_ctx")
            if n:
                return int(n), "model server (/models)"
    except Exception:
        pass
    try:  # llama.cpp server: /props -> default_generation_settings.n_ctx (per slot)
        root = re.sub(r"/v1/?$", "", base_url)
        d = get(root + "/props")
        n = (d.get("default_generation_settings") or {}).get("n_ctx") or d.get("n_ctx")
        if n:
            return int(n), "model server (/props)"
    except Exception:
        pass
    return 0, ""


def window(base_url="", api_key="") -> int:
    """The model's context window in tokens (cached; re-asked every 10 minutes)."""
    env = os.environ.get("XRAY_LLM_CTX", "").strip()
    if env.isdigit() and int(env) > 0:
        _window.update(n=int(env), src="XRAY_LLM_CTX")
        return int(env)
    with _lock:
        if _window["n"] and time.time() - _window["at"] < 600:
            return _window["n"]
        n, src = _probe(base_url, api_key) if base_url else (0, "")
        _window.update(n=n or _window["n"] or DEFAULT_CTX, src=src or _window["src"] or "default", at=time.time())
        return _window["n"]


def window_source() -> str:
    return _window["src"] or "not checked yet"


def tighten():
    """The server said the prompt was too long: count more conservatively from now on."""
    _scale[0] = min(_scale[0] * 1.25, 3.0)


def too_long_error(detail: str) -> bool:
    d = (detail or "").lower()
    return any(k in d for k in ("context length", "context window", "maximum context", "too long", "exceeds",
                                "exceed the", "n_ctx", "prompt is too", "context_length", "input length"))


def _shorten(text, n, what="earlier text"):
    text = text or ""
    if len(text) <= n:
        return text
    return text[:n].rstrip() + f" … [{what} shortened to fit the model's memory]"


def fit(body, base_url="", api_key="", ctx=None):
    """Return (body, report). body is a copy of the /chat/completions body with
    messages and max_tokens made to fit the window. report is a dict for the
    chat log: window, prompt, answer budget and what was trimmed."""
    win = ctx or window(base_url, api_key)
    msgs = [dict(m) for m in body.get("messages") or []]
    tools = body.get("tools")
    want = int(body.get("max_tokens") or 512)
    margin = max(MARGIN_MIN, win // 32)
    report = {"window": win, "dropped": 0, "shortened": 0, "answer_cut": False, "asked": want}

    def used():
        return prompt_tokens(msgs, tools)

    limit = win - want - margin
    # Leading system messages and everything from the latest user turn on are protected.
    lead = 0
    while lead < len(msgs) and msgs[lead].get("role") == "system":
        lead += 1
    last_user = max((i for i, m in enumerate(msgs) if m.get("role") == "user"), default=len(msgs))
    last_user = max(last_user, lead)

    if used() > limit:
        # 1. earlier tool results (oldest first)
        for i in range(lead, last_user):
            if used() <= limit:
                break
            m = msgs[i]
            if m.get("role") == "tool" and len(m.get("content") or "") > OLD_TOOL_CHARS:
                m["content"] = _shorten(m["content"], OLD_TOOL_CHARS, "tool result")
                report["shortened"] += 1
        # 2. earlier answers (oldest first)
        for i in range(lead, last_user):
            if used() <= limit:
                break
            m = msgs[i]
            if m.get("role") == "assistant" and len(m.get("content") or "") > OLD_ANSWER_CHARS:
                m["content"] = _shorten(m["content"], OLD_ANSWER_CHARS, "earlier answer")
                report["shortened"] += 1
        # 3. drop the oldest turns: a user message with the replies/tool messages after it
        while used() > limit and last_user > lead:
            end = lead + 1
            while end < last_user and msgs[end].get("role") != "user":
                end += 1
            del msgs[lead:end]
            report["dropped"] += end - lead
            last_user -= end - lead
        # (if every earlier turn is gone and it still does not fit, go on)
    if used() > limit:
        # 4. this question's tool results
        for i in range(last_user, len(msgs)):
            if used() <= limit:
                break
            m = msgs[i]
            if m.get("role") == "tool" and len(m.get("content") or "") > TAIL_TOOL_CHARS:
                m["content"] = _shorten(m["content"], TAIL_TOOL_CHARS, "tool result")
                report["shortened"] += 1
    prompt = used()
    room = win - prompt - margin
    answer = min(want, room)
    if answer < want:
        report["answer_cut"] = True
    answer = max(answer, min(ANSWER_FLOOR, want), 64)
    report.update(prompt=prompt, answer=answer, fits=prompt + answer + margin <= win)
    out = dict(body)
    out["messages"] = msgs
    out["max_tokens"] = answer
    return out, report


def describe(r) -> str:
    """One line for the chat log."""
    s = f"{r['prompt']:,} prompt tokens + {r['answer']:,} for the answer, of a {r['window']:,}-token window"
    extra = []
    if r["dropped"]:
        extra.append(f"left out {r['dropped']} oldest message{'s' if r['dropped'] != 1 else ''}")
    if r["shortened"]:
        extra.append(f"shortened {r['shortened']} long message{'s' if r['shortened'] != 1 else ''}")
    if r["answer_cut"]:
        extra.append(f"answer budget lowered from {r['asked']:,}")
    if not r["fits"]:
        extra.append("STILL TOO LONG for the window")
    return s + (" (" + "; ".join(extra) + ")" if extra else "")
