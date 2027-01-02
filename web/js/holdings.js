/* ==========================================================================
   NJ WealthGenix — every holding in one table, and what changed since the
   last scan. Both are drawn from stored scan results only: no engine run, no
   AI call, nothing sent anywhere.
   ========================================================================== */
(function (root) {
  "use strict";
  const L = root.I18N, t = s => L.t(s), f = (k, v) => L.f(k, v), fmt = n => root.XRayEngine.fmt(n);
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const KINDS = { mf: "Mutual fund", stock: "Stock", ipo: "IPO", bond: "Bond", fd: "FD", gold: "Gold" };
  const round = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
  const SHORT = 8; // rows before "Show all"

  // One row per holding: [{ name, kind, category, nj, value, share, invested, gain, gainPct, ret, flags: [[label, tone]] }].
  // tone: bad | warn | ok. Returns and verdicts are the ones the scan used.
  function rows(a) {
    const C = Object.fromEntries((a.checks || []).map(c => [c.key, c.data || {}]));
    const total = (a.totals && a.totals.value) || 0;
    const perf = (C.performance && C.performance.funds) || [], cost = (C.cost && C.cost.rows) || [], fi = (C.fixedIncome && C.fixedIncome.rows) || [];
    const pairs = (C.overlap && C.overlap.pairs) || [];
    return (a.holdings || []).map(h => {
      const known = h.costKnown !== false && h.invested > 0;
      const p = perf.find(x => x.id === h.id), c = h.kind === "mf" && cost.find(x => x.fund === h.name), d = fi.find(x => x.name === h.name && x.value === h.value) || fi.find(x => x.name === h.name);
      const share = total ? round(h.value / total * 100) : 0, flags = [];
      if (p && p.verdict === "trailing") flags.push(["Behind benchmark", "bad"]);
      if (["stock", "ipo"].includes(h.kind) && share > 10) flags.push(["Large share", share > 20 ? "bad" : "warn"]);
      if (d && d.lowRating) flags.push(["Low rating", "bad"]);
      if (d && d.real < 0) flags.push(["Below inflation", "warn"]);
      if (d && d.beyondGoal) flags.push(["Ends after your goal", "warn"]);
      if (pairs.some(x => x.a === h.name || x.b === h.name)) flags.push(["Overlap", "warn"]);
      if (c && c.extraPerYear > 0) flags.push(["High cost", "warn"]);
      if (!flags.length && p) flags.push([p.verdict === "beating" ? "Beating" : "In line", "ok"]);
      return { name: h.name, kind: h.kind, category: h.category, nj: h.nj, owner: h.owner || "", value: h.value, share, invested: known ? h.invested : null,
        gain: known ? h.value - h.invested : null, gainPct: known ? round((h.value / h.invested - 1) * 100) : null,
        ret: p ? p.cagr3 : d ? d.rate : null, flags };
    });
  }

  let data = [], sort = { k: "value", down: true }, all = false, who = "";
  const COLS = [["name", "Holding"], ["value", "Value"], ["share", "Share"], ["gain", "Gain"], ["ret", "% a year"], ["flags", "What to look at"]];
  const RANK = { bad: 0, warn: 1, ok: 2 };
  const key = (r, k) => (k === "flags" ? (r.flags.length ? RANK[r.flags[0][1]] * 10 - r.flags.length : 99) : r[k]);
  const signed = v => `${v < 0 ? "−" : "+"}₹${fmt(Math.abs(v))}`;

  function draw() {
    const list = data.slice().sort((x, y) => {
      const p = key(x, sort.k), q = key(y, sort.k);
      if (p == null || q == null) return p == null ? (q == null ? 0 : 1) : -1; // unknown figures always last
      return (typeof p === "string" ? p.localeCompare(q) : p - q) * (sort.down ? -1 : 1);
    });
    const shown = all ? list : list.slice(0, SHORT);
    const dash = `<span class="ht-no" title="${esc(t("Not known from your statement"))}">–</span>`;
    $("#holdTable").innerHTML = `<table><thead><tr>${COLS.map(([k, l]) => `<th scope="col" class="c-${k}" aria-sort="${sort.k === k ? (sort.down ? "descending" : "ascending") : "none"}"><button type="button" data-sort="${k}">${esc(t(l))}<i aria-hidden="true"></i></button></th>`).join("")}</tr></thead>
      <tbody>${shown.map(r => `<tr>
        <th scope="row" class="c-name"><b>${esc(r.name)}${r.nj ? ` <em class="nj-tag">NJ</em>` : ""}</b><small>${esc(t(KINDS[r.kind] || "Mutual fund"))}${r.kind === "mf" && r.category ? " · " + esc(t(r.category)) : ""}${r.owner ? " · " + esc(r.owner) : ""}</small></th>
        <td class="c-value" data-l="${esc(t("Value"))}"><b>₹${fmt(r.value)}</b>${r.invested != null ? `<small>${esc(f("hold.invested", { v: fmt(r.invested) }))}</small>` : ""}</td>
        <td class="c-share" data-l="${esc(t("Share"))}">${r.share}%</td>
        <td class="c-gain ${r.gain == null ? "" : r.gain < 0 ? "neg" : "pos"}" data-l="${esc(t("Gain"))}">${r.gain == null ? dash : `<b>${signed(r.gain)}</b><small>${r.gainPct > 0 ? "+" : ""}${String(r.gainPct).replace("-", "−")}%</small>`}</td>
        <td class="c-ret" data-l="${esc(t("% a year"))}">${r.ret == null ? dash : r.ret + "%"}</td>
        <td class="c-flags" data-l="${esc(t("What to look at"))}">${r.flags.length ? r.flags.map(([l, tone]) => `<span class="ht-flag ${tone}">${esc(t(l))}</span>`).join("") : dash}</td></tr>`).join("")}</tbody></table>`;
    const more = $("#holdMore");
    more.hidden = list.length <= SHORT;
    more.textContent = all ? t("Show fewer") : f("hold.all", { n: list.length });
    more.setAttribute("aria-expanded", String(all));
  }

  // Spreadsheet cells that start with = + - @ could run as formulas: a quote in front keeps them text.
  const cell = v => { const s = v == null ? "" : typeof v === "number" ? String(v) : String(v).replace(/^[=+\-@\t\r]/, "'$&"); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = list => "\ufeff" + [["Holding", "Type", "Category", "Invested (₹)", "Current value (₹)", "Gain (₹)", "Gain (%)", "Share", "% a year", "What to look at"].map(t),
    ...list.map(r => [r.name, t(KINDS[r.kind]), r.category ? t(r.category) : "", r.invested, r.value, r.gain, r.gainPct, r.share, r.ret, r.flags.map(x => t(x[0])).join("; ")])].map(x => x.map(cell).join(",")).join("\r\n");

  function render(a) {
    data = rows(a); who = (a.investor && a.investor.name) || ""; all = false; sort = { k: "value", down: true };
    $("#holdCard").hidden = !data.length;
    if (data.length) { $("#holdSub").textContent = f("hold.sub", { n: data.length, v: fmt(a.totals.value) }); draw(); }
  }

  // ------------------------------------------------------------------ since your last scan
  // { days, from, to, diff, value: [old, new], better: [check titles], worse: [...] } between two saved analyses.
  function compare(prev, now) {
    const lost = x => Object.fromEntries((x.checks || []).filter(c => c.max > 0).map(c => [c.key, c]));
    const p = lost(prev), n = lost(now), better = [], worse = [];
    Object.keys({ ...p, ...n }).forEach(k => {
      const d = ((n[k] && n[k].penalty) || 0) - ((p[k] && p[k].penalty) || 0), title = (n[k] || p[k]).title;
      if (d <= -1) better.push([d, title]); else if (d >= 1) worse.push([-d, title]);
    });
    const names = l => l.sort((x, y) => x[0] - y[0]).map(x => x[1]);
    return { from: prev.score, to: now.score, diff: now.score - prev.score, value: [prev.totals.value, now.totals.value], better: names(better), worse: names(worse) };
  }
  let turn = 0;
  async function since(current) {
    const my = ++turn, card = $("#sinceCard"), acc = root.WGAccount;
    card.hidden = true;
    if (!acc || !acc.active || !current.savedId) return;
    const old = await acc.previous(current.analysis.investor.name, current.savedId, current.savedAt).catch(() => null);
    const was = old && old.result && old.result.analysis;
    if (my !== turn || !was || !was.totals || was.score == null) return;
    const c = compare(was, current.analysis), dv = c.value[1] - c.value[0];
    if (!c.diff && Math.abs(dv) < 1 && !c.better.length && !c.worse.length) return; // the same portfolio: nothing to tell
    const part = (l, list, cls) => (list.length ? `<div class="${cls}"><small>${esc(t(l))}</small><b>${list.map(x => esc(t(x))).join(", ")}</b></div>` : "");
    card.innerHTML = `<div class="sc-h"><h4>${esc(t("Since your last scan"))}</h4><small>${esc(L.date(old.createdAt.slice(0, 10)))}</small></div>
      <div class="sc-row">
        <div><small>${esc(t("Score"))}</small><b>${c.from} → ${c.to} <em class="${c.diff > 0 ? "up" : c.diff < 0 ? "down" : ""}">${c.diff > 0 ? "+" : c.diff < 0 ? "−" : "±"}${Math.abs(c.diff)}</em></b></div>
        <div><small>${esc(t("Portfolio value"))}</small><b>₹${fmt(c.value[1])} <em class="${dv < 0 ? "down" : "up"}">${signed(dv)}</em></b></div>
        ${part("Improved", c.better, "good")}${part("Needs more attention now", c.worse, "worse")}
        ${!c.better.length && !c.worse.length ? `<div><small>${esc(t("Checks"))}</small><b>${esc(t("No big change"))}</b></div>` : ""}
      </div>`;
    card.hidden = false;
  }

  function init() {
    $("#holdTable").addEventListener("click", e => {
      const b = e.target.closest("[data-sort]"); if (!b) return;
      const k = b.dataset.sort;
      sort = { k, down: sort.k === k ? !sort.down : !["name", "flags"].includes(k) };
      draw(); $(`#holdTable [data-sort="${k}"]`).focus({ preventScroll: true });
    });
    $("#holdMore").onclick = () => { all = !all; draw(); };
    $("#holdCsv").onclick = () => {
      const url = URL.createObjectURL(new Blob([csv(data)], { type: "text/csv;charset=utf-8" })), a = document.createElement("a");
      a.href = url; a.download = "wealthgenix-holdings.csv"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    };
    // The PDF lists every holding, whatever is open on the screen.
    let was = null;
    addEventListener("beforeprint", () => { if (data.length && was === null) { was = all; all = true; draw(); } });
    addEventListener("afterprint", () => { if (was !== null) { all = was; was = null; draw(); } });
  }

  root.XRayHoldings = { init, render, since, rows, compare, csv };
  if (typeof module !== "undefined") module.exports = root.XRayHoldings;
})(typeof window !== "undefined" ? window : globalThis);
