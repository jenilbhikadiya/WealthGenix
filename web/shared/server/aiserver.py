"""Finding and reading the AI server (any OpenAI-compatible one, Open WebUI included).

connect() finds the address that really lists models and, when XRAY_LLM_MODEL is "auto",
a model that answers. read() turns any answer into the usual JSON: plain JSON, or the
"data:" lines some servers stream even when asked not to. Anything else (a login page, an
empty reply) becomes BadAnswer, which says what came back instead of a JSON error.
Standard library only.
"""
import ast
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


# NJ's AI server writes its own Python objects as the answer when the model wants a tool (seen 2027-01-02):
#   ChatCompletionChunk(id='chatcmpl-..', choices=[Choice(delta=ChoiceDelta(content=None, tool_calls=[
#   ChoiceDeltaToolCall(index=0, id='..', function=ChoiceDeltaToolCallFunction(arguments='', name='sip_calculator'), ..
# one object per streamed piece, glued together. ObjectText reads the text and the tool calls back out of them.
OBJECT = re.compile(r"(?:ChatCompletion\w*|ChoiceDelta\w*|\bChoice)\((?=[a-z_]+=|\))")
OBJECT_START = re.compile(r"(?:C\w*|Cho\w*\([a-z_]*|ChatC\w*\([a-z_]*)$")  # may become one with the next piece
OBJECT_TOKEN = re.compile(r"""(?:(\w+)=)?('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|\d+\b|['"])|(\w*)\(|\)""")
# Nothing with one of these may be shown, whatever shape it comes in.
OBJECT_TRACE = re.compile(r"(?:ChatCompletion|ChoiceDelta)\w*|\bchatcmpl-|\bchat\.completion\b")


class ObjectText:
    """Text with such objects in it -> the plain text, piece by piece; .calls() are the tool calls.
    The objects are only read, never evaluated (literal_eval sees single quoted strings)."""

    def __init__(self):
        self.buf, self.found = "", []

    def _object(self, text, at):
        """(end or None when it is cut off, its text, its tool-call pieces) of the object at `at`."""
        open_, said, pieces = [], "", []
        for m in OBJECT_TOKEN.finditer(text, at):
            key, value, name = m.groups()
            if value in ("'", '"'):
                break  # a string without its end
            if name is not None:
                open_.append(name)
                if name.endswith("ToolCall"):
                    pieces.append({})
            elif value is None:
                open_.pop()
                if not open_:
                    return m.end(), said, pieces
            elif key:
                try:
                    value = ast.literal_eval(value)
                except (ValueError, SyntaxError):
                    continue
                if key == "content" and open_[-1] in ("ChoiceDelta", "ChatCompletionMessage"):
                    said += str(value)
                elif pieces and any("ToolCall" in x for x in open_) and key in ("index", "id", "name", "arguments"):
                    pieces[-1][key] = value
        return None, said, pieces

    def _take(self, pieces):
        for p in pieces:
            i, id_ = p.get("index"), p.get("id") or ""
            call = next((c for c in reversed(self.found) if c["index"] == i), None)
            if call is None or i is None or (id_ and call["id"] and id_ != call["id"]):
                call = {"index": i, "id": id_, "name": "", "arguments": ""}
                self.found.append(call)
            call["id"] = call["id"] or id_
            for k in ("name", "arguments"):
                call[k] += str(p.get(k) or "")

    def feed(self, text, last=False):
        self.buf += text
        out = ""
        while True:
            m = OBJECT.search(self.buf)
            if not m:
                hold = None if last else OBJECT_START.search(self.buf)
                cut = hold.start() if hold else len(self.buf)
                out, self.buf = out + self.buf[:cut], self.buf[cut:]
                return out
            end, said, pieces = self._object(self.buf, m.start())
            if end is None and not last:
                out, self.buf = out + self.buf[:m.start()], self.buf[m.start():]
                return out
            self._take(pieces)
            out += self.buf[:m.start()] + said
            self.buf = self.buf[end:] if end else ""

    def calls(self):
        """The complete calls, as the API gives them; one cut off in its arguments is left out."""
        out = []
        for c in self.found:
            try:
                ok = isinstance(json.loads(c["arguments"] or "{}"), dict)
            except ValueError:
                ok = False
            if c["name"] and ok:
                out.append({"id": c["id"] or f"call_object_{len(out)}", "type": "function",
                            "function": {"name": c["name"], "arguments": c["arguments"] or "{}"}})
        return out


def _plain(d):
    """An answer with such objects in its text, as it should have been."""
    for c in d.get("choices") or []:
        msg = c.get("message") if isinstance(c, dict) else None
        if isinstance(msg, dict) and isinstance(msg.get("content"), str) and OBJECT.search(msg["content"]):
            read_ = ObjectText()
            msg["content"] = read_.feed(msg["content"], last=True).strip()
            if read_.calls() and not msg.get("tool_calls"):
                msg["tool_calls"] = read_.calls()
    return d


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
        return _plain(d)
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
