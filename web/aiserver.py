"""Finding and reading the AI server (any OpenAI-compatible one, Open WebUI included).

connect() finds the address that really lists models and, when XRAY_LLM_MODEL is "auto",
a model that answers. read() turns any answer into the usual JSON: plain JSON, or the
"data:" lines some servers stream even when asked not to. Anything else (a login page, an
empty reply) becomes BadAnswer, which says what came back instead of a JSON error.
Standard library only.
"""
import json
import re
import urllib.error
import urllib.parse
import urllib.request

AUTO = ("", "auto")
NOT_CHAT = re.compile(r"(?i)embed|rerank|whisper|tts|speech|arena|ocr|guard|diffusion|openlit")
MAX = 30 * 1024 * 1024


class BadAnswer(RuntimeError):
    pass


def _start(raw):
    """A short start of a body for the terminal, without tags, keys, numbers or addresses."""
    text = raw[:4000].decode("utf-8", "replace")
    text = re.sub(r"(?is)<(script|style)\b.*?(</\1>|$)", " ", text)
    text = re.sub(r"\s+", " ", re.sub(r"<[^>]*>", " ", text)).strip()
    text = re.sub(r"\S+@\S+", "[email]", re.sub(r"\b(?:sk|eyJ)[\w\-.]{8,}", "[key]", text))
    return re.sub(r"\d{6,}", "[number]", text)[:100]


def explain(url, status, ctype, raw, final=""):
    kind = "nothing" if not raw.strip() else "a web page" if re.match(rb"\s*<", raw) else "not JSON"
    moved = f", sent on to {urllib.parse.urlsplit(final)._replace(query='').geturl()}" if final and final != url else ""
    return f"HTTP {status} ({ctype or 'no content type'}) from {url}{moved}: {kind}" + (f', starts with "{_start(raw)}"' if raw.strip() else "")


def _from_stream(text):
    """The whole answer from a stream of data: lines."""
    content, reasoning, calls, finish, seen = "", "", {}, None, False
    for line in text.splitlines():
        if not line.startswith("data:") or line[5:].strip() in ("", "[DONE]"):
            continue
        try:
            d = json.loads(line[5:])
        except ValueError:
            continue
        if not isinstance(d, dict):
            continue
        if d.get("error") and not d.get("choices"):
            raise BadAnswer("the AI server answered with an error: " + _start(json.dumps(d["error"]).encode()))
        for c in (d.get("choices") or [])[:1]:
            seen = True
            part = c.get("delta") or c.get("message") or {}
            content += part.get("content") or ""
            reasoning += part.get("reasoning_content") or ""
            finish = c.get("finish_reason") or finish
            for t in part.get("tool_calls") or []:
                got = calls.setdefault(t.get("index", len(calls)), {"id": "", "type": "function", "function": {"name": "", "arguments": ""}})
                got["id"] = t.get("id") or got["id"]
                for k in ("name", "arguments"):
                    got["function"][k] += (t.get("function") or {}).get(k) or ""
    if not seen:
        return None
    message = {"role": "assistant", "content": content}
    if reasoning:
        message["reasoning_content"] = reasoning
    if calls:
        message["tool_calls"] = [calls[k] for k in sorted(calls)]
    return {"choices": [{"index": 0, "message": message, "finish_reason": finish}]}


def read(r, url=""):
    """The answer of an open response as a dict."""
    raw, ctype = r.read(MAX), r.headers.get("Content-Type", "")
    try:
        d = json.loads(raw)
    except ValueError:
        d = _from_stream(raw.decode("utf-8", "replace"))
    if isinstance(d, dict):
        return d
    final = r.geturl() if hasattr(r, "geturl") else ""
    raise BadAnswer(explain(url or final, getattr(r, "status", "?"), ctype, raw, final))


def _ask(url, key, body=None, timeout=10):
    """(answer, '') or (None, what went wrong)."""
    head = {"Content-Type": "application/json", "Accept": "application/json", **({"Authorization": "Bearer " + key} if key else {})}
    try:
        with urllib.request.urlopen(urllib.request.Request(url, json.dumps(body).encode() if body else None, head), timeout=timeout) as r:
            return read(r, url), ""
    except urllib.error.HTTPError as e:
        with e:
            return None, explain(url, e.code, e.headers.get("Content-Type", ""), e.read(4000)).replace(": not JSON", "")
    except BadAnswer as e:
        return None, str(e)
    except (OSError, ValueError) as e:
        return None, f"{url}: {e!r}"


def addresses(base):
    """The given address first, then the other places an OpenAI-style API usually sits."""
    base = base.rstrip("/")
    u = urllib.parse.urlsplit(base)
    root = f"{u.scheme}://{u.netloc}"
    return list(dict.fromkeys([base, base + "/v1" if not base.endswith("/v1") else base, root + "/api", root + "/api/v1", root + "/v1", root + "/openai"]))


def choose(names):
    """Chat models, best guess first: Qwen (the prompts are written for it), then the server's order."""
    chat = [n for n in names if not NOT_CHAT.search(n)]
    return sorted(chat, key=lambda n: ("qwen" not in n.lower(), bool(re.search(r"(?i)coder|vl\b", n))))


def connect(base, key, model, probe=True):
    """{base, model, names, notes, works}. base and model are the given ones unless something
    better was found; works is None when no question was asked."""
    out = {"given": base.rstrip("/"), "base": base.rstrip("/"), "model": model, "names": [], "notes": [], "works": None}
    for at in addresses(base):
        d, why = _ask(at + "/models", key)
        rows = d.get("data") if d else None
        if isinstance(rows, list):
            out["base"], out["names"] = at, [str(m["id"]) for m in rows if isinstance(m, dict) and m.get("id")]
            break
        out["notes"].append(why or f"{at}/models: no list of models, fields {', '.join(sorted(map(str, d or {})))[:100] or 'none'}")
        if why and "HTTP" not in why:
            break  # no connection at all: the other addresses of this host will not help
    auto = model.strip().lower() in AUTO
    tries = choose(out["names"])[:4] if auto else [model]
    if probe or auto:
        for name in tries:
            d, why = _ask(out["base"] + "/chat/completions", key, {"model": name, "stream": False, "max_tokens": 20,
                                                                "messages": [{"role": "user", "content": "Reply with OK"}]}, 60)
            out["works"] = bool(d and d.get("choices"))
            if out["works"]:
                out["model"] = name
                break
            out["notes"].append(f"model {name}: " + (why or _start(json.dumps(d).encode())))
    return out


def report(c):
    """Lines for the terminal."""
    lines = [f"ok  the AI server answers ({c['base']}, model {c['model']})"] if c["works"] else ["FAILED  AI server: no model answered"]
    if not c["works"]:
        lines += ["        " + n for n in c["notes"]]
    if c["names"]:
        lines.append("        models on the server: " + ", ".join(c["names"][:30]))
        if c["model"] not in c["names"] and c["model"].strip().lower() not in AUTO:
            lines.append(f"        {c['model']} is not one of them: set XRAY_LLM_MODEL in .env to one of these, or to auto")
    if c["base"] != c["given"] and c["model"].strip().lower() not in AUTO:
        lines.append(f"        the API is at {c['base']}, not {c['given']}")
    return lines
