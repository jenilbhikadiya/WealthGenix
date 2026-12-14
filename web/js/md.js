/* ==========================================================================
   NJ WealthGenix — chat answer formatting
   XRayMarkdown.render(el, text) shows an answer as short, structured blocks:
     # / ## / ### heading      -> small heading
     - item, * item, • item    -> bullet list
     1. item, 1) item          -> numbered list (keeps the model's numbers)
     | a | b |  table rows     -> table (first row is the header when a
                                  |---| row follows it); scrolls sideways
     **bold**, [text](https://…), bare https://… links
   Everything is built from DOM nodes and text nodes: the model's text is
   never parsed as HTML, so a reply cannot inject markup or script.
   It is safe to call on every streamed piece: the element is rebuilt from
   the whole text each time, and a half-finished row or list still shows.
   A small model often squeezes a list into one line ("1. A 2. B 3. C" or
   "• A • B • C"); such a line is split back into a list.
   ========================================================================== */
(function (root) {
  "use strict";
  const BULLET = /^\s*(?:[-*+•▪◦])\s+(.*)$/;
  const NUMBER = /^\s*(\d{1,2})[.)]\s+(.*)$/;
  const HEADING = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/;
  const RULE = /^\s*([-*_=])(\s*\1){2,}\s*$/;
  const TABLE_ROW = /^\s*\|.*\|?\s*$/;
  const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
  // **bold**, [text](url), or a bare url (trailing punctuation left out).
  const INLINE = /(\*\*[^*\n]+?\*\*|__[^_\n]+?__|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s<>()|]*[^\s<>()|.,;:!?'"])/;

  const NUMERIC = /^[₹$+\-−]?\s?[\d.,]+\s?(%|cr|crore|lakh|L|K|Cr\.?|cr\.)?$/i;
  function el(tag, cls) { const d = document.createElement(tag); if (cls) d.className = cls; return d; }
  function link(href, label, title) {
    const a = el("a", "src-link");
    a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer"; a.title = title || href;
    a.textContent = label;
    return a;
  }
  const site = url => url.replace(/^https?:\/\/(www\.)?/, "").split("/")[0];

  // Inline formatting into parent, as text nodes, <strong> and <a>.
  function inline(parent, text) {
    String(text).split(INLINE).forEach((part, i) => {
      if (!part) return;
      if (i % 2 === 0) { parent.appendChild(document.createTextNode(part.replace(/`([^`\n]+)`/g, "$1"))); return; }
      if (/^(\*\*|__)/.test(part)) { const b = el("strong"); inline(b, part.slice(2, -2)); parent.appendChild(b); return; }
      const m = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(part);
      if (m) parent.appendChild(link(m[2], m[1], m[2]));
      else parent.appendChild(link(part, site(part), part));
    });
    return parent;
  }

  // "Intro: 1. A 2. B 3. C" on one line -> ["Intro:", "1. A", "2. B", "3. C"].
  // Only a run that counts up from 1 (at least 3 items) is split, so a
  // sentence like "costs 1.2% vs 0.5%" or "in 2 years" is left alone.
  function splitRun(line) {
    const marks = [];
    const rx = /(^|\s)(\d{1,2})[.)]\s+(?=\S)/g;
    let m, want = 1;
    while ((m = rx.exec(line))) {
      if (+m[2] === want) { marks.push(m.index + m[1].length); want++; }
    }
    if (marks.length >= 3) {
      const out = [], head = line.slice(0, marks[0]).trim();
      if (head) out.push(head);
      marks.forEach((p, i) => out.push(line.slice(p, marks[i + 1]).trim()));
      return out;
    }
    const bullets = line.split(/\s+•\s+/);
    if (bullets.length >= 3) {
      const first = bullets.shift().replace(/^\s*•\s*/, "").trim();
      const out = /^\s*•/.test(line) ? ["• " + first] : (first ? [first] : []);
      return out.concat(bullets.map(b => "• " + b.trim()));
    }
    return [line];
  }

  function cells(row) {
    return row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(c => c.trim());
  }

  function table(rows) {
    const wrap = el("div", "md-table-wrap");
    const tbl = el("table", "md-table");
    const hasHead = rows.length > 1 && TABLE_SEP.test(rows[1]);
    const body = rows.filter((r, i) => !(hasHead && i === 1) && !TABLE_SEP.test(r));
    let tb = null;
    body.forEach((r, i) => {
      const head = hasHead && i === 0;
      if (head) { const th = el("thead"); tbl.appendChild(th); tb = th; }
      else if (!tb || tb.tagName === "THEAD") { tb = el("tbody"); tbl.appendChild(tb); }
      const tr = el("tr");
      cells(r).forEach(c => {
        const td = inline(el(head ? "th" : "td"), c);
        if (!head && NUMERIC.test(c)) td.className = "num"; // ₹91,200 cr, 24.8%, 3: kept on one line
        tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
    wrap.appendChild(tbl);
    return wrap;
  }

  function render(target, text) {
    target.textContent = "";
    target.classList.add("md");
    const lines = [];
    String(text || "").replace(/\r/g, "").split("\n").forEach(l => {
      if (TABLE_ROW.test(l) || BULLET.test(l) || HEADING.test(l)) lines.push(l);
      else splitRun(l).forEach(x => lines.push(x));
    });
    let list = null, para = null, rows = null;
    const endList = () => { list = null; };
    const endPara = () => { para = null; };
    const endTable = () => { if (rows) { target.appendChild(table(rows)); rows = null; } };
    for (const raw of lines) {
      const line = raw.replace(/\s+$/, "");
      if (TABLE_ROW.test(line) && line.trim().startsWith("|")) { endList(); endPara(); (rows = rows || []).push(line); continue; }
      endTable();
      if (!line.trim()) { endList(); endPara(); continue; }
      if (RULE.test(line)) { endList(); endPara(); continue; }
      let m;
      if ((m = HEADING.exec(line))) { endList(); endPara(); target.appendChild(inline(el("div", "md-h"), m[1])); continue; }
      if ((m = BULLET.exec(line))) {
        endPara();
        if (!list || list.tagName !== "UL") { list = el("ul", "md-list"); target.appendChild(list); }
        list.appendChild(inline(el("li"), m[1]));
        continue;
      }
      if ((m = NUMBER.exec(line))) {
        endPara();
        if (!list || list.tagName !== "OL") { list = el("ol", "md-list"); list.start = +m[1]; target.appendChild(list); }
        const li = inline(el("li"), m[2]); li.value = +m[1]; list.appendChild(li);
        continue;
      }
      // A plain line right under a list item continues that item (wrapped text).
      if (list && /^\s{2,}\S/.test(raw)) { const li = list.lastChild; li.appendChild(document.createElement("br")); inline(li, line.trim()); continue; }
      endList();
      if (para) para.appendChild(document.createElement("br"));
      else { para = el("p"); target.appendChild(para); }
      inline(para, line.trim());
    }
    endTable();
    return target;
  }

  // Plain text of an answer as the visitor reads it (for copy, history, tests).
  function plain(text) {
    const d = document.createElement("div");
    render(d, text);
    return d.textContent;
  }

  root.XRayMarkdown = { render, plain, splitRun };
})(typeof window !== "undefined" ? window : globalThis);
