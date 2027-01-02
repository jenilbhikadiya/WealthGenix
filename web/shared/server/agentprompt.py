"""Builds the chat system prompt from agent/agent.md, sending only what the
question needs.

agent.md is split into blocks by marker lines (`<!-- chat: TAGS -->`). The
report gets the whole file. The chat gets:

  1. the `core` blocks, in file order: the same text on every chat message, so
     a model server with prefix caching (vLLM) reuses it instead of reading it
     again; then
  2. the blocks whose tags match this question (portfolio or general, the
     asset types the investor holds or asks about, tax, family, language).

An MF-only portfolio (all MF Central returns) therefore gets the core and the
mutual fund blocks, and no tax, fixed income, stock or gold blocks unless the
question asks about them.

Run `python3 agentprompt.py` to print token counts for typical questions.
"""
from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path

MARKER = re.compile(r"^<!--\s*chat:\s*(.*?)\s*-->\s*$")
COMMENT = re.compile(r"<!--.*?-->\n?", re.S)
HEADING = re.compile(r"^## ")
HEADS = re.compile(r"^## .*$", re.M)

ASSET_KINDS = {"mf": "mf", "stock": "stocks", "ipo": "stocks", "fd": "fixed", "bond": "fixed", "gold": "gold"}

# Words in the question that pull in a topic (English, Hindi, Gujarati).
TOPIC_WORDS = {
    "mf": r"mutual|\bmut[aiu]{1,2}a?l\b|\bmfs?\b|\bfunds?\b|\bfnds?\b|scheme|\bsips?\b|\bnav\b|\belss\b|index fund|\betfs?\b|expense ratio|\bter\b|exit load|"
          r"large ?cap|mid ?cap|small ?cap|flexi|multi ?cap|\bdebt\b|liquid|hybrid|\bamcs?\b|fund house|direct plan|regular plan|"
          r"idcw|riskometer|\bstp\b|\bswp\b|aum|म्यूचुअल|फंड|फ़ंड|योजना|एसआईपी|મ્યુચ્યુઅલ|ફંડ|યોજના|એસઆઈપી",
    "stocks": r"\bstocks?\b|\bshares?\b|\bequity shares?\b|\bipos?\b|listing|sensex|\bnse\b|\bbse\b|शेयर|स्टॉक|आईपीओ|શેર|સ્ટોક|આઈપીઓ",
    "fixed": r"\bfds?\b|fixed deposit|fixed income|\bbonds?\b|\bncds?\b|debenture|\bppf\b|\bsgbs?\b|interest rate|dicgc|"
             r"\brating|crisil|\bicra\b|\bcare\b|g-?sec|gilt|एफडी|बॉन्ड|ब्याज|સાવધિ|એફડી|બોન્ડ|વ્યાજ",
    "gold": r"\bgold\b|\bsgbs?\b|सोना|गोल्ड|સોનું|ગોલ્ડ",
    "tax": r"\btax|\bltcg\b|\bstcg\b|80c|harvest|capital gains?|\bregime\b|\bitr\b|टैक्स|आयकर|ટેક્સ|આવકવેરો",
    "family": r"\bfamily\b|\bwife\b|\bhusband\b|spouse|parents?|\bson\b|daughter|परिवार|પરિવાર",
}
TOPIC_RE = {k: re.compile(v, re.I) for k, v in TOPIC_WORDS.items()}


def _parse(text: str):
    """[(tags, heading at the block's start, heading at its end, text)] in file order."""
    blocks, tags, heading, buf = [], "core", "", []
    start = heading

    def flush():
        body = COMMENT.sub("", "\n".join(buf)).strip("\n")
        if body.strip():
            blocks.append((tags, start, heading, body))

    lines = text.split("\n")
    i = 0
    # Skip the leading maintainer comment (before the first marker).
    while i < len(lines) and not MARKER.match(lines[i]):
        i += 1
    for line in lines[i:]:
        m = MARKER.match(line)
        if m:
            flush()
            tags, buf, start = m.group(1), [], heading
            continue
        if HEADING.match(line):
            heading = line
        buf.append(line)
    flush()
    return blocks


@lru_cache(maxsize=4)
def _blocks(path: str, mtime: float):
    return _parse(Path(path).read_text(encoding="utf-8"))


def blocks(path: Path):
    return _blocks(str(path), path.stat().st_mtime)


def full_text(path: Path) -> str:
    """The whole file for the report, without the marker comments."""
    return COMMENT.sub("", path.read_text(encoding="utf-8")).strip() + "\n"


def matches(expr: str, active: set) -> bool:
    """'a b' = a OR b; 'a+b' = a AND b."""
    return any(all(t in active for t in term.split("+")) for term in expr.split())


def _join(picked, core_heads=frozenset()) -> str:
    """Blocks in file order. A block that starts mid-section gets its section
    heading, so it reads in context ("(continued)" if the heading is already
    in the core part of the prompt)."""
    out, last = [], None
    for _, start, end, b in picked:
        if start and start != last and not b.lstrip().startswith("## "):
            out.append(start + (" (continued)" if start in core_heads else ""))
        last = end
        out.append(b)
    return "\n\n".join(out)


