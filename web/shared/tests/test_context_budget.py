"""Context and token management (ctxbudget.py, server.chat_history, tool_text).

    cd web && python3 -m pytest -q shared/tests/test_context_budget.py
"""
import json
import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

WEB = Path(__file__).resolve().parents[2]  # web/
sys.path[:0] = [str(WEB / "shared" / "server"), str(WEB / "general")]
os.environ.setdefault("XRAY_LLM_BASE_URL", "")

import ctxbudget  # noqa: E402
import server  # noqa: E402


def convo(turns, answer_words=600):
    msgs = [{"role": "system", "content": "You are WealthGenix. " * 400}]
    for i in range(turns):
        msgs.append({"role": "user", "content": f"question {i}?"})
        msgs.append({"role": "assistant", "content": f"answer {i} " + "word " * answer_words})
    msgs.append({"role": "user", "content": "the latest question?"})
    return msgs


def test_small_prompt_is_left_alone():
    body = {"messages": convo(1, 20), "max_tokens": 900}
    out, r = ctxbudget.fit(body, ctx=32768)
    assert out["messages"] == body["messages"] and out["max_tokens"] == 900
    assert r["fits"] and not r["dropped"] and not r["shortened"] and not r["answer_cut"]


def test_long_conversation_keeps_system_and_latest_question():
    body = {"messages": convo(10), "max_tokens": 1600}
    out, r = ctxbudget.fit(body, ctx=6000)
    msgs = out["messages"]
    assert msgs[0]["role"] == "system" and msgs[0]["content"] == body["messages"][0]["content"]
    assert msgs[-1] == {"role": "user", "content": "the latest question?"}
    assert r["dropped"] > 0 and r["fits"]
    assert r["prompt"] + out["max_tokens"] <= 6000
    # what is left of the conversation is the most recent part, in order
    kept = [m["content"].split()[1].rstrip("?") for m in msgs[1:-1]]
    assert kept == sorted(kept, key=int) and (not kept or kept[-1] == "9")


def test_older_answers_are_shortened_before_turns_are_dropped():
    body = {"messages": convo(3, 900), "max_tokens": 900}
    out, r = ctxbudget.fit(body, ctx=4600)
    assert r["shortened"] >= 1
    assert any("shortened to fit" in m["content"] for m in out["messages"] if m["role"] == "assistant")


def test_tool_rounds_of_the_current_question_are_kept_whole_when_possible():
    msgs = convo(4) + [
        {"role": "assistant", "content": "", "tool_calls": [{"id": "c1", "type": "function", "function": {"name": "get_holdings", "arguments": "{}"}}]},
        {"role": "tool", "tool_call_id": "c1", "name": "get_holdings", "content": json.dumps({"holdings": ["fund"] * 50})},
    ]
    out, r = ctxbudget.fit({"messages": msgs, "max_tokens": 900, "tools": [{"type": "function", "function": {"name": "get_holdings"}}]}, ctx=5000)
    tail = out["messages"][-3:]
    assert tail[0]["content"] == "the latest question?" and tail[1].get("tool_calls") and tail[2]["role"] == "tool"
    assert "shortened" not in tail[2]["content"]


def test_answer_budget_is_capped_by_the_room_left():
    body = {"messages": [{"role": "system", "content": "word " * 9000}, {"role": "user", "content": "hi"}], "max_tokens": 3000}
    out, r = ctxbudget.fit(body, ctx=4096)
    assert r["answer_cut"] and out["max_tokens"] < 3000
    assert out["max_tokens"] >= ctxbudget.ANSWER_FLOOR or not r["fits"]


def test_token_estimate_counts_indic_scripts_heavier():
    en = ctxbudget.tokens("What is a SIP and how does it work?")
    hi = ctxbudget.tokens("एसआईपी क्या है और यह कैसे काम करता है?")
    gu = ctxbudget.tokens("એસઆઈપી શું છે અને તે કેવી રીતે કામ કરે છે?")
    assert hi > en and gu > hi
    assert ctxbudget.tokens("1234567890") >= 10  # Qwen: one token per digit


def test_too_long_error_messages_are_recognised():
    for msg in ["This model's maximum context length is 32768 tokens. However, you requested 40000 tokens",
                "the request exceeds the available context size, try increasing it",
                "prompt is too long", "input length exceeds n_ctx"]:
        assert ctxbudget.too_long_error(msg), msg
    assert not ctxbudget.too_long_error("invalid tool schema")


