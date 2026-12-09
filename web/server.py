#!/usr/bin/env python3
"""NJ WealthGenix: static file server + AI proxy for a self-hosted model.

Standard library only, so it runs anywhere with Python 3.9+:

    cp .env.example .env      # fill in your model's URL, key and name
    python3 server.py         # then open http://localhost:8080

Two flavors of the same site (XRAY_FLAVOR in .env, or --flavor):
    python3 server.py --flavor nj     # NJ presentation (default): everything
    python3 server.py --flavor user   # real users: investor product only

The model must expose an OpenAI-compatible /chat/completions endpoint
(vLLM, Ollama, LM Studio, TGI, DashScope compatible mode, ...).
The agent file is sent as the system prompt on every call.
"""
import argparse
import json
import marketdata
import os
import queue
import re
import select
import socket
import sys
import threading
import time
import urllib.error
import urllib.parse
from datetime import date
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def load_env(path: Path) -> None:
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


load_env(ROOT / ".env")

BASE_URL = os.environ.get("XRAY_LLM_BASE_URL", "").rstrip("/")
API_KEY = os.environ.get("XRAY_LLM_API_KEY", "")
MODEL = os.environ.get("XRAY_LLM_MODEL", "qwen")
AGENT_FILE = ROOT / os.environ.get("XRAY_AGENT_FILE", "agent/agent.md")
TIMEOUT = float(os.environ.get("XRAY_LLM_TIMEOUT", "60"))  # seconds of silence from the model before giving up
TEMPERATURE = float(os.environ.get("XRAY_LLM_TEMPERATURE", "0.4"))
PORT = int(os.environ.get("PORT", "8080"))
LEADS_FILE = ROOT / "leads.jsonl"
FLAVORS = ("nj", "user")
FLAVOR = os.environ.get("XRAY_FLAVOR", "nj").strip().lower()


def flavor_html(html: str, flavor: str) -> str:
    """Keep only the markup for this flavor. NJ-only blocks are wrapped in
    <!-- nj-only --> ... <!-- /nj-only -->, real-user blocks in user-only."""
    drop = "user-only" if flavor == "nj" else "nj-only"
    html = re.sub(rf"[ \t]*<!-- {drop} -->.*?<!-- /{drop} -->\n?", "", html, flags=re.S)
    html = re.sub(r"<html\b", f'<html data-flavor="{flavor}"', html, count=1)
    return html


def flavor_js(flavor: str) -> str:
    return (f'window.XRAY_FLAVOR = "{flavor}";\n'
            'document.documentElement.setAttribute("data-flavor", window.XRAY_FLAVOR);\n')

# Appended after the user's agent file so the output always parses and the
# compliance basics hold, whatever the agent file says.
GUARDRAILS = """
---
## Output contract (added by the X-Ray server)
- Use ONLY numbers present in the analysis JSON. Do not invent figures, funds or holdings.
- Never guarantee returns. You provide insights, not investment advice.
- Cite only sources listed in analysis.data.sources, with their as-of date. You cannot browse the web.
- If analysis.data.mode is "illustrative", say the figures are illustrative.
"""

XRAY_FORMAT = """Return ONLY a JSON object, no markdown fences, with exactly these keys:
{
  "headline": "one sentence, max 18 words, addresses the investor by first name and states the score",
  "summary": "2 sentences on the overall picture",
  "insights": {"cost": "...", "overlap": "...", "performance": "...", "allocation": "...", "goal": "...", "fixedIncome": "only if that check is present", "concentration": "only if that check is present", "tax": "only if that check is present"},
  "actions": [{"title": "max 7 words", "why": "one sentence"}, {"title": "...", "why": "..."}, {"title": "...", "why": "..."}],
  "nj_message": "1-2 sentences steering toward NJ appropriate to the investor's status",
  "partner_pitch": "one sentence inviting a call with the NJ partner",
  "data_note": "one short sentence on data freshness and source, e.g. 'Returns from AMFI NAVs as of 2 Dec 2026.'"
}
Each insight is 1-2 plain-language sentences explaining that check's numbers.
If analysis.family is present, it is a household X-Ray: speak to the family, and mention the member scores where useful."""