def core(path: Path) -> str:
    text = _join([x for x in blocks(path) if x[0] == "core"])
    # A section whose content is all topic blocks leaves an empty heading: drop it
    # (extras() repeats the heading above its blocks).
    text = re.sub(r"^## [^\n]*\n\s*(?=^## |\Z)", "", text, flags=re.M)
    return text.strip() + "\n"


def extras(path: Path, active: set) -> str:
    """The non-core blocks for these topics, in file order."""
    bl = blocks(path)
    core_heads = frozenset(h for x in bl if x[0] == "core" for h in HEADS.findall(x[3]))
    return _join([x for x in bl if x[0] not in ("core", "report") and matches(x[0], active)], core_heads)


def topics(questions, scope: str, kinds=(), lang: str = "en", family: bool = False) -> set:
    """The active tags for a chat turn.
    questions: the latest user messages, newest last (the last two are read, so a
    short follow-up keeps the topic). scope: 'portfolio' or 'general'.
    kinds: asset kinds the investor holds (used for portfolio questions only)."""
    active = {scope}
    text = " ".join(str(q or "") for q in list(questions)[-2:])
    for k, rx in TOPIC_RE.items():
        if rx.search(text):
            active.add(k)
    if scope == "portfolio":
        active |= {ASSET_KINDS[k] for k in kinds if k in ASSET_KINDS}
        if family:
            active.add("family")
    if not active & {"mf", "stocks", "fixed", "gold", "tax"}:
        active.add("mf")  # a question with no asset named: mutual funds, the app's main subject
    if lang in ("hi", "gu"):
        active.add("lang")
    if lang == "hi":
        active.add("hi")
    return active


def holding_kinds(analysis) -> list:
    if not isinstance(analysis, dict):
        return []
    kinds = {h.get("kind") or "mf" for h in analysis.get("holdings") or [] if isinstance(h, dict)}
    return sorted(kinds)


def tokens(text: str) -> int:
    """Token count. With XRAY_TOKENIZER set to Qwen's qwen.tiktoken file (needs the
    tiktoken package) or a local Hugging Face tokenizer folder (needs transformers),
    the real Qwen count; else an estimate of ~3.6 characters per token."""
    tok = _tokenizer()
    if tok:
        return tok(text)
    return round(len(text) / 3.6)


@lru_cache(maxsize=1)
def _tokenizer():
    import os
    name = os.environ.get("XRAY_TOKENIZER")
    if name and name.endswith(".tiktoken"):  # Qwen's BPE ranks file (qwen.tiktoken)
        try:
            import base64
            import tiktoken  # type: ignore
            ranks = {base64.b64decode(t): int(r) for t, r in
                     (ln.split() for ln in Path(name).read_text().splitlines() if ln)}
            pat = (r"(?i:'s|'t|'re|'ve|'m|'ll|'d)|[^\r\n\p{L}\p{N}]?\p{L}+|\p{N}| ?[^\s\p{L}\p{N}]+[\r\n]*"
                   r"|\s*[\r\n]+|\s+(?!\S)|\s+")
            enc = tiktoken.Encoding("qwen", pat_str=pat, mergeable_ranks=ranks, special_tokens={})
            return lambda s: len(enc.encode(s, disallowed_special=()))
        except Exception:
            pass
    elif name:
        try:
            from transformers import AutoTokenizer  # type: ignore
            t = AutoTokenizer.from_pretrained(name)
            return lambda s: len(t.encode(s))
        except Exception:
            pass
    return None


if __name__ == "__main__":
    path = Path(__file__).resolve().parent.parent / "agent" / "agent.md"
    full = full_text(path)
    c = core(path)
    print(f"whole agent.md (report): {tokens(full):>6} tokens")
    print(f"chat core (same every message): {tokens(c):>6} tokens")
    cases = [
        ("General: what is an expense ratio?", ["What is an expense ratio?"], "general", []),
        ("General: top 10 IPOs this year", ["top 10 IPOs this year"], "general", []),
        ("General: how is LTCG taxed?", ["How is LTCG taxed?"], "general", []),
        ("MF-only portfolio: is my portfolio diversified?", ["Is my portfolio diversified?"], "portfolio", ["mf"]),
        ("MF-only portfolio: how much tax will I pay?", ["How much tax will I pay if I sell?"], "portfolio", ["mf"]),
        ("Mixed portfolio (MF, FD, stocks, gold)", ["Is my portfolio diversified?"], "portfolio", ["mf", "fd", "stock", "gold"]),
    ]
    for name, qs, scope, kinds in cases:
        e = extras(path, topics(qs, scope, kinds))
        print(f"{name:<50} core + {tokens(e):>5} = {tokens(c + e):>6} tokens  ({', '.join(sorted(topics(qs, scope, kinds)))})")
