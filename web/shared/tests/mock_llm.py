"""Fake OpenAI-compatible model server for testing WealthGenix without a GPU.

    python3 shared/tests/mock_llm.py PORT [MODE]

MOCK_REPLY_JSON='{"en": "...", "hi": "...", "gu": "..."}' gives fixed chat answers (picked by the question's script).
MODE: ok | think | reasoning | hermes | tools | fence | error | strict | dumb | md | long | partial | selfname | agent
  agent            a capable model that picks its own tools: rank_funds for any ranking question
                   (with the year / period / category it read), fund_returns for "how did <fund>
                   do", web_search for stocks/IPOs/news, nothing for concept questions; then
                   writes the answer from the tool results (a table for a ranking). Without
                   tools it answers from the "AMFI RANKING FOR THIS QUESTION" block if present.
  selfname         the model names itself and its maker in every answer and in the report
                   ("I am Qwen2.5-72B-Instruct by Alibaba Cloud"); errors also name the model
  think/reasoning  Qwen3 thinking (inline <think> or reasoning_content); skipped when
                   chat_template_kwargs.enable_thinking is false, as vLLM/SGLang do
  hermes           tool calls come back as <tool_call> text (vLLM without a tool parser)
  strict           rejects chat_template_kwargs with HTTP 400
  dumb             a small sloppy model: markdown, echoed tags, <|im_end|>, repeats,
                   broken JSON, wrong tool names and arguments, repeated lookups
  md               chat answers as a structured markdown answer (heading, table, bullets,
                   a horizontal rule), as asked by njdata.CHAT_FORMAT
  long             the answer's size follows the ANSWER LENGTH line (SHORT ~60 words,
                   MEDIUM ~170, DETAILED ~400) and is cut at max_tokens (1 word ~ 1.3
                   tokens, x3 for Hindi/Gujarati) with finish_reason "length", like a real model
  partial          a careless model that answers only the first part of the question (a
                   summary line, no table even when one was asked for); after the server's
                   "does not yet cover" self-check message it gives the full answer with a table
"""
import json, os, re, sys, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
MODE = sys.argv[2] if len(sys.argv) > 2 else os.environ.get("MOCK_MODE", "ok")
# MOCK_NOTOOLS=1: reject any request that offers tools (an endpoint without function calling).
DELAY = float(os.environ.get("MOCK_DELAY") or 0)  # seconds before answering (a slow GPU)
LOG = open(os.environ.get("MOCK_LOG") or os.devnull, "a")  # MOCK_LOG=file: one JSON line per request
THINK = ("Okay, the user is asking something. Let me think step by step about the portfolio, the rules, the numbers, "
         "the market and how to word this nicely for an Indian investor. ") * 12  # ~300 words

# A structured answer with the usual small-model extras (## heading, * bullets, ---).
# Scheme names are made up: this is a test fixture, not market data.
MD_ANSWER = ("Here are the 3 largest schemes in the mock web results, by **AUM**:\n\n"
             "## Largest schemes (mock data)\n"
             "| # | Scheme | Category | AUM | Source |\n|---|---|---|---|---|\n"
             "| 1 | Mockwell Flexi Cap Fund | Flexi Cap | ₹91,200 cr | mockamc.example |\n"
             "| 2 | Testline Large Cap Fund | Large Cap | ₹64,850 cr | testline.example |\n"
             "| 3 | Samplegrove Liquid Fund | Liquid | ₹58,300 cr | samplegrove.example |\n\n"
             "---\n"
             "* AUM changes every month, so check the latest factsheet.\n"
             "* A bigger fund isn't always a better one.\n\n"
             "Contact an NJ partner for free to compare size, cost and returns.")


