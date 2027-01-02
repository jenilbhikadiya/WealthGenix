"""Only the answer reaches the visitor: everything else a model or its server may write is taken out.

only_answer() removes code, JSON, tool calls and their results, error text and tracebacks, HTML, the model's
thinking and the site's own instructions, and turns internal names into plain words. It returns "" when nothing
is left; the caller then asks the model once more (PLAIN) and, failing that, shows "not responding".
tagged_calls() reads the tool calls Qwen Coder writes as <function=name><parameter=key>value</parameter>.
Text is only read here, never run. Standard library only.
"""
import ast
import html
import json
import re

PLAIN = ("Your last answer could not be shown: it had code, JSON, an error or a tool call in it. Answer the question above in "
         "plain words for an investor. No code, no JSON, no tags, no tool calls, and nothing about how you work.")

CUT = "\0"  # marks where something was taken out, until its "Here is the code:" line is gone too

# ------------------------------------------------------------ thinking
THINK_TAG = re.compile(r"<(/?)(?:think(?:ing)?|thoughts?|reasoning|reflection|scratchpad)>", re.I)
CHANNEL = re.compile(r"<\|channel\|>\s*(\w+)[^<]*<\|message\|>")


def think_tags(text):
    """Every kind of thinking written as <think>...</think> (gpt-oss channels too)."""
    marks = list(CHANNEL.finditer(text))
    if marks:
        text = next((text[m.end():] for m in reversed(marks) if m.group(1) == "final"), "")
        text = re.split(r"<\|(?:end|return|start|call)\|>", text)[0]
    return THINK_TAG.sub(r"<\1think>", text)


LEAD = r"^\W*(?:(?:okay|ok|alright|hmm|so|wait|first|now|well)\b[,.! ]*)*"
ABOUT_USER = re.compile(LEAD + r"(?:the )?(?:user|visitor)(?:'s)? (?:is|wants|want|asked|asks|has|needs|said|question|query|message)\b", re.I)
PLANS = re.compile(LEAD + r"(?:let me|let's|i(?:'ll| will| need to| should| must| have to| can|'m going to| am going to)|we (?:need to|should|must|have to)) "
                   r"(?:first |now |quickly )?(?:(?:call|invoke|query|fetch|look (?:that |this |it )?up|answer|respond|produce|think)\b|(?:use|run|check) (?:the |a )?\w*(?:_\w+|\s?tools?|\s?function)\b)", re.I)
SENTENCE = re.compile(r"(?<=[.!?।])\s+|\n+")


def _without_planning(text):
    """Drops the model talking to itself before the answer."""
    for _ in range(12):
        text = text.lstrip()
        if ABOUT_USER.match(text) and re.search(r"\n\s*\n\s*\S", text):
            text = re.split(r"\n\s*\n", text, maxsplit=1)[1]
        elif ABOUT_USER.match(text) or PLANS.match(text):
            rest = SENTENCE.split(text, maxsplit=1)
            text = rest[1] if len(rest) > 1 else ""
        else:
            break
    return text


# ------------------------------------------------------------ tool calls
FUNCTION_TAG = re.compile(r"<function=([\w.\-]+)>(.*?)(?:</function>|$)", re.S)
PARAMETER_TAG = re.compile(r"<parameter=([\w.\-]+)>(.*?)(?:</parameter>|(?=<parameter=)|$)", re.S)


def tagged_calls(text):
    """[(name, arguments), ...] of <function=...> calls."""
    out = []
    for name, body in FUNCTION_TAG.findall(text or ""):
        args = {}
        for key, value in PARAMETER_TAG.findall(body):
            value = value.strip()
            try:
                args[key] = json.loads(value)
            except ValueError:
                args[key] = value
        out.append((name, args))
    return out


DROP_TAGS = re.compile(r"<(script|style|tools?|tool_calls?|tool_response|tool_results?|tool_use|function_calls?|function_results?|invoke|system)\b[^>]*>"
                       r".*?(?:</\1>|$)", re.S | re.I)
MISTRAL_CALL = re.compile(r"\[/?(?:TOOL_CALLS|AVAILABLE_TOOLS|TOOL_RESULTS)\]")