DOC_FORMAT = """An investor uploaded documents to the X-Ray that cannot be used. For each one you get the file name,
the document type the browser detected, and which required fields it found or is missing. You never see the contents.
Field keys: holder = investor name and PAN; holdings = names of funds, shares, bonds or gold held; ids = folio numbers or ISINs;
units = units or quantity held; value = current market value or NAV; date = statement date; cost = purchase cost (optional).
Document types: bank-statement, salary-slip, form16-itr, invoice, insurance, identity, credit-card, loan, contract-note
(trades, not holdings), capital-gains (sales, not holdings), scanned (image-only PDF, no text), statement-unread
(looks like a holdings statement but its layout could not be read), unknown.
The documents the X-Ray accepts: a CAMS or KFintech Consolidated Account Statement (CAS, detailed, PDF) for mutual funds,
and an NSDL or CDSL CAS for shares, ETFs, bonds and gold bonds held in demat. Several PDFs can be sent together in one .zip.
Return ONLY a JSON object, no markdown fences, with exactly these keys:
{
  "message": "2-3 friendly sentences: name each file, say what it looks like and why it cannot be used, and what is missing",
  "needs": ["each piece of data the document must show, short phrases"],
  "upload": ["2-3 short lines: which document to upload instead and where to get it (camsonline.com, kfintech.com, nsdl.co.in, cdslindia.com)"]
}
Do not ask for or mention any number from the documents. Do not give investment advice."""

LANGS = {"hi": "Hindi (हिन्दी, Devanagari script)", "gu": "Gujarati (ગુજરાતી, Gujarati script)"}


def lang_note(lang: str, chat: bool = False) -> str:
    name = LANGS.get(lang)
    if not name:
        return ""
    keep = ("Keep fund, scheme, company and people's names, NJ, WealthGenix, X-Ray, NJ E-Wealth, SIP, FD, IPO, ELSS, "
            "Nifty 50, and every number and ₹ amount exactly as in the data.")
    if chat:
        return f"\nAlways answer in {name}, even if the question is in English. {keep}"
    return (f"\n\nLANGUAGE: write every string value in {name}. {keep} "
            "Also add a \"facts\" object with the same keys as \"insights\", each a one-line plain statement of that check's main number, "
            "and a \"reasons\" array with one short sentence starting with the local word for 'Why:' for each item of "
            "analysis.njSuggestions, in the same order. JSON keys stay in English.")


def agent_prompt() -> str:
    try:
        text = AGENT_FILE.read_text(encoding="utf-8")
    except FileNotFoundError:
        text = "You are WealthGenix, an AI portfolio analyst for NJ Wealth."
    return text + GUARDRAILS + f"\nToday's date: {date.today().isoformat()}.\n"


def compact(analysis: dict) -> dict:
    """Trim the analysis to what the model needs, to save tokens."""
    a = dict(analysis or {})
    a.pop("benchmarks", None)
    return a


class Upstream:
    """One call to the model that another thread can cancel. When the visitor
    presses Stop or closes the page, the handler calls cancel(), which shuts
    the socket to the model, so the model server sees the disconnect and stops
    generating (vLLM, Ollama and TGI all abort a request whose client left)."""

    def __init__(self):
        self.lock = threading.Lock()
        self.conns = []
        self.cancelled = False

    def track(self, conn):
        with self.lock:
            self.conns.append(conn)
            if self.cancelled:
                self._kill(conn)

    def cancel(self):
        with self.lock:
            self.cancelled = True
            for c in self.conns:
                self._kill(c)

    @staticmethod
    def _kill(conn):
        sock = getattr(conn, "sock", None)
        if sock is not None:
            try:
                sock.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
        try:
            conn.close()
        except Exception:
            pass

    def opener(self):
        up = self

        class Tracked:
            def do_open(self, http_class, req, **kw):
                def make(*a, **k):
                    conn = http_class(*a, **k)
                    up.track(conn)
                    return conn
                return super().do_open(make, req, **kw)

        class HTTP(Tracked, urllib.request.HTTPHandler):
            pass

        class HTTPS(Tracked, urllib.request.HTTPSHandler):
            pass

        return urllib.request.build_opener(HTTP(), HTTPS())


class Cancelled(Exception):
    """The visitor left (Stop, Clear, closed the tab) before the answer came."""


