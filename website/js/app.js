/* ==========================================================================
   NJ Wealth X-Ray — app controller
   URL options (handy for demos and the video):
     ?sample=riya&autorun=1   run a sample investor straight away
     ?demo=1                  force the deterministic offline AI writer
     ?fast=1                  shorten the scanning animation
   ========================================================================== */
(function () {
  "use strict";
  const CFG = window.XRAY_CONFIG, E = window.XRayEngine, AI = window.XRayAI, M = window.Motion;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const fmt = E.fmt;
  const params = new URLSearchParams(location.search);
  const FAST = params.get("fast") === "1";
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let current = null; // { input, analysis, ai, partner }
  let chatHistory = [];

  // ---------------------------------------------------------- app links
  // Android browser -> Play Store, iPhone/iPad -> App Store, desktop -> NJ E-Wealth web.
  // Override for testing with ?device=android|ios|web.
  function platform() {
    const forced = params.get("device");
    if (["android", "ios", "web"].includes(forced)) return forced;
    const ua = navigator.userAgent || "";
    if (/Android/i.test(ua)) return "android";
    // iPadOS 13+ reports itself as a Mac, so also check for touch.
    if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
    return "web";
  }
  function appLink() { return CFG.appLinks[platform()] || CFG.appLinks.web; }
  function appLabel() { return platform() === "web" ? "Open NJ E-Wealth" : "Get NJ E-Wealth app"; }
  function wireStoreLinks(scope = document) {
    $$("[data-app]", scope).forEach(a => { a.href = CFG.appLinks[a.dataset.app] || appLink(); });
  }

  // ---------------------------------------------------------- AI status pill
  async function initAI() {
    const s = await AI.health();
    const pill = $("#aiPill");
    pill.classList.toggle("live", s.live);
    pill.querySelector("span").textContent = s.live ? `AI live · ${s.model}` : "AI · demo mode";
    pill.title = s.live ? "Connected to the hosted model" : "No model configured: using the built-in offline writer";
  }

  // ---------------------------------------------------------- tabs
  function initTabs() {
    const ink = $(".tab-ink");
    const move = btn => { ink.style.left = btn.offsetLeft + "px"; ink.style.width = btn.offsetWidth + "px"; };
    $$(".tab").forEach(btn => btn.addEventListener("click", () => {
      $$(".tab").forEach(b => b.classList.toggle("active", b === btn));
      $$(".panel").forEach(p => p.classList.toggle("active", p.dataset.panel === btn.dataset.tab));
      move(btn);
    }));
    const set = () => move($(".tab.active"));
    addEventListener("resize", set); document.fonts && document.fonts.ready.then(set); setTimeout(set, 100);
  }

  // ---------------------------------------------------------- samples
  function initSamples() {
    $("#sampleGrid").innerHTML = CFG.samples.map((s, i) => {
      const a = E.analyse(s, CFG);
      const chip = a.status === "nj_client" ? `<span class="nj-chip">NJ client</span>` : a.status === "mixed" ? `<span class="nj-chip">${a.njShare}% NJ</span>` : `<span class="non-chip">Not with NJ</span>`;
      return `<button class="sample reveal tilt" style="--d:${i * .1}s" data-sample="${s.id}">
        <span class="go"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>
        <span class="avatar">${s.avatar}</span>
        <h3>${esc(s.name)}, ${s.age}</h3>
        <p>${esc(s.tagline)}</p>
        <div class="meta">${chip}<span>₹${fmt(a.totals.value)}</span><span>${s.holdings.length} holdings</span><span>${esc(s.goal.name)} · ${s.goal.years}y</span></div>
      </button>`;
    }).join("");
    $$("#sampleGrid .reveal").forEach(M.observe); M.tilt($("#sampleGrid"));
    document.addEventListener("click", e => {
      const b = e.target.closest("[data-sample]");
      if (!b) return;
      const s = CFG.samples.find(x => x.id === b.dataset.sample);
      if (s) run(structuredClone(s));
    });
  }

  // ---------------------------------------------------------- manual form
  function fundOptions(sel) {
    const opt = f => `<option value="${f.id}" ${f.id === sel ? "selected" : ""}>${esc(f.name)} · ${esc(f.category)}</option>`;
    return `<optgroup label="NJ Mutual Fund">${CFG.funds.filter(f => f.nj).map(opt).join("")}</optgroup>
            <optgroup label="Other funds">${CFG.funds.filter(f => !f.nj).map(opt).join("")}</optgroup>`;
  }
  const KINDS = { mf: "Mutual fund", stock: "Stock", ipo: "IPO", bond: "Bond", fd: "FD", gold: "Gold" };
  const RATINGS = ["Bank", "Govt", "AAA", "AA", "A", "BBB", "Below BBB", "Unrated"];
  function addRow(h = { fund: "apex-blue", invested: 200000, value: 240000, years: 3 }) {
    const kind = h.kind || "mf";
    const row = document.createElement("div");
    row.className = "h-row";
    row.dataset.kind = kind;
    row.innerHTML = `<select name="kind" aria-label="Type">${Object.entries(KINDS).map(([k, l]) => `<option value="${k}" ${k === kind ? "selected" : ""}>${l}</option>`).join("")}</select>
      <span class="h-name"><select name="fund" aria-label="Fund">${fundOptions(h.fund)}</select><input name="name" placeholder="Name, e.g. HDFC Bank / SBI FD" value="${esc(h.name || "")}" /></span>
      <input name="invested" type="number" min="1000" step="1000" value="${h.invested}" required aria-label="Invested" />
      <input name="value" type="number" min="0" step="1000" value="${h.value}" required aria-label="Current value" />
      <input name="years" type="number" min="0.1" max="40" step="0.1" value="${h.years}" required aria-label="Years held" />
      <button type="button" class="rm" aria-label="Remove">×</button>
      <div class="h-extra">
        <label class="x-rate">Rate %<input name="rate" type="number" step="0.05" value="${h.rate ?? 7}" /></label>
        <label class="x-rating">Rating<select name="rating">${RATINGS.map(r => `<option ${r === (h.rating || (kind === "fd" ? "Bank" : "AAA")) ? "selected" : ""}>${r}</option>`).join("")}</select></label>
        <label class="x-mat">Matures in (yrs)<input name="maturity" type="number" min="0" step="0.5" value="${h.maturity ?? 3}" /></label>
        <label class="check x-nj"><input type="checkbox" name="viaNJ" ${h.viaNJ ? "checked" : ""} /> Held via NJ</label>
      </div>`;
    const kindSel = row.querySelector("[name=kind]");
    kindSel.onchange = () => { row.dataset.kind = kindSel.value; };
    row.querySelector(".rm").onclick = () => { if ($$(".h-row").length > 1) row.remove(); };
    $("#holdingRows").appendChild(row);
  }
  function readRow(r) {
    const kind = $("[name=kind]", r).value, num = n => +$(`[name=${n}]`, r).value;
    const base = { invested: num("invested"), value: num("value"), years: num("years") };
    if (kind === "mf") return { fund: $("[name=fund]", r).value, ...base };
    const name = $("[name=name]", r).value.trim() || KINDS[kind];
    const out = { kind, name, issuer: name.replace(/\s+(FD|bond|IPO)$/i, ""), viaNJ: $("[name=viaNJ]", r).checked, ...base };
    if (kind === "fd" || kind === "bond") Object.assign(out, { rate: num("rate"), rating: $("[name=rating]", r).value, maturity: num("maturity") });
    return out;
  }
  function refreshFundSelects() {
    $$(".h-row select[name=fund]").forEach(sel => { const v = sel.value; sel.innerHTML = fundOptions(v); });
  }
  function initLiveSearch() {
    const input = $("#fundSearch"), list = $("#fundResults");
    let t, seq = 0;
    input.addEventListener("input", () => {
      clearTimeout(t);
      const q = input.value.trim();
      if (q.length < 3) { list.hidden = true; return; }
      t = setTimeout(async () => {
        const my = ++seq;
        list.hidden = false; list.innerHTML = "<li>Searching AMFI schemes…</li>";
        try {
          const rows = await window.XRayData.search(q);
          if (my !== seq) return;
          list.innerHTML = rows.length ? rows.map(r => `<li data-code="${r.code}">${esc(r.name)}<small>#${r.code}</small></li>`).join("") : "<li>No matching scheme</li>";
        } catch (_) { list.innerHTML = "<li>Live search needs the X-Ray server and internet access.</li>"; }
      }, 300);
    });
    list.addEventListener("click", async e => {
      const li = e.target.closest("li[data-code]"); if (!li) return;
      list.innerHTML = "<li>Loading NAV history…</li>";
      try {
        const f = await window.XRayData.addScheme(+li.dataset.code);
        refreshFundSelects();
        addRow({ fund: f.id, invested: 100000, value: 100000, years: 3 });
        toast(`Added ${f.name} · ${f.cagr3}% 3-yr return (AMFI, ${window.XRayData.fmtDate(f.asOf)})`);
        input.value = ""; list.hidden = true;
      } catch (_) { list.innerHTML = "<li>Could not load this scheme. Try again.</li>"; }
    });
    document.addEventListener("click", e => { if (!e.target.closest("#liveSearch")) list.hidden = true; });
  }

  function initManual() {
    initLiveSearch();
    [{ fund: "apex-blue", invested: 300000, value: 360000, years: 3 },
     { kind: "fd", name: "SBI FD", rating: "Bank", rate: 6.5, maturity: 2, invested: 300000, value: 320000, years: 1 },
     { fund: "zenith-value", invested: 200000, value: 212000, years: 3 },
     { fund: "nj-flexi", invested: 150000, value: 215000, years: 3 }].forEach(addRow);
    $("#addRow").onclick = () => addRow({ fund: "nj-elss", invested: 100000, value: 120000, years: 2 });
    $("#manualForm").addEventListener("submit", e => {
      e.preventDefault();
      const f = new FormData(e.target);
      const name = (f.get("name") || "Investor").toString().trim();
      run({
        id: "manual", name, age: +f.get("age"), city: f.get("city"),
        avatar: name.split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase(),
        goal: { name: f.get("goalName") || "My goal", amount: +f.get("goalAmount"), years: +f.get("goalYears") },
        sip: +f.get("sip"),
        taxSlab: +f.get("taxSlab"),
        holdings: $$(".h-row").map(readRow),
      });
    });
  }

  // ---------------------------------------------------------- AA mock
  function initAA() {
    $("#aaBtn").onclick = () => {
      const m = $("#aaMobile").value.replace(/\D/g, "");
      if (m.length !== 10) { toast("Enter a 10-digit mobile number"); $("#aaMobile").focus(); return; }
      toast("Consent approved · fetching statements from CAMS & KFintech");
      setTimeout(() => run(structuredClone(CFG.samples[0]), { aa: true }), 900);
    };
  }

  // ---------------------------------------------------------- scanning
  const STEPS = ["Reading holdings", "Checking costs vs category", "Measuring fund overlap", "Comparing returns with Nifty 50", "Testing allocation and goal", "Writing your AI report"];
  async function scanAnimation(aiPromise) {
    const ov = $("#scanOverlay"), list = $("#scanSteps"), bar = $("#scanBar");
    list.innerHTML = STEPS.map(s => `<li><i></i>${s}</li>`).join("");
    bar.style.width = "0"; ov.hidden = false; document.body.style.overflow = "hidden";
    const lis = $$("li", list), step = FAST ? 180 : 620;
    for (let i = 0; i < lis.length; i++) {
      lis[i].classList.add("on");
      if (i === lis.length - 1) await aiPromise; // the AI step waits for the model
      await wait(step);
      lis[i].classList.remove("on"); lis[i].classList.add("done");
      bar.style.width = ((i + 1) / lis.length) * 100 + "%";
    }
    await wait(FAST ? 100 : 350);
    ov.hidden = true; document.body.style.overflow = "";
  }
  const wait = ms => new Promise(r => setTimeout(r, ms));

  async function run(input) {
    if (!input.holdings.length) return toast("Add at least one holding");
    const analysis = E.analyse(input, CFG);
    const aiPromise = AI.explain(analysis);
    await scanAnimation(aiPromise);
    const ai = await aiPromise;
    const partner = CFG.partners.find(p => p.city.toLowerCase() === String(input.city || "").toLowerCase()) || CFG.partners[0];
    current = { input, analysis, ai, partner };
    bump("runs"); bump("aum", Math.round(analysis.totals.value * (1 - analysis.njShare / 100)));
    chatHistory = [];
    render();
  }

  // ---------------------------------------------------------- render report
  function render() {
    const { input, analysis: a, ai, partner } = current;
    const rep = $("#report");
    rep.hidden = false;

    $("#rAvatar").textContent = input.avatar || "ME";
    $("#rName").textContent = `${a.investor.name}${a.investor.age ? ", " + a.investor.age : ""}`;
    $("#rMeta").textContent = `X-Ray report · ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}${a.investor.city ? " · " + a.investor.city : ""}`;
    const st = $("#rStatus");
    st.className = "status-badge " + (a.status === "nj_client" ? "nj" : a.status === "mixed" ? "mixed" : "non");
    st.textContent = a.status === "nj_client" ? "✓ NJ client" : a.status === "mixed" ? `${a.njShare}% with NJ` : "Not an NJ client";
    const d = a.data || {};
    const db = $("#rData");
    db.className = "data-badge " + (d.mode === "live" ? "live" : "illus");
    db.innerHTML = d.mode === "live" ? `<i></i>Live data · ${window.XRayData.fmtDate(d.asOf)}` : "<i></i>Illustrative data";
    db.title = d.mode === "live" ? `Returns computed from AMFI NAVs. Live: ${d.liveFunds.join(", ") || "benchmark only"}.` : "Demo figures from config.js";
    $("#sources").innerHTML = `<h4>Data and sources</h4><ul>
      ${(d.sources || []).map(x => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a>${x.asOf ? ` <span class="tag-live">AS OF ${esc(window.XRayData.fmtDate(x.asOf).toUpperCase())}</span>` : ""}</li>`).join("")}
      <li>Returns are trailing 3-year annualised (CAGR) from NAV history. ${d.illustrativeFunds && d.illustrativeFunds.length ? `Illustrative figures used for: ${esc(d.illustrativeFunds.join(", "))}.` : ""}</li>
      <li>Expense ratios: ${esc(d.terSource || "")}. Holdings overlap uses each scheme's published top-10 holdings where available.</li>
    </ul>`;
    $("#rSource").textContent = ai.source === "live" ? `Explained by ${AI.status.model}` : "Explained by X-Ray AI (demo mode)";

    // gauge
    const ticks = $("#gTicks");
    if (!ticks.childElementCount) {
      let s = "";
      for (let i = 0; i <= 20; i++) {
        const ang = (i / 20) * 270 * Math.PI / 180, r1 = 70, r2 = i % 5 ? 66 : 62;
        s += `<line x1="${100 + r1 * Math.cos(ang)}" y1="${100 + r1 * Math.sin(ang)}" x2="${100 + r2 * Math.cos(ang)}" y2="${100 + r2 * Math.sin(ang)}"/>`;
      }
      ticks.innerHTML = s;
    }
    const arc = $("#gArc");
    arc.style.transition = "none"; arc.style.strokeDashoffset = 395.8; arc.getBoundingClientRect();
    arc.style.transition = "";
    const gColor = a.score >= 80 ? "var(--ok)" : a.score >= 65 ? "var(--primary-2)" : a.score >= 45 ? "var(--warn)" : "var(--bad)";
    $("#gradeVal").textContent = a.grade; $("#gradeVal").style.color = gColor;

    // KPIs
    $("#kpis").innerHTML = [
      ["Portfolio value", `₹${fmt(a.totals.value)}`, ""],
      ["Total gain", `${a.totals.gain >= 0 ? "+" : "-"}₹${fmt(Math.abs(a.totals.gain))}`, a.totals.gain >= 0 ? "pos" : "neg"],
      ["Holdings", a.totals.funds, ""],
      ["With NJ", `${a.njShare}%`, a.njShare >= 50 ? "pos" : ""],
    ].map(([l, v, c]) => `<div class="kpi"><small>${l}</small><b class="${c}">${v}</b></div>`).join("");

    // NJ banner
    const ban = $("#njBanner");
    if (a.status === "nj_client") {
      ban.innerHTML = `<div class="inner good"><span class="ico">🏆</span><div><b>Great choice. Your money is with NJ.</b><p>${esc(ai.nj_message)}</p></div><button class="btn btn-ghost btn-sm" data-lead>Book a review</button></div>`;
    } else {
      ban.innerHTML = `<div class="inner push"><span class="ico">💡</span><div><b>${a.status === "mixed" ? "Your NJ fund is working. The rest can do better." : "There is a better way to grow this money."}</b><p>${esc(ai.nj_message)}</p></div><a class="btn btn-gold btn-sm magnetic" target="_blank" rel="noopener" href="${appLink()}">${appLabel()}</a></div>`;
    }

    // findings
    const icons = { cost: "ci-cost", overlap: "ci-overlap", performance: "ci-perf", allocation: "ci-alloc", goal: "ci-goal", fixedIncome: "ci-fixed", concentration: "ci-conc" };
    const svgs = Object.fromEntries($$("#checks .check-card .ci").map(el => [el.classList[1], el.innerHTML]));
    const sevLabel = { high: "High impact", medium: "Worth fixing", low: "Minor", good: "Healthy" };
    $("#findings").innerHTML = a.checks.map((c, i) => {
      const m = c.key === "cost" ? `₹${fmt(c.metric)}` : c.key === "performance" ? c.metric : c.key === "fixedIncome" ? `${c.metric > 0 ? "+" : ""}${c.metric}%` : `${c.metric}%`;
      return `<article class="finding sev-${c.severity}" style="--d:${i * .1}s">
        <div class="f-top"><h4><span class="ci ${icons[c.key]}" style="width:32px;height:32px;border-radius:10px">${svgs[icons[c.key]] || ""}</span>${c.title}</h4><span class="sev">${sevLabel[c.severity]}</span></div>
        <div class="metric" data-metric="${c.key}">${m}<small>${c.metricLabel}</small></div>
        <p class="fact">${esc(c.fact)}</p>
        <p class="ai">${esc(ai.insights[c.key] || "")}</p>
      </article>`;
    }).join("");

    // portfolio mix by asset type
    const MIXC = { mf: "var(--primary)", stock: "var(--primary-2)", ipo: "#a78bfa", bond: "var(--accent)", fd: "#fb7185", gold: "#facc15" };
    $("#mixCard").hidden = a.mix.length < 2;
    $("#mixBar").innerHTML = a.mix.map(m => `<i style="--w:${m.share}%;background:${MIXC[m.kind]}" title="${esc(m.label)} ${m.share}%"></i>`).join("");
    $("#mixLegend").innerHTML = a.mix.map(m => `<span><i style="background:${MIXC[m.kind]}"></i><b>${esc(m.label)}</b> ${m.share}% · ₹${fmt(m.value)}${m.njValue ? ` <em class="nj-tag">${Math.round(m.njValue / m.value * 100)}% NJ</em>` : ""}</span>`).join("");

    // performance bars
    const perf = a.checks.find(c => c.key === "performance").data.funds;
    const max = Math.max(...perf.map(p => p.cagr3), ...perf.map(p => p.benchmarkCagr3)) * 1.1;
    $("#perfChart").innerHTML = perf.map(p => {
      const col = p.verdict === "trailing" ? "var(--bad)" : p.verdict === "in_line" ? "var(--warn)" : "var(--ok)";
      return `<div class="bar-row"><span class="nm" title="${esc(p.fund)}${p.live ? " · live " + esc(p.asOf) : ""}">${esc(p.fund)}${p.nj ? "<b>NJ</b>" : ""}${p.live ? "<i>● LIVE</i>" : ""}</span>
        <span class="track"><span class="fill" data-w="${(Math.max(p.cagr3, 0) / max) * 100}" style="background:${col}"></span><span class="bm" style="left:${(p.benchmarkCagr3 / max) * 100}%" title="${esc(p.benchmark)} ${p.benchmarkCagr3}%"></span></span>
        <span class="v" style="color:${col}">${p.cagr3}%</span></div>`;
    }).join("") + `<div class="legend"><span><i style="background:var(--ok)"></i>Beating</span><span><i style="background:var(--warn)"></i>In line</span><span><i style="background:var(--bad)"></i>Trailing</span><span><i style="background:var(--ink);width:2px"></i>Benchmark (${esc(CFG.benchmarks.equity.name)} ${CFG.benchmarks.equity.cagr3}%)</span></div>`;

    // allocation donuts
    const al = a.checks.find(c => c.key === "allocation").data;
    const C = 2 * Math.PI * 48;
    const donut = (eq, label) => `<div class="donut"><svg viewBox="0 0 120 120"><circle class="d-bg" cx="60" cy="60" r="48"/><circle class="d-eq" cx="60" cy="60" r="48" data-len="${(eq / 100) * C}"/></svg><b>${eq}% / ${100 - eq}%</b><small>${label}</small></div>`;
    $("#allocChart").innerHTML = donut(al.equity, "Yours (equity / debt)") + donut(al.recommendedEquity, `Suggested for ${input.goal.years}y goal`);

    const g = a.checks.find(c => c.key === "goal").data;
    $("#goalLabel").textContent = `₹${fmt(g.projected)} projected of ₹${fmt(g.goal.amount)}`;

    // actions
    $("#actions").innerHTML = ai.actions.slice(0, 3).map((x, i) => `<li style="--d:${i * .15}s"><b>${esc(x.title)}</b><p>${esc(x.why)}</p></li>`).join("");

    // NJ switch suggestions
    const sw = a.njSuggestions.length ? a.njSuggestions : (a.status === "nj_client" ? [] : []);
    const top = a.status === "nj_client" ? a.topNJ.filter(f => !a.holdings.some(h => h.id === f.id)).slice(0, 2) : [];
    $("#switchBlock").hidden = !sw.length && !top.length;
    $("#switchBlock .sub-h").textContent = sw.length ? "Better options with NJ for you" : "Round out your NJ portfolio";
    $("#switchGrid").innerHTML = sw.map(s => `<div class="switch">
        <span class="uplift">${esc(s.uplift || `+${s.upliftPct}% a year`)}</span>
        <span class="kind-tag">${esc(KINDS[s.kind] || "Mutual fund")}</span>
        <div class="from-to">
          <div class="side old"><small>You hold</small><b>${esc(s.replace)}</b><em class="${String(s.fromVal || "").length > 8 ? "long" : ""}">${esc(s.fromVal || s.replaceCagr3 + "%")}</em></div>
          <span class="arrow"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>
          <div class="side new"><small>Consider</small><b>${esc(s.withName)}</b><em class="${String(s.toVal || "").length > 8 ? "long" : ""}">${esc(s.toVal || s.withCagr3 + "%")}</em></div>
        </div>
        <p class="why">Why: ${esc(s.reason)}.${s.withCagr3 != null ? ` ${esc(s.withName)}: ${s.withCagr3}% a year over 3 years, ${s.withTer}% expense ratio.` : s.note ? " " + esc(s.note) : ""}</p>
        <a class="btn btn-primary btn-sm magnetic" href="${appLink()}" target="_blank" rel="noopener" ${s.with ? `data-invest="${s.with}"` : ""}>${s.with ? `Invest in ${esc(s.withName.replace(/ (Fund|Scheme)$/, ""))}` : s.kind === "ipo" ? "Apply on NJ E-Wealth" : "Explore on NJ E-Wealth"}<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>
      </div>`).join("") + top.map(f => `<div class="switch">
        <span class="uplift">${f.cagr3}% 3y</span>
        <div class="side new"><small>${esc(f.category)} · ${esc(f.risk)} risk</small><b>${esc(f.name)}</b><em>${f.cagr3}%</em></div>
        <p class="why">5-year return ${f.cagr5}%, expense ratio ${f.ter}%.</p>
        <a class="btn btn-primary btn-sm magnetic" href="${appLink()}" target="_blank" rel="noopener">Invest via NJ E-Wealth<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>
      </div>`).join("");

    // partner card
    $("#partnerCard").innerHTML = `
      <span class="eyebrow"><span class="dot"></span> ${a.status === "nj_client" ? "Your NJ partner" : "Recommended NJ partner"}</span>
      <div class="p-top"><span class="avatar">${partner.name.split(" ").map(w => w[0]).join("")}</span><div><b>${esc(partner.name)}</b><small>${esc(partner.firm)} · ${esc(partner.city)} · ${esc(partner.arn)}</small></div></div>
      <div class="p-stats"><span><b>★ ${partner.rating}</b>rating</span><span><b>${partner.clients}+</b>families</span><span><b>${partner.years} yrs</b>experience</span></div>
      <p class="muted">${esc(ai.partner_pitch)}</p>
      <div class="p-btns">
        <button class="btn btn-primary magnetic" data-lead>Fix this with an NJ partner<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
        <a class="btn btn-ghost" href="tel:${partner.phone}">Call</a>
        <a class="btn btn-ghost" target="_blank" rel="noopener" href="https://wa.me/${partner.whatsapp}?text=${encodeURIComponent(`Hi ${partner.name.split(" ")[0]}, my NJ Wealth X-Ray score is ${a.score}/100. I'd like help fixing it.`)}">WhatsApp</a>
      </div>`;
    wireStoreLinks(rep);
    renderLens(a, partner, ai);

    // chat
    $("#chatModel").textContent = ai.source === "live" ? `Powered by ${AI.status.model}` : "AI analyst · demo mode";
    $("#chatLog").innerHTML = "";
    addMsg("bot", `Hi ${a.investor.name.split(" ")[0]}! I've read your X-Ray. Ask me anything about it.`);
    $("#chatChips").innerHTML = ["Why is my score " + a.score + "?", "How do my funds compare to Nifty 50?", "Which NJ fund should I look at?", "Am I on track for my goal?"].map(q => `<button type="button">${esc(q)}</button>`).join("");

    // scroll + animate
    rep.scrollIntoView({ behavior: M.reduced ? "auto" : "smooth", block: "start" });
    setTimeout(() => {
      arc.style.stroke = gColor; arc.style.strokeDashoffset = 395.8 * (1 - a.score / 100);
      M.countUp($("#scoreVal"), a.score, { dur: 2000 });
      M.typeText($("#aiHeadline"), ai.headline).then(() => { $("#aiSummary").style.opacity = 1; });
      $("#aiSummary").innerHTML = esc(ai.summary) + (ai.data_note ? `<br/><span class="data-note">${esc(ai.data_note)}</span>` : ""); $("#aiSummary").style.opacity = 0; $("#aiSummary").style.transition = "opacity .8s";
    }, 450);
    const animateIn = () => {
      $$(".finding, .actions li").forEach(el => { el.classList.remove("in"); M.observe(el); });
      const io = new IntersectionObserver(es => es.forEach(e => {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        if (e.target.id === "perfChart") $$(".fill", e.target).forEach(f => f.style.width = f.dataset.w + "%");
        if (e.target.id === "allocChart") $$(".d-eq", e.target).forEach(c => c.style.strokeDasharray = `${c.dataset.len} 999`);
        if (e.target.classList.contains("goal-bar")) { const p = Math.min(100, g.progress); $("#goalFill").style.width = p + "%"; $("#goalFill").style.backgroundSize = (100 / Math.max(p, 1)) * 100 + "% 100%"; M.countUp($("#goalPct"), g.progress, { suffix: "%" }); }
        if (e.target.dataset.metric === "cost") M.countUp(e.target.firstChild, a.checks[0].metric, { prefix: "₹", format: v => fmt(v) });
      }), { threshold: .3 });
      [$("#perfChart"), $("#allocChart"), $(".goal-bar"), $('[data-metric="cost"]')].forEach(el => el && io.observe(el));
    };
    animateIn();
    M.magnetic(rep); M.tilt(rep);
  }

  // ---------------------------------------------------------- chat
  function addMsg(who, text) {
    const d = document.createElement("div");
    d.className = "msg " + who; d.textContent = text;
    $("#chatLog").appendChild(d); $("#chatLog").scrollTop = 1e6; return d;
  }
  async function ask(q) {
    if (!current || !q.trim()) return;
    addMsg("me", q);
    chatHistory.push({ role: "user", content: q });
    const w = addMsg("bot wait", ""); w.innerHTML = "<span></span><span></span><span></span>";
    const [reply] = await Promise.all([AI.chat(current.analysis, chatHistory), wait(700)]);
    w.remove();
    chatHistory.push({ role: "assistant", content: reply });
    const m = addMsg("bot", ""); M.typeText(m, reply, 10);
  }
  function initChat() {
    $("#chatForm").addEventListener("submit", e => { e.preventDefault(); const v = $("#chatInput").value; $("#chatInput").value = ""; ask(v); });
    $("#chatChips").addEventListener("click", e => { if (e.target.tagName === "BUTTON") ask(e.target.textContent); });
  }

  // ---------------------------------------------------------- lead modal
  function initLead() {
    const modal = $("#leadModal");
    document.addEventListener("click", e => {
      if (e.target.closest("[data-lead]") && current) {
        $("#lmPartner").textContent = current.partner.name;
        $("#leadForm").hidden = false; $("#leadDone").hidden = true;
        $("#leadSubmit [name=name]").value = current.analysis.investor.name;
        modal.hidden = false;
      }
      if (e.target.closest("[data-close]") || e.target === modal) modal.hidden = true;
    });
    $("#leadSubmit").addEventListener("submit", async e => {
      e.preventDefault();
      const f = new FormData(e.target), a = current.analysis;
      const lead = {
        investor: f.get("name"), phone: f.get("phone"), slot: f.get("slot"), partner: current.partner.name,
        score: a.score, status: a.status, portfolio: a.totals.value, njShare: a.njShare,
        top_actions: current.ai.actions.slice(0, 3).map(x => x.title),
        opportunity: a.njSuggestions.map(s => `${s.replace} → ${s.withName}`),
      };
      try { localStorage.setItem("xray_leads", JSON.stringify([...(JSON.parse(localStorage.getItem("xray_leads") || "[]")), lead])); } catch (_) {}
      fetch("api/lead", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(lead) }).catch(() => {});
      $("#leadDoneText").textContent = `${current.partner.name} will call you ${lead.slot.toLowerCase()}. Here is what they see:`;
      $("#leadCard").innerHTML = `
        <div class="row"><b>${esc(lead.investor)}</b><span>${a.investor.age ? a.investor.age + " yrs · " : ""}${esc(a.investor.city || "")}</span></div>
        <div class="row"><span>Wealth Health Score</span><b>${a.score}/100</b></div>
        <div class="row"><span>Portfolio</span><b>₹${fmt(a.totals.value)} · ${a.njShare}% NJ</b></div>
        <div class="row"><span>AUM opportunity</span><b style="color:var(--ok)">₹${fmt(a.totals.value * (1 - a.njShare / 100))}</b></div>
        <div class="row"><span>Call slot</span><b>${esc(lead.slot)}</b></div>
        <div class="talk"><b style="color:var(--ink)">Talking points</b><br/>${lead.top_actions.map(t => "• " + esc(t)).join("<br/>")}</div>`;
      $("#leadForm").hidden = true; $("#leadDone").hidden = false;
      bump("leads");
    });
  }

  // ---------------------------------------------------------- NJ business view
  const STATS_KEY = "xray_stats";
  function getStats() { try { return JSON.parse(localStorage.getItem(STATS_KEY)) || { runs: 0, leads: 0, aum: 0 }; } catch (_) { return { runs: 0, leads: 0, aum: 0 }; } }
  function bump(k, by = 1) { const st = getStats(); st[k] += by; try { localStorage.setItem(STATS_KEY, JSON.stringify(st)); } catch (_) {} showStats(); }
  function showStats(animate) {
    const st = getStats();
    if (animate) {
      M.countUp($("#liveRuns"), st.runs); M.countUp($("#liveLeads"), st.leads);
      M.countUp($("#liveAum"), st.aum, { prefix: "₹", format: v => fmt(v) });
    } else {
      $("#liveRuns").textContent = st.runs; $("#liveLeads").textContent = st.leads; $("#liveAum").textContent = "₹" + fmt(st.aum);
    }
  }
  function initBusiness() {
    const b = CFG.business, calls = b.xrays * b.callRate, clients = calls * b.clientRate, aum = clients * b.avgAumMoved;
    const rows = [
      ["X-Rays completed", b.xrays.toLocaleString("en-IN"), "", 100, "var(--primary)"],
      ["Partner calls booked", Math.round(calls).toLocaleString("en-IN"), `${Math.round(b.callRate * 100)}% of X-Rays`, 78, "var(--primary-2)"],
      ["New NJ clients", Math.round(clients).toLocaleString("en-IN"), `${Math.round(b.clientRate * 100)}% of calls`, 58, "#a78bfa"],
      ["AUM moved to NJ", "₹" + fmt(aum), `₹${fmt(b.avgAumMoved)} per client`, 42, "var(--accent)"],
    ];
    $("#funnel").innerHTML = rows.map((r, i) => `<div class="f-row"><div class="f-bar" data-w="${r[3]}" style="--d:${i * .15}s;background:${r[4]}">${r[0]}</div><b>${r[1]}<small>${r[2]}</small></b></div>`).join("");
    $("#funnelNote").textContent = `Illustrative planning assumptions, not results: ${b.xrays.toLocaleString("en-IN")} X-Rays × ${Math.round(b.callRate * 100)}% book a call × ${Math.round(b.clientRate * 100)}% convert × ₹${fmt(b.avgAumMoved)} average moved. Every stage is tracked in the product, so real numbers replace these after a pilot.`;
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return; io.disconnect();
      $$(".f-bar").forEach(f => f.style.width = f.dataset.w + "%");
      showStats(true);
    }), { threshold: .3 });
    io.observe($("#funnel"));
    showStats();
    $("#liveReset").onclick = () => { try { localStorage.removeItem(STATS_KEY); } catch (_) {} showStats(); };
    let lensOn = params.get("lens") !== "0";
    const lb = $("#lensBtn");
    const apply = () => { lb.setAttribute("aria-pressed", lensOn); $("#bizLens").classList.toggle("off", !lensOn); };
    lb.onclick = () => { lensOn = !lensOn; apply(); };
    apply();
  }
  function renderLens(a, partner, ai) {
    const opp = Math.round(a.totals.value * (1 - a.njShare / 100));
    const type = a.status === "nj_client" ? ["Retain & grow", "var(--ok)"] : a.status === "mixed" ? ["Consolidate", "var(--primary-2)"] : ["Acquire", "var(--accent)"];
    $("#bizLens").innerHTML = `<div class="inner"><div class="biz-box">
      <div class="biz-top"><b>NJ BUSINESS VIEW</b><small>What this X-Ray means for NJ. Hidden from investors in production.</small></div>
      <div class="biz-cells">
        <div><small>Lead type</small><b style="color:${type[1]}">${type[0]}</b></div>
        <div><small>AUM opportunity</small><b>${a.status === "nj_client" ? "SIP step-up" : "₹" + fmt(opp)}</b></div>
        <div><small>NJ switch ideas</small><b>${a.njSuggestions.length}</b></div>
        <div><small>Routed to</small><b>${esc(partner.name)}</b></div>
        <div><small>Opening line</small><b style="font-size:13px">${esc(ai.actions[0] ? ai.actions[0].title : "Annual review")}</b></div>
      </div></div></div>`;
  }

  function toast(t) {
    const el = $("#toast"); el.textContent = t; el.classList.add("show");
    clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove("show"), 2800);
  }

  // ---------------------------------------------------------- boot
  document.addEventListener("DOMContentLoaded", async () => {
    wireStoreLinks();
    initTabs(); initSamples(); initManual(); initAA(); initChat(); initLead(); initBusiness();
    $("#pdfBtn").onclick = () => window.print();
    $("#againBtn").onclick = () => $("#scan").scrollIntoView({ behavior: "smooth" });
    await initAI();
    await window.XRayData.load();
    const ds = CFG.dataStatus;
    if (ds.mode === "live") toast(`Live data loaded · AMFI NAVs as of ${window.XRayData.fmtDate(ds.asOf)}`);
    const sid = params.get("sample");
    if (sid && params.get("autorun") === "1") {
      const s = CFG.samples.find(x => x.id === sid);
      if (s) setTimeout(() => run(structuredClone(s)), FAST ? 200 : 1200);
    }
  });
})();