# ------------------------------------------------------------ code, JSON, errors
FENCE = re.compile(r"```[ \t]*([\w+#.\-]*)[^\n]*\n(.*?)(?:\n[ \t]*```|```|$)", re.S)
PROSE_FENCE = ("", "text", "txt", "markdown", "md", "plaintext", "plain", "table")
CODE_LINE = re.compile(r"^\s*(?:(?:async )?def \w+\(|class \w+[(:]|import [\w.]+(?: as \w+)?\s*;?$|from [\w.]+ import |#!/|>>> |function \w*\(|(?:const|let|var) \w+ ?=|"
                       r"(?:print|console\.\w+|System\.out\.\w+)\(|SELECT .+ FROM |INSERT INTO |public (?:static |class )|<\?php|#include|"
                       r"\$? ?(?:curl|pip3?|npm|python3?|sudo|git) [-\w./]+(?: |$)(?=.*[-/.=]))")
CODE_MORE = re.compile(r"^(?:\s{2,}(?![-*+•]\s|\d+[.)]\s)\S|\s*[})\];]+\s*$|\s*(?:for|if|elif|else|while|try|except|with|return)\b.*:?$(?<![.!?])|\s*[\w.\[\]]+ ?[-+*/]?= ?\S|\s*#|\s*\w[\w.]*\(.*\);?$)")
TRACE_START = re.compile(r"^\s*(?:Traceback \(most recent call last\)|Exception in thread )")
ERROR_LINE = re.compile(r"^\W*(?:(?:[A-Za-z_]\w*\.)*[A-Za-z_]\w*(?:Error|Exception)\b\s*[:(]|(?:fatal )?error(?: code)?\s*[:=]|(?:HTTP\S* )?[45]\d\d\s*[:\-]?\s*(?:client |server )?"
                        r"(?:error|bad gateway|internal server|service unavailable|gateway time|not found|unauthorized|forbidden|too many requests|bad request)\b(?![-\w])|"
                        r"(?:internal server error|bad gateway|service unavailable|gateway time-?out|too many requests|upstream \w+ error)\W*$|"
                        r"at [\w.$<>]+\([^)]*:\d+(?::\d+)?\)|File \"[^\"]+\", line \d+)", re.I)
NOTHING = re.compile(r"^\W*(?:undefined|null|none|nan|\[?object object\]?|true|false)?\W*$", re.I)
ANSWER_KEYS = ("answer", "final_answer", "reply", "response", "output", "content", "text", "message")


def _looks_like_code(body):
    lines = [x for x in body.split("\n") if x.strip()]
    return any(CODE_LINE.match(x) or ERROR_LINE.match(x) or TRACE_START.match(x) for x in lines) or \
        sum(bool(re.search(r"[;{}]\s*$|^\s*[\w.]+ ?= ?[\w\"'\[({]|^\s*</?\w+", x)) for x in lines) * 2 > len(lines)


def _fence(m):
    return m.group(2) + "\n" if m.group(1).lower() in PROSE_FENCE and not _looks_like_code(m.group(2)) else CUT + "\n"


def _object_end(text, at):
    """Where the {...} or [...] at `at` ends, or the end of the text when it is cut off."""
    depth = 0
    for m in re.compile(r'"(?:[^"\\]|\\.)*"|[{}\[\]]').finditer(text, at):
        depth += (m.group() in "{[") - (m.group() in "}]") if len(m.group()) == 1 else 0
        if not depth:
            return m.end()
    return len(text)


def _value(raw):
    for read in (json.loads, ast.literal_eval):
        try:
            return read(raw)
        except (ValueError, SyntaxError, MemoryError, RecursionError):
            pass
    return None


OBJECT_AT = re.compile(r"\{\s*(?:[\"']|\}|\w+\s*:\s*[\"'\[{\d])|\[\s*[{\"']")


def _unwrap(text):
    """The answer inside {"answer": "..."}, when the whole reply is that."""
    whole = re.sub(r"^```\w*\s*|\s*```$", "", text.strip())
    if whole[:1] == "{":
        d = _value(whole)
        if isinstance(d, dict) and not d.get("error") and not ({"arguments", "parameters"} & set(d)):
            said = next((d[k] for k in ANSWER_KEYS if isinstance(d.get(k), str) and d[k].strip()), None)
            if said:
                return said
    return text


