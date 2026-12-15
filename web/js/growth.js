/* ==========================================================================
   NJ WealthGenix — "Your portfolio vs the market" growth chart
   Line chart of how ₹100 grew over 1M / 6M / 1Y / 3Y / 5Y for the investor's
   portfolio and the Nifty 50, Midcap 150, Smallcap 250, Next 50 and 500.

   Index lines come from the AMFI NAV history of index funds that track each
   index (server: marketdata.growth, /api/growth). The portfolio line holds
   today's mix over the whole period: holdings with an AMFI NAV history use it;
   the rest follow their category's index, tilted to match their own 3-year
   return, and the chart says so. When live data is unavailable every line is
   simulated from typical index returns and the chart is labelled
   "Illustrative".
   ========================================================================== */
(function (root) {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const L = () => root.I18N;
  const t = s => (L() ? L().t(s) : s);
  const f = (k, v) => (L() ? L().f(k, v) : k);
  const DAY = 864e5, YEAR = 365.25 * DAY;

  // Colour follows the series (css --v1..--v6, validated light and dark).
  const INDEX = [
    { key: "nifty50", name: "Nifty 50", slot: 2 },
    { key: "midcap150", name: "Nifty Midcap 150", slot: 3 },
    { key: "smallcap250", name: "Nifty Smallcap 250", slot: 4 },
    { key: "next50", name: "Nifty Next 50", slot: 5 },
    { key: "nifty500", name: "Nifty 500", slot: 6 },
  ];
  const PERIODS = [["1M", 1 / 12], ["6M", 0.5], ["1Y", 1], ["3Y", 3], ["5Y", 5]];
  const CAT_INDEX = {
    "Large Cap": "nifty50", Index: "nifty50", "Mid Cap": "midcap150", "Small Cap": "smallcap250",
    "Flexi Cap": "nifty500", "Multi Cap": "nifty500", "Large & Mid Cap": "nifty500", Focused: "nifty500",
    Value: "nifty500", ELSS: "nifty500", Thematic: "nifty500",
  };

  // ------------------------------------------------------------ series math
  const toSeries = pts => pts.map(([d, v]) => ({ t: Date.parse(d + "T00:00:00"), v: +v })).filter(p => p.v > 0 && !isNaN(p.t)).sort((a, b) => a.t - b.t);
  function at(s, time) { // value on or before `time` (null before the first point)
    if (!s.length || time < s[0].t) return null;
    let lo = 0, hi = s.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (s[m].t <= time) lo = m; else hi = m - 1; }
    return s[lo].v;
  }

  // Deterministic simulated index paths (only used when live data is unavailable).
  function simulate() {
    let seed = 20261215;
    const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
    const spec = { nifty50: [0.12, 0.13], midcap150: [0.17, 0.16], smallcap250: [0.16, 0.19], next50: [0.14, 0.16], nifty500: [0.13, 0.14] };
    const end = new Date(); end.setHours(0, 0, 0, 0);
    const days = [];
    for (let d = new Date(end.getTime() - 5 * YEAR - 7 * DAY); d <= end; d = new Date(d.getTime() + DAY)) if (d.getDay() % 6) days.push(d.getTime());
    const out = {};
    Object.keys(spec).forEach(k => out[k] = [{ t: days[0], v: 100 }]);
    for (let i = 1; i < days.length; i++) {
      const common = gauss();
      for (const [k, [mu, sd]] of Object.entries(spec)) {
        const z = 0.85 * common + Math.sqrt(1 - 0.85 * 0.85) * gauss();
        const prev = out[k][i - 1].v;
        out[k].push({ t: days[i], v: prev * Math.exp(Math.log(1 + mu) / 252 - sd * sd / 504 + sd / Math.sqrt(252) * z) });
      }
    }
    // Weekly points before the last 60 days, like the server.
    const recent = end.getTime() - 60 * DAY;
    for (const k of Object.keys(out)) out[k] = out[k].filter((p, i, a) => p.t >= recent || i === a.length - 1 || new Date(p.t).getDay() === 5);
    return out;
  }

  // One growth function per holding: its own NAV history when we have it,
  // otherwise its category index tilted to its own 3-year return.
  function holdingFns(holdings, idx, funds, cfg) {
    const end = idx.nifty50[idx.nifty50.length - 1].t;
    const list = holdings.filter(h => h.value > 0).map(h => {
      const cf = (cfg.funds || []).find(x => x.id === h.id) || {};
      const cagr = h.rate ?? cf.cagr3 ?? (h.kind === "mf" && h.equity < 0.3 ? 7 : 11);
      const yrs = time => (time - end) / YEAR;
      let proxy;
      const fixed = ["fd", "bond", "gold"].includes(h.kind) || (h.kind === "mf" && (h.equity ?? 1) < 0.05);
      if (fixed) proxy = time => Math.pow(1 + cagr / 100, yrs(time));
      else {
        const ix = idx[CAT_INDEX[h.category]] || idx[h.kind === "mf" ? "nifty50" : "nifty500"] || idx.nifty50;
        const last = ix[ix.length - 1].v, e = Math.max(0, Math.min(1, h.equity ?? 1));
        const base = time => { const v = at(ix, time); return v == null ? null : e * v / last + (1 - e) * Math.pow(1.07, yrs(time)); };
        const b3 = base(end - 3 * YEAR);
        const k = b3 ? Math.log(1 + cagr / 100) - Math.log(Math.pow(1 / b3, 1 / 3)) : 0;
        proxy = time => { const b = base(time); return b == null ? null : b * Math.exp(k * yrs(time)); };
      }
      const own = funds[h.id] ? toSeries(funds[h.id]) : null;
      return { w: h.value, own, proxy, name: h.name };
    });
    return { list, end };
  }

  // Portfolio growth from t0, holding today's weights from the start.
  function portfolio(fns, t0, times) {
    let usedProxy = 0;
    const parts = fns.list.map(h => {
      const own0 = h.own && at(h.own, t0);
      if (own0) return { w: h.w, fn: time => at(h.own, time) / own0 };
      const p0 = h.proxy(t0);
      if (!p0) return null;
      usedProxy++;
      return { w: h.w, fn: time => (h.proxy(time) ?? p0) / p0 };
    }).filter(Boolean);
    const W = parts.reduce((s, p) => s + p.w, 0) || 1;
    return { values: times.map(time => (parts.reduce((s, p) => s + p.w * p.fn(time), 0) / W - 1) * 100), usedProxy, total: fns.list.length };
  }

  // ------------------------------------------------------------ drawing
  const fmtPct = v => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(Math.abs(v) >= 100 ? 0 : 1)}%`;
  function niceTicks(lo, hi, n = 5) {
    const span = hi - lo || 1, raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) || 10 * mag;
    const a = Math.floor(lo / step) * step, out = [];
    for (let v = a; v <= hi + step * 0.001; v += step) out.push(Math.round(v * 1000) / 1000);
    if (out[out.length - 1] < hi) out.push(out[out.length - 1] + step);
    return out;
  }
  const dateFmt = (time, short) => new Date(time).toLocaleDateString(L() ? L().locale() : "en-IN", short ? { day: "numeric", month: "short" } : { month: "short", year: "2-digit" });

  function mount(el, a, cfg) {
    if (!el) return;
    const token = el.dataset.token = String(Math.random());
    const done = (data, live) => { if (el.isConnected && el.dataset.token === token) build(el, a, cfg, data, live); };
    const D = root.XRayData;
    (D && D.growth ? D.growth(a.holdings) : Promise.reject(new Error("no data layer")))
      .then(j => {
        const idx = {};
        for (const [k, v] of Object.entries(j.indices || {})) { const s = toSeries(v.points || []); if (s.length > 5) idx[k] = s; }
        if (!idx.nifty50) throw new Error("no Nifty 50 series");
        done({ idx, funds: j.funds || {}, asOf: j.asOf, proxies: j.indices }, true);
      })
      .catch(e => { console.info("[WealthGenix] growth chart: live index data unavailable, drawing illustrative lines:", e.message); done({ idx: simulate(), funds: {}, asOf: null }, false); });
  }

  function build(el, a, cfg, data, live) {
    const idx = data.idx;
    const fns = holdingFns(a.holdings, idx, data.funds, cfg);
    const avail = INDEX.filter(x => idx[x.key]);
    // Start with the Nifty 50 plus the indices that match what this portfolio holds.
    const cats = new Set(a.holdings.map(h => h.category));
    const on = new Set(["nifty50"]);
    if (cats.has("Mid Cap")) on.add("midcap150");
    if (cats.has("Small Cap")) on.add("smallcap250");
    if (on.size === 1) on.add("nifty500");
    const grid = idx.nifty50.map(p => p.t);
    const maxYears = (grid[grid.length - 1] - grid[0]) / YEAR;
    const periods = PERIODS.filter(([, y]) => y <= maxYears + 0.05);
    let period = periods.find(p => p[0] === "3Y") ? "3Y" : periods[periods.length - 1][0];

    el.innerHTML = `
      <div class="gr-controls">
        <div class="seg" role="tablist" aria-label="${esc(t("Period"))}">${periods.map(([p]) => `<button type="button" role="tab" data-p="${p}" aria-selected="${p === period}">${p}</button>`).join("")}</div>
        <div class="gr-toggles" aria-label="${esc(t("Compare with"))}"><span class="gr-lbl">${t("Compare with")}</span>${avail.map(x => `<button type="button" class="gr-chip" data-k="${x.key}" aria-pressed="${on.has(x.key)}" style="--c:var(--v${x.slot})"><i></i>${esc(x.name)}</button>`).join("")}</div>
      </div>
      ${live ? "" : `<p class="gr-illus"><b>${t("Illustrative")}</b> ${t("Live index data is not available right now, so these lines are simulated from typical index returns. They are not real past performance.")}</p>`}
      <div class="gr-plot"><svg class="gr-svg" role="img"></svg><div class="gr-tip" hidden></div></div>
      <div class="gr-tiles"></div>
      <p class="c-cap gr-sum"></p>
      <p class="gr-note"></p>`;

    let view = null;
    const plot = $(".gr-plot", el), svg = $(".gr-svg", el), tip = $(".gr-tip", el);

    function compute() {
      const years = PERIODS.find(p => p[0] === period)[1];
      const tEnd = grid[grid.length - 1], t0 = tEnd - years * YEAR;
      let i0 = grid.findIndex(x => x >= t0); if (i0 > 0 && grid[i0] > t0) i0--; if (i0 < 0) i0 = 0;
      const times = grid.slice(i0), start = times[0];
      const pf = portfolio(fns, start, times);
      const series = [{ key: "you", name: t("Your portfolio"), slot: 1, values: pf.values, you: true }]
        .concat(avail.filter(x => on.has(x.key)).map(x => { const s = idx[x.key], b = at(s, start); return { ...x, values: times.map(time => (at(s, time) / b - 1) * 100) }; }));
      return { times, series, pf, years };
    }

    function draw(animate) {
      view = compute();
      const { times, series } = view;
      const W = Math.max(300, plot.clientWidth || 600), H = W < 520 ? 230 : 300;
      const m = { l: 46, r: 12, t: 12, b: 26 };
      const all = series.flatMap(s => s.values).filter(v => isFinite(v));
      const ticks = niceTicks(Math.min(0, ...all), Math.max(0, ...all), W < 520 ? 4 : 5);
      const y0 = ticks[0], y1 = ticks[ticks.length - 1];
      const x = i => m.l + (W - m.l - m.r) * (times.length > 1 ? (times[i] - times[0]) / (times[times.length - 1] - times[0]) : 0);
      const y = v => m.t + (H - m.t - m.b) * (1 - (v - y0) / (y1 - y0 || 1));
      const short = view.years <= 0.5;
      // Date labels evenly spaced in time (points are weekly, then daily for the last 60 days).
      const nx = W < 520 ? 4 : 6, xt = [], span = times[times.length - 1] - times[0];
      for (let k = 0; k < nx; k++) { const want = times[0] + span * k / (nx - 1); let bi = 0; times.forEach((tt, i) => { if (Math.abs(tt - want) < Math.abs(times[bi] - want)) bi = i; }); if (!xt.includes(bi)) xt.push(bi); }
      const path = s => s.values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      svg.setAttribute("width", W); svg.setAttribute("height", H);
      svg.setAttribute("aria-label", series.map(s => `${s.name} ${fmtPct(s.values[s.values.length - 1])}`).join(", "));
      // Portfolio drawn last so it sits on top.
      const order = series.slice(1).concat(series[0]);
      svg.innerHTML = `
        <g class="gr-grid">${ticks.map(v => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" class="${v === 0 ? "zero" : ""}"/><text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${v}%</text>`).join("")}</g>
        <g class="gr-x">${xt.map(i => `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === 0 ? "start" : i === times.length - 1 ? "end" : "middle"}">${esc(dateFmt(times[i], short))}</text>`).join("")}</g>
        <g class="gr-lines${animate ? " draw" : ""}">${order.map(s => `<path d="${path(s)}" pathLength="1" class="${s.you ? "you" : ""}" style="stroke:var(--v${s.slot})"/>`).join("")}</g>
        <g class="gr-hover" hidden><line class="gr-cross" y1="${m.t}" y2="${H - m.b}"/>${order.map(s => `<circle r="4" style="fill:var(--v${s.slot})" data-k="${s.key}"/>`).join("")}</g>
        <rect class="gr-hit" x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}"/>`;
      if (animate) requestAnimationFrame(() => requestAnimationFrame(() => svg.querySelector(".gr-lines").classList.add("go")));

      const hover = svg.querySelector(".gr-hover");
      const move = ev => {
        const r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) * (W / r.width);
        let best = 0, bd = Infinity;
        for (let i = 0; i < times.length; i++) { const d = Math.abs(x(i) - px); if (d < bd) { bd = d; best = i; } }
        hover.hidden = false;
        hover.querySelector("line").setAttribute("x1", x(best)); hover.querySelector("line").setAttribute("x2", x(best));
        order.forEach(s => { const c = hover.querySelector(`circle[data-k="${s.key}"]`); c.setAttribute("cx", x(best)); c.setAttribute("cy", y(s.values[best])); });
        tip.hidden = false;
        tip.innerHTML = `<b>${esc(new Date(times[best]).toLocaleDateString(L() ? L().locale() : "en-IN", { day: "numeric", month: "short", year: "numeric" }))}</b>
          ${series.map(s => `<span><i style="background:var(--v${s.slot})"></i>${esc(s.name)}<em>${fmtPct(s.values[best])}</em></span>`).join("")}`;
        const left = x(best) / W * r.width, tw = tip.offsetWidth;
        tip.style.left = Math.max(0, Math.min(r.width - tw, left + (left > r.width / 2 ? -tw - 14 : 14))) + "px";
      };
      const hit = svg.querySelector(".gr-hit");
      hit.addEventListener("pointermove", move);
      hit.addEventListener("pointerdown", move);
      hit.addEventListener("pointerleave", () => { hover.hidden = true; tip.hidden = true; });

      // Period-return tiles and a plain-language sentence.
      const last = s => s.values[s.values.length - 1];
      $(".gr-tiles", el).innerHTML = series.map(s => `<div class="gr-tile${s.you ? " you" : ""}"><small><i style="background:var(--v${s.slot})"></i>${esc(s.name)}</small><b class="${last(s) >= 0 ? "pos" : "neg"}">${fmtPct(last(s))}</b><span>${t("over")} ${esc(period)}</span></div>`).join("");
      const n50 = series.find(s => s.key === "nifty50");
      $(".gr-sum", el).textContent = n50 ? f("gr.sum", { p: period, y: fmtPct(last(series[0])), n: fmtPct(last(n50)) }) : "";
      const pf = view.pf;
      const src = live ? f("gr.src", { d: data.asOf ? L().date(data.asOf) : "" }) : t("Simulated index paths for illustration only.");
      const est = pf.usedProxy ? " " + f("gr.est", { n: pf.usedProxy, m: pf.total }) : "";
      $(".gr-note", el).textContent = `${t("Your portfolio line holds today's mix over the whole period.")}${est} ${src} ${t("Past performance does not guarantee future returns.")}`;
    }

    el.querySelector(".seg").addEventListener("click", e => {
      const b = e.target.closest("button[data-p]"); if (!b) return;
      period = b.dataset.p;
      el.querySelectorAll(".seg button").forEach(x => x.setAttribute("aria-selected", String(x === b)));
      draw(true);
    });
    el.querySelector(".gr-toggles").addEventListener("click", e => {
      const b = e.target.closest("button[data-k]"); if (!b) return;
      const k = b.dataset.k;
      if (on.has(k)) on.delete(k); else on.add(k); // colours stay with each index
      b.setAttribute("aria-pressed", String(on.has(k)));
      draw(false);
    });
    draw(true);
    let w = plot.clientWidth;
    if (root.ResizeObserver) new ResizeObserver(() => { if (Math.abs(plot.clientWidth - w) > 8) { w = plot.clientWidth; draw(false); } }).observe(plot);
  }

  root.XRayGrowth = { mount, simulate };
})(window);