def llm(messages, max_tokens=900, json_mode=False, up=None):
    up = up or Upstream()
    body = {"model": MODEL, "messages": messages, "temperature": TEMPERATURE, "max_tokens": max_tokens}
    if json_mode:
        body["response_format"] = {"type": "json_object"}
    req = urllib.request.Request(
        BASE_URL + "/chat/completions",
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", **({"Authorization": f"Bearer {API_KEY}"} if API_KEY else {})},
        method="POST",
    )
    try:
        with up.opener().open(req, timeout=TIMEOUT) as r:
            data = json.loads(r.read())
    except urllib.error.HTTPError as e:
        # Some servers reject response_format; retry once without it.
        if json_mode and e.code in (400, 422) and not up.cancelled:
            return llm(messages, max_tokens, json_mode=False, up=up)
        raise
    text = data["choices"][0]["message"]["content"] or ""
    # Qwen3 "thinking" models may prepend <think>...</think>.
    return re.sub(r"<think>.*?</think>", "", text, flags=re.S).strip()


def llm_stream(messages, max_tokens=300, up=None):
    """OpenAI-compatible streaming call. Opens the connection now (so errors
    surface before we answer the browser) and returns a generator of text
    pieces with any Qwen <think>...</think> block removed."""
    body = {"model": MODEL, "messages": messages, "temperature": TEMPERATURE, "max_tokens": max_tokens, "stream": True}
    req = urllib.request.Request(
        BASE_URL + "/chat/completions",
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "Accept": "text/event-stream",
                 **({"Authorization": f"Bearer {API_KEY}"} if API_KEY else {})},
        method="POST",
    )
    resp = (up or Upstream()).opener().open(req, timeout=TIMEOUT)

    def deltas():
        with resp:
            ctype = resp.headers.get("Content-Type", "")
            if "event-stream" not in ctype:  # server ignored stream=true
                data = json.loads(resp.read())
                yield data["choices"][0]["message"]["content"] or ""
                return
            for raw in resp:
                line = raw.decode("utf-8", "replace").strip()
                if not line.startswith("data:"):
                    continue
                chunk = line[5:].strip()
                if chunk == "[DONE]":
                    break
                try:
                    choice = (json.loads(chunk).get("choices") or [{}])[0]
                except ValueError:
                    continue
                text = (choice.get("delta") or {}).get("content") or ""
                if text:
                    yield text

    def without_think():
        buf, thinking, started = "", False, False
        for text in deltas():
            buf += text
            while buf:
                if thinking:
                    end = buf.find("</think>")
                    if end < 0:
                        buf = buf[-8:]
                        break
                    buf, thinking = buf[end + 8:], False
                    continue
                start = buf.find("<think>")
                if start >= 0:
                    out, buf, thinking = buf[:start], buf[start + 7:], True
                else:
                    keep = next((k for k in range(min(6, len(buf)), 0, -1) if "<think>".startswith(buf[-k:])), 0)
                    out, buf = (buf[:-keep], buf[-keep:]) if keep else (buf, "")
                if not started:
                    out = out.lstrip()
                    started = bool(out)
                if out:
                    yield out
                if start < 0:
                    break
        if buf and not thinking:
            yield buf.lstrip() if not started else buf

    return without_think()