def _without_objects(text):
    """JSON and Python data taken out."""
    out, at = "", 0
    while True:
        m = OBJECT_AT.search(text, at)
        if not m:
            return out + text[at:]
        end = _object_end(text, m.start())
        v = _value(text[m.start():end])
        words = isinstance(v, list) and v and all(isinstance(x, str) for x in v)
        out += text[at:m.start()] + (", ".join(v) if words else CUT)
        at = end


def _without_code_lines(text):
    out, code, trace = [], False, False
    for line in text.split("\n"):
        if trace:
            trace = bool(line.strip()) and (line[:1] in " \t" or not ERROR_LINE.match(line))
            continue
        if TRACE_START.match(line):
            trace, line = True, CUT
        elif CODE_LINE.match(line):
            code, line = True, CUT
        elif code and (not line.strip() or CODE_MORE.match(line)):
            continue
        else:
            code = False
            if ERROR_LINE.match(line):
                line = CUT
        out.append(line)
    return "\n".join(out)


# ------------------------------------------------------------ HTML, LaTeX
ENTITY = re.compile(r"&(?:[a-zA-Z]{2,8}|#\d{1,6}|#x[\da-fA-F]{1,5});")
TAG = re.compile(r"</?[a-z][a-z0-9\-]*(?:\s[^<>]*)?/?>|<!--.*?(?:-->|$)|<!doctype[^>]*>", re.I | re.S)
LATEX = {"times": "×", "cdot": "×", "div": "÷", "approx": "≈", "leq": "≤", "geq": "≥", "le": "≤", "ge": "≥", "neq": "≠", "pm": "±", "rightarrow": "→", "to": "→", "ldots": "…", "sum": "Σ"}


def _without_markup(text):
    lines = []
    for line in text.split("\n"):
        if "<" in line:
            table = line.lstrip().startswith("|")
            line = re.sub(r"<br\s*/?>", " " if table else "\n", line, flags=re.I)
            line = re.sub(r"</(?:p|div|li|tr|h[1-6]|ul|ol|table)>", "" if table else "\n", line, flags=re.I)
            line = re.sub(r"<li(?:\s[^<>]*)?>", "- ", line, flags=re.I)
            line = re.sub(r"</t[dh]>", " ", line, flags=re.I)
        lines.append(line)
    text = TAG.sub("", "\n".join(lines))
    return ENTITY.sub(lambda m: html.unescape(m.group()).replace("\xa0", " "), text)


def _without_latex(text):
    if "\\" not in text and "$$" not in text:
        return text
    text = re.sub(r"\\n(?![a-z])", "\n", text)
    text = re.sub(r"\\[\[\]()]|\$\$", "", text)
    text = re.sub(r"\\(?:text|mathrm|mathbf|textbf|operatorname)\{([^{}]*)\}", r"\1", text)
    for _ in range(4):
        text = re.sub(r"\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}", r"(\1) / (\2)", text)
        text = re.sub(r"([\^_])\{([^{}]*)\}", lambda m: (m.group(1) if m.group(1) == "^" else " ") + (m.group(2) if re.fullmatch(r"\w+", m.group(2)) else f"({m.group(2)})"), text)
    text = re.sub(r"\\(?:left|right|big|Big|quad|qquad|,|;|!)(?![a-z])", " ", text)
    text = re.sub(r"\\([a-zA-Z]+)", lambda m: LATEX.get(m.group(1), m.group(1)), text)
    return re.sub(r"\\([%$&#_{}*|])", r"\1", text)


# ------------------------------------------------------------ inside names and instructions
URL = re.compile(r"(https?://\S+|\S+@\S+|\bwww\.\S+)")
WORDS = [(re.compile(p, re.I if i else 0), to) for p, to, i in (
    (r"\b(?:the )?(?:AMFI RANKING|CALCULATION) FOR THIS QUESTION\b", "the figures", 0),
    (r"\b(?:NO )?LIVE WEB RESULTS\b", "web results", 0), (r"\bNO LIVE (?:AUM )?DATA\b", "no live data", 0),
    (r"\b(?:the )?analysis JSON\b|\banalysis\.[a-zA-Z]+(?:\.[a-zA-Z]+)*", "your scan", 1),
    (r"\b(?:the )?tool(?:'s)? (?:results?|outputs?|responses?|data)\b(?: above)?", "the data", 1))]