def answer_for(body):
    msgs = body.get("messages", [])
    last = next((m for m in reversed(msgs) if m.get("role") == "user"), {})
    sysmsg = msgs[0].get("content", "") if msgs else ""
    if "Return ONLY a JSON object" in str(last.get("content")):
        if "Rejected documents" in str(last.get("content")):
            return json.dumps({"message": "Your file looks like a bank statement.", "needs": ["Fund names"], "upload": ["Download a CAS from camsonline.com"]})
        return json.dumps({"headline": "Riya, your score is 54/100 — mock live headline", "summary": "Mock live summary. Second sentence.",
                           "insights": {"cost": "Mock live cost insight."}, "actions": [{"title": "Cut costs", "why": "Mock."}] * 3,
                           "nj_message": "Mock NJ message.", "partner_pitch": "Mock pitch.", "data_note": "Mock data note."})
    if os.environ.get("MOCK_REPLY_JSON"):  # fixed answers for screenshots: {"en": ..., "hi": ..., "gu": ...}
        q = str(last.get("content"))
        lang = "hi" if re.search("[\u0900-\u097F]", q) else "gu" if re.search("[\u0A80-\u0AFF]", q) else "en"
        replies = json.loads(os.environ["MOCK_REPLY_JSON"])
        hit = next((v for k, v in replies.items() if len(k) > 2 and k in q.lower()), None)  # other keys: a word in the question
        return hit or replies.get(lang) or replies["en"]
    tools_used = [m for m in msgs if m.get("role") == "tool"]
    if tools_used:
        return "LIVE(tools): answer from " + ", ".join(m.get("name", "?") for m in tools_used) + " → " + tools_used[-1]["content"][:120]
    if "Tool results (the only facts" in sysmsg:
        return "LIVE(context): answer from the tool results in the prompt."
    if "LIVE WEB RESULTS (searched" in sysmsg:
        return "LIVE(web): Mockchem Industries gained 196% since its 2026 IPO, per the web results."
    if MODE == "md":
        return MD_ANSWER
    if "NO LIVE AUM DATA" in sysmsg:
        return ("LIVE(noaum): I don't have live **AUM (fund size)** data, so I can't rank schemes by size.\n\n"
                "Where to check:\n- AMFI's monthly AUM data (amfiindia.com)\n- Each scheme's latest factsheet\n\n"
                "You can also ask me for the top funds by 3-year return.")
    if "NO LIVE DATA: this question" in sysmsg:
        return "LIVE(noweb): I don't have live data for IPO returns. Check NSE or BSE."
    return "LIVE: Mock answer to '" + str(last.get("content"))[:60].replace("\n", " ") + "'. A SIP is a monthly investment."

def tok(s): return len(s.split())


LONG_WORDS = {"SHORT": 60, "MEDIUM": 170, "DETAILED": 400}


def long_answer(body):
    """(text, finish_reason): an answer as long as the prompt's ANSWER LENGTH asks, cut at max_tokens."""
    sysmsg = next((m.get("content") or "" for m in body.get("messages", []) if m.get("role") == "system"), "")
    size = next((k for k in LONG_WORDS if f"ANSWER LENGTH for this question: {k}" in sysmsg), "MEDIUM")
    per_tok = 3.9 if ("Hindi" in sysmsg[-1500:] or "Gujarati" in sysmsg[-1500:]) else 1.3
    lines, n, i = [f"LONG({size}): here is the answer."], 5, 0
    while n < LONG_WORDS[size]:
        i += 1
        lines.append(f"- Point {i}: this line explains one part of the answer with a figure and an example.")
        n += 14
    lines.append("END-OF-ANSWER.")
    words = "\n".join(lines).split(" ")
    room = int((body.get("max_tokens") or 4000) / per_tok)
    return (" ".join(words[:room]), "length") if len(words) > room else (" ".join(words), "stop")

