"""Readable terminal logs for every chat message (general/, client/ and partner/start.py).

For each question sent from any of the three chats the server prints:

    ▶ CHAT #7 · General chat · received 13:24:05
      Question  : pls provide top 10 which provided highest returns in year 2022

and, when the answer is sent, one block with everything that happened:

    ┌─ CHAT #7 · General chat · 13:24:05 · answered in 3.4 s
    │ Question   : pls provide top 10 which provided highest returns in year 2022
    │ Context    : no scan · language en · 0 earlier messages · question type GENERAL
    │ Data given : AMFI ranking for calendar year 2022 (10 schemes, NAVs as of 2026-12-15)
    │ Web search : not needed for this question
    │ Model      : round 1 (1.2 s) → asked for rank_funds
    │ Tool       : rank_funds {"year": 2022, "n": 10} → 10 schemes, return in calendar year 2022
    │ Model      : round 2 (2.1 s) → wrote the answer (812 chars)
    │ SOURCE     : model my-model @ localhost:8000 + AMFI fund ranking (tool rank_funds)
    │ Answer     : (812 chars) Top 10 mutual funds in India by return in 2022 ...
    └─

The block is printed in one piece, so two chats at the same time never mix
their lines. Settings (web/.env):
    XRAY_CHAT_LOG=0      no chat logs (HTTP access lines stay)
    XRAY_CHAT_LOG=full   print the whole answer instead of the first 300 characters
Only what the visitor typed and what the server did is printed: never a
portfolio, a PAN, a phone number or a key (scan data is summarised as counts).
"""
import json
import os
import re
import sys
import threading
import time

MODE = os.environ.get("XRAY_CHAT_LOG", "1").strip().lower()
ON = MODE not in ("0", "off", "false", "no")
FULL = MODE == "full"
PREVIEW = 300
_lock = threading.Lock()
_count = [0]

PAN = re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b", re.I)
PHONE = re.compile(r"(\+?91[\s-]?)?\b[6-9]\d{9}\b")


def _mask(text):
    """Hide PANs and phone numbers if a visitor typed one."""
    return PHONE.sub("[phone]", PAN.sub("[PAN]", str(text)))


def short(text, n=PREVIEW):
    s = re.sub(r"\s+", " ", _mask(text or "")).strip()
    return s if FULL or len(s) <= n else s[:n].rstrip() + " …"


def _write(text):
    with _lock:
        sys.stderr.write(text + "\n")
        sys.stderr.flush()


def tool_summary(name, args, out):
    """One line on what a tool returned, without dumping client data."""
    a = json.dumps(args if isinstance(args, dict) else {}, ensure_ascii=False)
    if len(a) > 120:
        a = a[:117] + "...}"
    o = out if isinstance(out, dict) else {}
    if o.get("error"):
        res = "error: " + short(o["error"], 140)
    elif name == "rank_funds":
        if not o.get("available", True):
            res = "AMFI ranking not ready / unreachable"
        elif o.get("schemes"):
            res = f"{len(o['schemes'])} schemes ranked by {o.get('rankedBy')} (of {o.get('schemesCompared')}, NAVs as of {o.get('navsAsOf')})"
        else:
            res = "no schemes" + (f" - {short(o.get('note'), 160)}" if o.get("note") else "")
    elif name == "fund_returns":
        res = (f"found {o.get('name')} (NAV {o.get('navDate')})" if o.get("found")
               else "not found" + (f" - {short(o.get('note'), 120)}" if o.get("note") else ""))
    elif name == "web_search":
        res = (f"{len(o.get('results') or [])} web results for \"{o.get('query')}\"" if o.get("ok")
               else "search failed" + (f": {o.get('error')}" if o.get("error") else ""))
    elif name == "fetch_page":
        res = f"page read ({len(str(o.get('text') or ''))} chars)" if o.get("text") else "page not read"
    else:  # NJ book tools: say how much came back, not what
        size = len(json.dumps(out, ensure_ascii=False)) if out is not None else 0
        keys = ", ".join(list(o)[:6]) if o else ""
        res = f"NJ data returned ({size} chars{': ' + keys if keys else ''})"
    return f"{name} {a} → {res}"


class ChatLog:
    """Collects what happens while one chat message is answered."""

    def __init__(self, chat, question, browser=False, **ctx):
        _count[0] += 1
        self.n, self.chat, self.question = _count[0], chat, question
        self.t0, self.lines, self.done = time.time(), [], False
        self.at, self.browser = time.strftime("%H:%M:%S"), browser
        if ON and not browser:  # an answer the browser wrote arrives already finished
            _write(f"\n▶ CHAT #{self.n} · {chat} · received {self.at}\n  Question  : {short(question)}")
        bits = [f"{k} {v}" for k, v in ctx.items() if v not in (None, "")]
        if bits:
            self.add("Context", " · ".join(bits))

    def add(self, label, text):
        self.lines.append(f"│ {label:<11}: {text}")

    def tool(self, name, args, out):
        self.add("Tool", tool_summary(name, args, out))

    def model(self, text):
        self.add("Model", text)

    def finish(self, answer=None, how="", error=None, source=None):
        if self.done:
            return
        self.done = True
        if not ON:
            return
        secs = time.time() - self.t0
        head = f"┌─ CHAT #{self.n} · {self.chat} · {self.at} · " + (f"FAILED after {secs:.1f} s" if error else "answered in the browser" if self.browser else f"answered in {secs:.1f} s")
        body = [f"│ {'Question':<11}: {short(self.question)}", *self.lines]
        if error:
            body.append(f"│ {'Error':<11}: {short(error, 300)}")
        if source:
            body.append(f"│ {'SOURCE':<11}: {source}")
        if answer is not None:
            body.append(f"│ {'Answer':<11}: ({len(answer)} chars{', ' + how if how else ''}) {short(answer)}")
        _write("\n".join([head, *body, "└─"]))


class Null:
    """Stand-in when a call has no chat log (report, document check)."""
    def add(self, *a): pass
    def tool(self, *a): pass
    def model(self, *a): pass
    def finish(self, *a, **k): pass


def source_line(model, tools=(), web_pre=False, rank_ctx=False, nj=False):
    """Where an answer came from, in plain words: the model alone, or the
    model plus which data (web search, AMFI ranking, NJ records)."""
    used = []
    names = [t["name"] if isinstance(t, dict) else t for t in tools]
    if web_pre or "web_search" in names or "fetch_page" in names:
        used.append("WEB SEARCH" + (" (searched before asking the model)" if web_pre and "web_search" not in names else ""))
    if "rank_funds" in names or (rank_ctx and rank_ctx != "calc"):
        used.append("AMFI fund ranking" + (" (tool rank_funds)" if "rank_funds" in names else " (given in the prompt)"))
    if "fund_returns" in names:
        used.append("AMFI fund lookup (tool fund_returns)")
    if "sip_calculator" in names or rank_ctx == "calc":
        used.append("SIP calculator" + (" (tool sip_calculator)" if "sip_calculator" in names else " (given in the prompt)"))
    nj_tools = [n for n in names if n not in ("web_search", "fetch_page", "rank_funds", "fund_returns", "sip_calculator")]
    if nj_tools or nj:
        used.append("NJ records" + (f" (tools {', '.join(dict.fromkeys(nj_tools))})" if nj_tools else ""))
    return model + (" + " + " + ".join(used) if used else " directly (no tools, no web search)")


NULL = Null()


def of(up):
    """The chat log riding on an Upstream (see server.model_events), or NULL."""
    return getattr(up, "log", None) or NULL