def test_window_from_env_and_from_server(monkeypatch):
    monkeypatch.setenv("XRAY_LLM_CTX", "12345")
    assert ctxbudget.window("http://unused", "") == 12345

    class H(BaseHTTPRequestHandler):
        def do_GET(self):
            body = json.dumps({"data": [{"id": "qwen", "max_model_len": 40960}]} if self.path == "/v1/models" else {}).encode()
            self.send_response(200); self.send_header("Content-Type", "application/json"); self.end_headers(); self.wfile.write(body)

        def log_message(self, *a):
            pass
    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        monkeypatch.delenv("XRAY_LLM_CTX")
        ctxbudget._window.update(n=0, src="", at=0.0)
        assert ctxbudget.window(f"http://127.0.0.1:{srv.server_address[1]}/v1", "") == 40960
    finally:
        srv.shutdown()
        ctxbudget._window.update(n=0, src="", at=0.0)


def test_chat_history_caps_old_answers_but_keeps_the_last_one_longer():
    raw = []
    for i in range(8):
        raw += [{"role": "user", "content": f"q{i}"}, {"role": "assistant", "content": "a" * 5000}]
    raw.append({"role": "user", "content": "now?"})
    raw.append({"role": "system", "content": "injected"})  # not a chat role: dropped
    h = server.chat_history(raw)
    assert len(h) == server.HISTORY_TURNS and h[-1] == {"role": "user", "content": "now?"}
    answers = [m for m in h if m["role"] == "assistant"]
    assert len(answers[-1]["content"]) <= 2402 and all(len(m["content"]) <= 902 for m in answers[:-1])
    assert len(answers[-1]["content"]) > len(answers[0]["content"])


def test_tool_text_caps_huge_results():
    small = server.tool_text({"a": 1})
    assert small == '{"a": 1}'
    big = server.tool_text({"rows": ["x" * 100] * 1000})
    assert len(big) < server.TOOL_RESULT_CHARS + 200 and "result cut" in big


def test_general_chat_offers_the_scan_tool_only_with_a_scan():
    h = server.Handler.__new__(server.Handler)
    tools, _ = h.chat_tools("can I retire at 50?", "general", {"investor": {"name": "Asha"}, "holdings": []})
    assert "get_my_scan" in [t["function"]["name"] for t in tools]
    tools, _ = h.chat_tools("what is a SIP?", "general", None)
    assert "get_my_scan" not in [t["function"]["name"] for t in tools]
    tools, _ = h.chat_tools("is my portfolio diversified?", "portfolio", {"investor": {"name": "Asha"}})
    assert "get_my_scan" not in [t["function"]["name"] for t in tools]  # the scan is already in the prompt


def test_agent_prompt_has_no_canned_example_answers():
    text = (WEB / "shared" / "agent" / "agent.md").read_text(encoding="utf-8")
    chat_part = text.split("## 18. Report example")[0]  # the report example is for /api/xray only
    assert "Good answer:" not in chat_part
    for canned in ("In your scan, Apex Bluechip Fund", "Zenith Value Fund returned 2.1%",
                   "Your score is 54/100 because"):
        assert canned not in chat_part, canned
    partner = (WEB / "partner" / "agent" / "partner.md").read_text(encoding="utf-8")
    assert "₹48.2 L" not in partner


def test_vague_questions_after_a_scan_are_about_the_scan():
    scan = {"investor": {"name": "Asha"}, "holdings": []}
    ask = lambda q, a=scan: server.question_scope([{"role": "user", "content": q}], a)  # noqa: E731
    for q in ("how bad is it?", "can I retire at 50 with this?", "am I ok?"):
        assert ask(q) == "portfolio", q
    for q in ("hey", "What is an expense ratio?", "Is it good to invest in ELSS?", "is gold good?"):
        assert ask(q) == "general", q
    assert ask("how bad is it?", None) == "general"  # no scan: nothing to be about


def test_spoken_language_is_answered_in_that_language():
    """Voice auto-detect (2026-12-21): a visitor who speaks Marathi or Tamil on
    the English site gets the chat answer in that language."""
    import server
    assert server.question_lang("mr", "SIP म्हणजे काय") == "mr"
    assert "Marathi" in server.lang_note("mr", chat=True)
    assert "Tamil" in server.lang_note("ta", chat=True)
    assert server.lang_note("ta") == ""  # the report stays in the site's languages
    assert server.question_lang("en", "SIP क्या है भाई") == "hi"


def test_careless_follow_ups_and_no_standing_fund_list():
    """2026-12-21 careless-user test: "wht shud i do now" after a scan was read
    as a general question, and the model filled the answer with names from the
    standing top-10 list (a Taiwan fund, pharma funds) that sat in every prompt."""
    import server
    for q in ("wht shud i do now", "what should i do next", "ab kya karu"):
        assert server.vague_about_scan(q), q
    assert not server.vague_about_scan("what should i know about sip")
    assert server.market_context("wht shud i do now") == ""
    assert server.market_context("is crypto good") == ""
    src = (Path(__file__).resolve().parents[1] / "server" / "server.py").read_text(encoding="utf-8")
    assert "market_context()" not in src.split("def market_context", 1)[1]