TOOL_WORDS = {"sip_calculator": "the SIP calculator", "web_search": "a web search", "fetch_page": "the web page", "rank_funds": "AMFI data", "fund_returns": "AMFI data"}
SECRET = re.compile(r"(?i)\b(?:system prompt|my (?:system )?instructions|(?:these|the|my) guardrails|output contract|developer message|tool[_ ]calls?|function call(?:ing)?)\b")


def _words(name):
    return re.sub(r"\b(?:sip|nav|aum|xirr|cagr|ter|pan|nj)s?\b", lambda m: m.group().upper().replace("SIPS", "SIPs"), name.lower())


def _plain_names(text, tools):
    names = "|".join(sorted(map(re.escape, tools), key=len, reverse=True))
    parts = URL.split(text)
    for i in range(0, len(parts), 2):
        s = parts[i]
        if names:
            s = re.sub(rf"`?\b(?:{names})\((?:[^()\n]|\([^()\n]*\))*\)`?", CUT, s)
            s = re.sub(rf"(?:\b(?:the|a|an) )?`?\b({names})\b`?(?: (?:tool|function)\b)?", lambda m: TOOL_WORDS.get(m.group(1), "the NJ records"), s, flags=re.I)
        for find, to in WORDS:
            s = find.sub(to, s)
        s = re.sub(r"(?<![\w_])[a-z]+(?:_[a-z0-9]+)+(?![\w_])", lambda m: _words(m.group().replace("_", " ")), s)
        s = re.sub(r"(?<!\w)[a-z]{3,}(?:[A-Z][a-z0-9]+)+(?!\w)", lambda m: _words(re.sub(r"(?=[A-Z])", " ", m.group())), s)
        parts[i] = s
    return "".join(parts)


def _key(line):
    return re.sub(r"\W+", " ", line.lower()).strip()


def instruction_lines(*texts):
    """The site's own instructions, to recognise an answer that recites them."""
    return frozenset(k for t in texts for k in map(_key, t.split("\n")) if len(k) >= 50)


def _without_instructions(text, own):
    lines = text.split("\n")
    hits = [i for i, x in enumerate(lines) if _key(x) in own]
    if len(hits) >= 2:  # one line alike can be a fact; several are the prompt
        lines = [x for i, x in enumerate(lines) if i not in hits and not (len(hits) >= 4 and hits[0] < i < hits[-1])]
    return "\n".join("" if SECRET.search(x) and not x.lstrip().startswith("|") and len(SENTENCE.split(x.strip())) == 1 else
                     " ".join(s for s in re.split(r"(?<=[.!?।])\s+", x) if not SECRET.search(s)) if SECRET.search(x) else x for x in lines)


def only_answer(text, tools=(), own=frozenset()):
    """The part of a model's reply meant for the visitor ("" when there is none)."""
    text = (text or "").replace("\r\n", "\n").replace(CUT, "")
    text = _unwrap(text)
    text = FUNCTION_TAG.sub(CUT, text)
    text = DROP_TAGS.sub(CUT, text)
    text = MISTRAL_CALL.sub("", text)
    text = FENCE.sub(_fence, text)
    text = _without_latex(text)  # before objects: \frac{1}{2} is not data
    text = _without_objects(text)
    text = _without_code_lines(text)
    text = _without_markup(text)
    text = _without_planning(text)
    text = _without_instructions(text, own)
    text = _plain_names(text, tools)
    text = re.sub(r"(\|\s*)(?:null|undefined|NaN|nan)(?=\s*\|)", r"\1–", text)
    # "Here is the code:" before something that was taken out
    text = re.sub(rf"(?:(?<=[.!?\n])|^)[^\n.!?|]*:[*\s]*{CUT}", "", text)
    text = re.sub(r"[ \t]*" + CUT, "", text)
    return "" if NOTHING.match(text) else text.strip("\n")