class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass
    def do_GET(self):
        self.send_response(200); self.send_header("Content-Length", "2"); self.end_headers(); self.wfile.write(b"{}")
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)))
        LOG.write(json.dumps({"mode": MODE, "earlier": [m.get("content") for m in body["messages"][:-1] if m.get("role") != "system"], "keys": sorted(body), "ctk": body.get("chat_template_kwargs"), "max_tokens": body.get("max_tokens"),
                              "tools": bool(body.get("tools")), "stream": body.get("stream"), "last": str(body["messages"][-1].get("content"))[-200:],
                              "system": next((m.get("content") for m in body["messages"] if m.get("role") == "system"), "")}) + "\n"); LOG.flush()
        time.sleep(DELAY)
        if os.environ.get("MOCK_NOTOOLS") and body.get("tools"):  # vLLM started without --enable-auto-tool-choice
            return self.reply(400, {"error": {"message": "\"auto\" tool choice requires --enable-auto-tool-choice"}})
        if MODE == "strict" and "chat_template_kwargs" in body:
            return self.reply(400, {"error": {"message": "chat_template_kwargs: Extra inputs are not permitted"}})
        if MODE == "error":
            return self.reply(500, {"error": {"message": "mock upstream failure"}})
        if MODE == "dumb":
            return self.dumb(body)
        if MODE == "partial":
            return self.partial(body)
        if MODE == "agent":
            return self.agent(body)
        if MODE == "selfname" and "fail" in str(body["messages"][-1].get("content")):
            return self.reply(404, {"error": {"message": "The model `Qwen2.5-72B-Instruct` does not exist."}})
        thinking = (body.get("chat_template_kwargs") or {}).get("enable_thinking", True) is not False
        maxt = body.get("max_tokens") or 4000
        ans = answer_for(body)
        if MODE == "selfname":
            me = "I am Qwen2.5-72B-Instruct, a model by Alibaba Cloud (Tongyi Qianwen). "
            if ans.startswith("{"):
                j = json.loads(ans)
                for k in ("headline", "summary"):
                    j[k] = me + str(j.get(k, ""))
                ans = json.dumps(j)
            else:
                ans = me + ans
        msg = {"role": "assistant", "content": ans}
        if body.get("tools") and MODE in ("tools", "hermes") and not any(m.get("role") == "tool" for m in body["messages"]):
            names = [t["function"]["name"] for t in body["tools"]]
            name = "get_asset_allocation" if "get_asset_allocation" in names else names[0]
            args = {"client_id": "Meera Nair"} if name != "book_overview" else {}
            last = next((m for m in reversed(body["messages"]) if m.get("role") == "user"), {})
            if "web_search" in names and "ipo" in str(last.get("content")).lower():
                # A careless model that stuffs client details into the search query: the server must not send them.
                name, args = "web_search", {"query": "top IPOs 2026 for Meera Nair PAN ABCDE1234F Mehta Financial Services"}
            if MODE == "tools":
                msg = {"role": "assistant", "content": None, "tool_calls": [{"id": "call_1", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}]}
            else:  # vLLM without --tool-call-parser: Qwen's Hermes-style call comes back as text
                msg = {"role": "assistant", "content": "<tool_call>\n" + json.dumps({"name": name, "arguments": args}) + "\n</tool_call>"}
        elif MODE == "think" and thinking:
            full = "<think>\n" + THINK + "\n</think>\n\n" + ans
            words = full.split(" ")
            msg["content"] = " ".join(words[:maxt]) if len(words) > maxt else full
        elif MODE == "reasoning" and thinking:
            budget = maxt - tok(THINK)
            msg = {"role": "assistant", "reasoning_content": THINK, "content": (ans if budget > tok(ans) else None)}
        elif MODE == "fence":
            msg["content"] = "Here is the JSON you asked for:\n```json\n" + ans + "\n```\nHope this helps!" if ans.startswith("{") else ans
        finish = "stop"
        if MODE == "long" and not ans.startswith("{"):
            msg["content"], finish = long_answer(body)
        if body.get("stream"):
            return self.stream(msg)
        return self.reply(200, {"id": "x", "object": "chat.completion", "model": body.get("model"), "choices": [{"index": 0, "message": msg, "finish_reason": finish}]})
    def dumb(self, body):
        """A small, sloppy model: ignores format rules, writes markdown, echoes
        prompt tags, leaks special tokens, repeats itself, botches JSON and tool calls."""
        msgs = body["messages"]; last = str(next((m for m in reversed(msgs) if m.get("role") == "user"), {}).get("content"))
        ntool = sum(1 for m in msgs if m.get("role") == "tool")
        msg = {"role": "assistant", "content": ""}
        if "Return ONLY a JSON object" in last and "Rejected documents" in last:
            msg["content"] = "Sure! Here is the JSON:\n```json\n{\"message\": \"This is a bank statement, not a CAS.\", \"needs\": \"fund names, units\", \"upload\": \"Get CAS from camsonline.com\",}\n```"
        elif "Return ONLY a JSON object" in last:
            msg["content"] = ("Sure! Here's the scan JSON you asked for:\n```json\n{\n  \"headline\": \"**Riya, your score is 54/100**\",\n  \"summary\": \"Your portfolio has some problems.\",\n"
                              "  \"insights\": \"Costs are high and funds overlap.\",\n  \"actions\": [\"Cut costs\", \"Merge overlapping funds\", {\"title\": \"Review your goal\"}],\n"
                              "  \"nj_message\": [\"Talk to NJ\"],\n  \"partner_pitch\": \"Book a call.\",\n}\n```\nLet me know if you need anything else!")
        elif body.get("tools") and ntool == 0:
            msg["content"] = "I will look that up.\n```json\n{\"name\": \"get_allocation\", \"arguments\": \"{\\\"clientName\\\": \\\"Meera\\\"}\"}\n```"
        elif body.get("tools") and ntool in (1, 2):
            names = [t["function"]["name"] for t in body["tools"]]
            name = "get_asset_allocation" if "get_asset_allocation" in names else names[0]
            msg = {"role": "assistant", "content": "", "tool_calls": [{"id": f"c{ntool}", "type": "function",
                   "function": {"name": name, "arguments": json.dumps({"client": "Meera Nair"})}}]}
        else:
            facts = [m["content"][:80] for m in msgs if m.get("role") == "tool"]
            msg["content"] = ("Assistant: **Sure!** Here is the answer.\n\n### Answer\n* A SIP is a *monthly* investment.\n* It is **simple**.\n"
                              + ("* Data: " + facts[-1] + "\n" if facts else "")
                              + "A SIP is a monthly investment. A SIP is a monthly investment. A SIP is a monthly investment.\n\n(Question type: GENERAL)<|im_end|>")
        if body.get("stream"):
            return self.stream(msg)
        return self.reply(200, {"choices": [{"index": 0, "message": msg, "finish_reason": "stop"}]})

    def agent(self, body):
        import re
        msgs = body["messages"]
        last = str(next((m for m in reversed(msgs) if m.get("role") == "user"), {}).get("content"))
        sysmsg = msgs[0].get("content", "") if msgs else ""
        names = [t["function"]["name"] for t in body.get("tools") or []]
        done = [m for m in msgs if m.get("role") == "tool"]
        call = None
        if names and not done:
            low = last.lower()
            year = re.search(r"\b(20[0-4]\d)\b", last)
            fy = re.search(r"\bfy\s*'?(\d{4}|\d{2})", low)
            if "web_search" in names and re.search(r"\b(stocks?|shares?|ipos?|nifty|sensex|gold price|news|aum)\b", low):
                call = ("web_search", {"query": last})
            elif re.search(r"how (did|has|is)|returns? of|perform(ed|ance) of", low) and re.search(r"[A-Z][a-z]+ [A-Z]", last):
                fund = re.search(r"((?:[A-Z][\w&]*\s?){2,6}(?:Fund)?)", last).group(1).strip()
                call = ("fund_returns", {"name": fund})
            elif re.search(r"\b(top|best|highest|worst|lowest|most|ranking|performing)\b", low) and "rank_funds" in names:
                args = {"n": int((re.search(r"\b(?:top|best|worst)\s*(\d{1,2})\b", low) or [0, 10])[1])}
                if fy:
                    y = int(fy.group(1)); y = y + 2000 if y < 100 else y
                    args.update(year=y - (0 if re.search(r"fy\s*'?\d{2,4}\s*[-–/]", low) else 1), fy=True)
                elif year:
                    args["year"] = int(year.group(1))
                elif re.search(r"\b(1|one)[ -]?year|last year", low):
                    args["period"] = 1
                elif re.search(r"\b(5|five)[ -]?year", low):
                    args["period"] = 5
                for k, c in (("small cap", "Small Cap"), ("mid cap", "Mid Cap"), ("large cap", "Large Cap"), ("flexi", "Flexi Cap"), ("elss", "ELSS"), ("index", "Index")):
                    if k in low:
                        args["category"] = c
                if re.search(r"worst|lowest", low):
                    args["order"] = "worst"
                call = ("rank_funds", args)
        if call:
            msg = {"role": "assistant", "content": None, "tool_calls": [{"id": "call_a", "type": "function",
                   "function": {"name": call[0], "arguments": json.dumps(call[1])}}]}
        else:
            data = None
            if done:
                try:
                    data = json.loads(done[-1]["content"])
                except ValueError:
                    data = None
            elif "AMFI RANKING FOR THIS QUESTION" in sysmsg:
                m = re.search(r"AMFI RANKING FOR THIS QUESTION[^\n]*\n(\{.*?\})\n", sysmsg, re.S)
                data = json.loads(m.group(1)) if m else None
            if isinstance(data, dict) and data.get("schemes"):
                rows = "\n".join(f"| {x['rank']} | {x['name']} | {x['category']} | {x['returnPct']}% |" for x in data["schemes"])
                text = (f"AGENT({'tools' if done else 'context'}): ranked by {data.get('rankedBy')}, NAVs as of {data.get('navsAsOf')}.\n\n"
                        f"| # | Scheme | Category | Return |\n|---|---|---|---|\n{rows}\n\nPast returns don't guarantee future returns.")
            elif isinstance(data, dict) and data.get("note"):
                text = "AGENT(note): " + str(data["note"])
            elif isinstance(data, dict) and data.get("found"):
                text = f"AGENT(fund): {data['name']}: 1Y {data.get('cagr1')}%, 3Y {data.get('cagr3')}%; by year {json.dumps(data.get('calendarYearReturns'))}"
            elif isinstance(data, dict) and "results" in data:
                text = "AGENT(web): from the web results: " + "; ".join(r.get("title", "") for r in data.get("results") or [])[:200]
            elif isinstance(data, dict):
                text = "AGENT(data): the records have " + ", ".join(map(str, data))[:200] + "."
            else:
                text = "AGENT: Here is a plain answer to '" + last[:80] + "'."
            msg = {"role": "assistant", "content": text}
        if body.get("stream"):
            return self.stream(msg)
        return self.reply(200, {"choices": [{"index": 0, "message": msg, "finish_reason": "stop"}]})

    def partial(self, body):
        msgs = body["messages"]
        last = str(next((m for m in reversed(msgs) if m.get("role") == "user"), {}).get("content"))
        if body.get("tools") and not any(m.get("role") == "tool" for m in msgs):
            names = [t["function"]["name"] for t in body["tools"]]
            sysmsg = msgs[0].get("content", "")
            import re
            cid = re.search(r"client_id (C\d+)", sysmsg)
            if "get_holdings" not in names:  # the General chat: market tools only
                name, args = names[0], {}
            else:
                name, args = ("get_holdings", {"client_id": cid.group(1)}) if cid or "book_overview" not in names else ("book_overview", {})
            msg = {"role": "assistant", "content": None, "tool_calls": [{"id": "call_1", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}]}
        elif "does not yet cover" in last:
            msg = {"role": "assistant", "content": "FIXED: You have **7 clients**.\n\n| Client | Score |\n|---|---|\n| Riya Kapoor | 54/100 |\n| Arjun Desai | 95/100 |"}
        else:
            msg = {"role": "assistant", "content": "PARTIAL: Your book has 7 clients, with an average score of 84/100."}
        if body.get("stream"):
            return self.stream(msg)
        return self.reply(200, {"choices": [{"index": 0, "message": msg, "finish_reason": "stop"}]})

    def reply(self, code, obj):
        raw = json.dumps(obj).encode()
        self.send_response(code); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(raw))); self.end_headers(); self.wfile.write(raw)
    def stream(self, msg):
        self.send_response(200); self.send_header("Content-Type", "text/event-stream"); self.send_header("Transfer-Encoding", "chunked"); self.end_headers()
        def send(d):
            data = ("data: " + json.dumps(d) + "\n\n").encode()
            self.wfile.write(b"%x\r\n%s\r\n" % (len(data), data)); self.wfile.flush()
        for k in ("reasoning_content", "content"):
            text = msg.get(k) or ""
            for i in range(0, len(text), 40):
                send({"choices": [{"index": 0, "delta": {k: text[i:i + 40]}}]}); time.sleep(0.005 + DELAY / 40)
        data = b"data: [DONE]\n\n"; self.wfile.write(b"%x\r\n%s\r\n0\r\n\r\n" % (len(data), data)); self.wfile.flush()
ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