def parse_json(text: str) -> dict:
    text = re.sub(r"^```(?:json)?|```$", "", text.strip(), flags=re.M).strip()
    m = re.search(r"\{.*\}", text, flags=re.S)
    return json.loads(m.group(0) if m else text)


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, fmt, *args):
        sys.stderr.write("[x-ray] " + (fmt % args) + "\n")

    def send_json(self, code, payload):
        raw = json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def read_json(self):
        length = int(self.headers.get("Content-Length") or 0)
        return json.loads(self.rfile.read(length) or b"{}")

    def client_gone(self):
        """True once the browser has closed the connection (Stop, Clear, a
        newer question, or the tab was closed). The request body has been read,
        so a readable socket here can only mean the other side hung up."""
        try:
            ready, _, _ = select.select([self.connection], [], [], 0)
            if not ready:
                return False
            return self.connection.recv(1, socket.MSG_PEEK) == b""
        except (BlockingIOError, InterruptedError):
            return False
        except (OSError, ValueError):
            return True

    def model_events(self, work):
        """Run work(up, emit) on a worker thread and yield what it emits. While
        waiting for the model, keep checking whether the browser is still
        there; if it left, cancel the upstream call and raise Cancelled."""
        events, up = queue.Queue(), Upstream()

        def run():
            try:
                work(up, lambda kind, value=None: events.put((kind, value)))
                events.put(("end", None))
            except Exception as e:  # noqa: BLE001 - handed to the request thread
                events.put(("error", e))

        threading.Thread(target=run, daemon=True, name="model-call").start()
        try:
            while True:
                try:
                    kind, value = events.get(timeout=0.25)
                except queue.Empty:
                    if self.client_gone():
                        raise Cancelled()
                    continue
                if kind == "error":
                    if up.cancelled:
                        raise Cancelled()
                    raise value
                yield kind, value
                if kind == "end":
                    return
        finally:
            # Covers Stop, a broken pipe while writing, and errors: whatever
            # ended this request, the model stops working on it.
            up.cancel()

    def ask_model(self, messages, **kw):
        """Blocking model call that is dropped as soon as the browser leaves."""
        def work(up, emit):
            emit("text", llm(messages, up=up, **kw))
        for kind, value in self.model_events(work):
            if kind == "text":
                return value
        raise RuntimeError("no answer from the model")

    def stream_chat(self, messages):
        """Stream the model's answer to the browser as plain text, piece by
        piece. The browser never sees the model URL or key. If the visitor
        presses Stop the upstream call is cancelled, so the model stops too."""
        def work(up, emit):
            pieces = llm_stream(messages, max_tokens=300, up=up)
            emit("open")  # connected: errors before this become a 502
            for piece in pieces:
                if up.cancelled:
                    return
                emit("text", piece)

        events = self.model_events(work)
        try:
            for kind, _ in events:
                if kind in ("open", "end"):
                    break
        except Cancelled:
            self.log_message("chat stopped by the visitor before the model answered")
            return
        except Exception as e:
            self.log_message("AI stream error: %r", e)
            return self.send_json(502, {"error": str(e)})
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()  # HTTP/1.0: the body ends when the connection closes
        try:
            for kind, piece in events:
                if kind == "text":
                    self.wfile.write(piece.encode("utf-8"))
                    self.wfile.flush()
        except (Cancelled, BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            self.log_message("chat stopped by the visitor; model call cancelled")
        except Exception as e:
            self.log_message("AI stream broke: %r", e)
        finally:
            events.close()  # runs model_events' finally: cancels the upstream call

    def do_GET(self):
        if self.path.split("?")[0] == "/api/health":
            return self.send_json(200, {"ai": bool(BASE_URL), "model": MODEL if BASE_URL else None,
                                        "agent": AGENT_FILE.name})
        path = self.path.split("?")[0]
        if path == "/api/funds/search":
            q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("q", [""])[0].strip()
            if len(q) < 3:
                return self.send_json(200, {"results": []})
            try:
                return self.send_json(200, {"results": marketdata.search(q)})
            except Exception as e:
                return self.send_json(502, {"error": str(e)})
        if path.startswith("/api/funds/") and path.rsplit("/", 1)[1].isdigit():
            try:
                return self.send_json(200, marketdata.scheme(int(path.rsplit("/", 1)[1])))
            except Exception as e:
                return self.send_json(502, {"error": str(e)})
        blocked = ("/.env", "/leads", "/agent", "/server.py", "/marketdata.py", "/build.py", "/__pycache__", "/dist")
        if path.startswith(blocked):
            return self.send_error(404)
        if path == "/js/flavor.js":
            return self.send_text(flavor_js(FLAVOR), "application/javascript")
        if path in ("/", "/index.html"):
            return self.send_text(flavor_html((ROOT / "index.html").read_text(encoding="utf-8"), FLAVOR), "text/html")
        if FLAVOR == "user" and path.startswith(("/screenshots", "/samples/sample-cas", "/samples/statements-mixed")):
            return self.send_error(404)  # demo material stays out of the real-user site
        return super().do_GET()

    def send_text(self, text, ctype):
        raw = text.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", ctype + "; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(raw)

    def do_POST(self):
        path = self.path.split("?")[0]
        try:
            body = self.read_json()
        except Exception:
            return self.send_json(400, {"error": "bad json"})

        if path == "/api/lead":
            body["received_at"] = time.strftime("%Y-%m-%dT%H:%M:%S")
            with LEADS_FILE.open("a", encoding="utf-8") as f:
                f.write(json.dumps(body, ensure_ascii=False) + "\n")
            return self.send_json(200, {"ok": True})

        if path == "/api/market":
            if os.environ.get("XRAY_LIVE_DATA", "1") == "0":
                return self.send_json(503, {"error": "live data disabled"})
            funds = [f for f in body.get("funds", []) if isinstance(f, dict) and f.get("id")][:40]
            return self.send_json(200, marketdata.market(funds, body.get("benchmark")))

        if not BASE_URL:
            return self.send_json(503, {"error": "No model configured. Set XRAY_LLM_BASE_URL in .env."})

        analysis = compact(body.get("analysis"))
        try:
            if path == "/api/xray":
                text = self.ask_model([
                    {"role": "system", "content": agent_prompt()},
                    {"role": "user", "content": "Portfolio analysis from the X-Ray rules engine:\n"
                        + json.dumps(analysis, ensure_ascii=False) + "\n\n" + XRAY_FORMAT + lang_note(body.get("lang", "en"))},
                ], json_mode=True, max_tokens=1600 if body.get("lang") in LANGS else 900)
                return self.send_json(200, {"ai": parse_json(text), "model": MODEL})

            if path == "/api/doccheck":
                docs = [{k: d.get(k) for k in ("name", "kind", "found", "missing")}
                        for d in body.get("docs", []) if isinstance(d, dict)][:20]
                text = self.ask_model([
                    {"role": "system", "content": agent_prompt()},
                    {"role": "user", "content": DOC_FORMAT + "\n\nRejected documents:\n"
                        + json.dumps(docs, ensure_ascii=False) + lang_note(body.get("lang", "en"), chat=True)},
                ], json_mode=True, max_tokens=700)
                return self.send_json(200, {"ai": parse_json(text), "model": MODEL})

            if path == "/api/chat":
                history = [m for m in body.get("messages", []) if isinstance(m, dict) and m.get("role") in ("user", "assistant")][-10:]
                context = ("\nThe investor's X-Ray analysis:\n" + json.dumps(analysis, ensure_ascii=False)) if analysis else (
                    "\nThe visitor has not run an X-Ray yet, so you have no portfolio data. Answer general investing questions simply. "
                    "For questions about their own portfolio, invite them to run the free X-Ray (upload a CAS statement, connect "
                    "through an Account Aggregator, or type their holdings); it takes about 30 seconds.")
                messages = [
                    {"role": "system", "content": agent_prompt() + context
                        + "\nSchemes WealthGenix tracks (any AMC; cagr1/cagr3/cagr5 are % a year, null if unknown):\n"
                        + json.dumps(body.get("universe") or [], ensure_ascii=False)
                        + "\nAnswer in at most 80 words (a ranked list may run to 120). Plain text, no markdown." + lang_note(body.get("lang", "en"), chat=True)},
                    *history,
                ]
                if body.get("stream"):
                    return self.stream_chat(messages)
                text = self.ask_model(messages, max_tokens=300)
                return self.send_json(200, {"reply": text, "model": MODEL})
        except Cancelled:
            self.log_message("%s: the visitor left, model call cancelled", path)
            return
        except Exception as e:  # network error, bad JSON from the model, ...
            self.log_message("AI error: %r", e)
            return self.send_json(502, {"error": str(e)})

        return self.send_json(404, {"error": "not found"})


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="NJ WealthGenix web server")
    ap.add_argument("--flavor", choices=FLAVORS, help="nj = NJ presentation (default), user = real users")
    ap.add_argument("--port", type=int, help="port (default: PORT or 8080)")
    args = ap.parse_args()
    FLAVOR = args.flavor or FLAVOR
    PORT = args.port or PORT
    if FLAVOR not in FLAVORS:
        sys.exit(f"XRAY_FLAVOR must be one of {', '.join(FLAVORS)}, got {FLAVOR!r}")
    print(f"NJ WealthGenix on http://localhost:{PORT}")
    print(f"  flavor: {FLAVOR} ({'NJ presentation' if FLAVOR == 'nj' else 'real users'})")
    print(f"  model : {MODEL + ' @ ' + BASE_URL if BASE_URL else 'not configured (offline AI writer)'}")
    print(f"  agent : {AGENT_FILE}")
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
