/* ==========================================================================
   NJ WealthGenix — app controller
   Flavor (js/flavor.js, set by server.py / build.py):
     "nj"   NJ presentation: For NJ pages, MF Central mock, demo shortcuts
     "user" real users: the investor product only. The NJ-only markup is not
            on the page, and the demo URL options below are ignored.
   URL options (NJ presentation flavor only; handy for demos and the video):
     ?demo=1                  force the deterministic offline AI writer
     ?fast=1                  shorten the scanning animation
   ========================================================================== */
(function () {
  "use strict";
  const CFG = window.XRAY_CONFIG, E = window.XRayEngine, AI = window.XRayAI, M = window.Motion, L = window.I18N;
  const t = s => L.t(s), f = (k, v) => L.f(k, v);
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const fmt = E.fmt;
  const params = new URLSearchParams(location.search);
  const USER = window.XRAY_FLAVOR === "user"; // real-user flavor: no NJ-internal content or demo shortcuts
  const demoParam = k => (USER ? null : params.get(k));
  const FAST = demoParam("fast") === "1";
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let current = null; // { input, analysis, ai, partner }
  const ROLE = window.NJRoles ? window.NJRoles.role : "general";
  const ACC = window.WGAccount; // login + saved scans (js/account.js)
  let EW = null; // E-Wealth session: { client, partner } from the mock NJ data API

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
  // ---------------------------------------------------------- free NJ advisor
  // Every feature ends with "Contact an NJ advisor for free": book a free call
  // or call the advisor now. Investing then happens through that advisor and
  // their app, so there are no direct invest buttons anywhere.
  function advisorContact() {
    const p = (current && current.partner) || (EW && EW.partner) || null;
    const line = CFG.advisorLine || {};
    return { name: p ? p.name : t(line.name || "NJ advisor desk"), phone: (p && p.phone) || line.phone || "" };
  }
  function phoneLabel(ph) {
    const d = String(ph || "").replace(/[^\d+]/g, "");
    const m = d.match(/^\+91(\d{5})(\d{5})$/);
    return m ? `+91 ${m[1]} ${m[2]}` : d;
  }
  const ADVISOR_SUB = {
    findings: "An NJ advisor walks you through every finding and fixes them with you.",
    whatif: "An NJ advisor can set up this SIP and these switches with you.",
    switch: "Your NJ advisor compares these options with you, and you invest through them and their app.",
    goal: "Your NJ advisor turns this plan into SIPs, invested through them and their app.",
  };
  function advisorBlock(kind) {
    const c = advisorContact(), lead = kind === "goal" ? "data-lead-goal" : "data-lead";
    return `<div class="advisor-cta glass" data-kind="${kind}">
      <span class="ac-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 0 1 16 0v5a2 2 0 0 1-2 2h-2v-6h4M4 13h4v6H6a2 2 0 0 1-2-2z"/></svg></span>
      <div class="ac-text"><b>${t("Contact an NJ advisor for free and grow your portfolio")}</b><p>${t(ADVISOR_SUB[kind])} <span class="muted">${esc(c.name)}</span></p></div>
      <div class="ac-btns">
        <button type="button" class="btn btn-primary btn-sm magnetic" ${lead}>${t("Book a free call")}</button>
        ${c.phone ? `<a class="btn btn-ghost btn-sm" href="tel:${esc(c.phone.replace(/\s/g, ""))}">📞 ${t("Call now")} · ${esc(phoneLabel(c.phone))}</a>` : ""}
      </div>
    </div>`;
  }
  window.NJAdvisor = { contact: advisorContact, phoneLabel };

  function wireStoreLinks(scope = document) {
    $$("[data-app]", scope).forEach(a => { a.href = CFG.appLinks[a.dataset.app] || appLink(); });
  }

  // ---------------------------------------------------------- AI status pill
  async function initAI() {
    const s = await AI.health();
    const pill = $("#aiPill");
    if (!pill) return;
    pill.classList.toggle("live", s.live);
    pill.querySelector("span").textContent = s.live ? `AI live · ${s.model}` : t("AI · demo mode");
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
    if (!$(".tab.active")) { // real-user flavor: no MF Central (mock) tab, start with the first one there is
      const first = $(".tab"); first.classList.add("active");
      $(`.panel[data-panel="${first.dataset.tab}"]`).classList.add("active");
    }
    const set = () => move($(".tab.active"));
    addEventListener("resize", set); document.fonts && document.fonts.ready.then(set); setTimeout(set, 100);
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
    if (L.lang !== "en") L.apply(row);
  }
  function readRow(r) {
    const kind = $("[name=kind]", r).value, num = n => +$(`[name=${n}]`, r).value;
    const base = { invested: num("invested"), value: num("value"), years: num("years") };
    if (kind === "mf") return { fund: $("[name=fund]", r).value, viaNJ: $("[name=viaNJ]", r).checked, ...base };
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
        } catch (_) { list.innerHTML = "<li>Live search needs the WealthGenix server and internet access.</li>"; }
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
    if (USER) addRow(); // real users start from one row, not a demo portfolio
    else [{ fund: "apex-blue", invested: 300000, value: 360000, years: 3 },
     { kind: "fd", name: "SBI FD", rating: "Bank", rate: 6.5, maturity: 2, invested: 300000, value: 320000, years: 1 },
     { fund: "zenith-value", invested: 200000, value: 212000, years: 3 },
     { fund: "nj-flexi", invested: 150000, value: 215000, years: 3 }].forEach(addRow);
    $("#addRow").onclick = () => addRow({ fund: "nj-elss", invested: 100000, value: 120000, years: 2 });
    $("#manualForm").addEventListener("submit", e => {
      e.preventDefault();
      run(formInput(), { source: "manual" });
    });
  }
  const initials = name => name.split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase();
  // The manual form's profile fields (+ its holdings unless others are given).
  function formInput(holdings, nameOverride) {
    if (EW) return ewInput(holdings || $$(".h-row").map(readRow));
    const fd = new FormData($("#manualForm"));
    const name = (nameOverride || fd.get("name") || t("Investor")).toString().trim();
    return {
      id: "manual", name, age: +fd.get("age"), city: fd.get("city"), avatar: initials(name),
      goal: { name: fd.get("goalName") || t("My goal"), amount: +fd.get("goalAmount"), years: +fd.get("goalYears") },
      sip: +fd.get("sip"), taxSlab: +fd.get("taxSlab"), taxRegime: fd.get("taxRegime"), used80C: +fd.get("used80C"),
      holdings: holdings || $$(".h-row").map(readRow),
    };
  }

  // ---------------------------------------------------------- CAS upload (PDFs and .zip)
  function initCAS() {
    let files = [], lastRes = null, taking = Promise.resolve();
    const drop = $("#casDrop"), file = $("#casFile"), box = $("#casResult");
    // Reading the chosen files is async: remember it, so Read waits for the
    // new files instead of reading the previous choice.
    const take = list => (taking = takeNow(list));
    const takeNow = async list => {
      list = [...(list || [])]; if (!list.length) return;
      files = await Promise.all(list.map(async fl => ({ name: fl.name, data: await fl.arrayBuffer() })));
      $("#casDropText").textContent = files.map(x => x.name).join(", "); drop.classList.add("has");
    };
    // Reset the picker after each choice, so choosing the same file again (say,
    // after fixing its password) still fires a change.
    file.onchange = async () => { await take(file.files); file.value = ""; };
    $("#casPass").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); read(); } });
    ["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("over"); }));
    ["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("over"); }));
    drop.addEventListener("drop", e => take(e.dataTransfer.files));
    $("#casRead").onclick = () => read();
    const STATUS = {
      password: "This PDF is password-protected. Enter its password above.",
      "wrong-password": "That password did not open the PDF. Try your PAN in capital letters.",
      unreadable: "Could not read this PDF.",
      format: "Unsupported file type. Upload a PDF statement or a .zip of PDFs.",
      "zip-encrypted": "This zip is password-protected. Unzip it and upload the PDFs, or zip them again without a password.",
      "zip-corrupt": "This zip file is damaged or incomplete.",
      "zip-zip64": "This zip uses a format the browser cannot open. Unzip it and upload the PDFs.",
      "zip-method": "This zip uses a format the browser cannot open. Unzip it and upload the PDFs.",
      "zip-unsupported-browser": "This zip uses a format the browser cannot open. Unzip it and upload the PDFs.",
      "zip-too-many": "Skipped: the zip holds too many or too large files.",
      "zip-too-big": "Skipped: the zip holds too many or too large files.",
      "zip-nested": "Skipped: too many zips inside zips.",
      "zip-empty": "No PDF statements found in this zip.",
    };
    // One line per document: what happened to it.
    function docList(docs) {
      const ok = d => d.status === "ok";
      return `<div class="doc-list"><small class="doc-cap">${t("Documents checked")}</small>${docs.map(d => `<div class="doc-r ${ok(d) ? "ok" : "bad"}">
          <span class="ic">${ok(d) ? "✓" : "✕"}</span>
          <span class="nm">${esc(d.name)}${d.from ? ` <em>${esc(f("doc.inzip", { z: d.from }))}</em>` : ""}</span>
          <span class="st">${ok(d) ? esc(f("doc.holdings", { n: d.holdings, s: d.source || "CAS" })) : d.status === "rejected" ? esc(t("Not used")) : esc(t(STATUS[d.status] || "Could not read this PDF."))}</span>
        </div>`).join("")}</div>`;
    }
    // The AI explains rejected documents: what they must contain and what to upload instead.
    async function helpCard(docs, el) {
      el.innerHTML = `<p class="muted small">${t("Checking what's missing…")}</p>`;
      const h = await AI.docHelp(docs, L.lang);
      if (!el.isConnected) return; // a newer read replaced this result meanwhile
      el.innerHTML = `<div class="doc-help glass">
          <p class="doc-msg">${esc(h.message)}</p>
          <div class="doc-cols">
            <div><b>${t("What your document must show")}</b><ul>${h.needs.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>
            <div><b>${t("Upload one of these instead")}</b><ul>${h.upload.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>
          </div>
          <small class="muted">${esc(h.source === "live" ? f("explained.by", { m: AI.status.model }) : t("Explained by WealthGenix AI (demo mode)"))} · ${t("Only the document type and the list of missing fields are sent to the AI. Your document's contents stay in this browser.")}</small>
        </div>`;
    }
    let reading = false;
    async function read() {
      await taking.catch(() => {});
      if (!files.length) return toast(t("Choose your statement PDF or .zip first"));
      if (reading) return; // one read at a time (double clicks, Enter in the password box)
      reading = true; $("#casRead").disabled = true;
      try { await readNow(); } finally { reading = false; $("#casRead").disabled = false; }
    }
    async function readNow() {
      box.hidden = false; lastRes = null; box.innerHTML = `<p class="muted">${t("Checking each document in this browser…")}</p>`;
      let res;
      try {
        res = await window.XRayCAS.readMany(files.map(x => ({ name: x.name, data: x.data.slice(0) })), $("#casPass").value.trim(), { live: CFG.dataStatus.mode === "live" });
      } catch (e) {
        console.warn("[WealthGenix] upload failed", e);
        box.innerHTML = `<p class="cas-err">${esc(t("Could not read this PDF."))}</p>`; return;
      }
      const rejected = res.docs.filter(d => d.status === "rejected");
      if (!res.holdings.length) {
        const locked = res.docs.filter(d => d.status === "password" || d.status === "wrong-password");
        box.innerHTML = `<p class="cas-err">${esc(t(locked.length && !rejected.length ? STATUS[locked[0].status] : "None of these documents can be used for a scan"))}</p>${docList(res.docs)}<div id="docHelp"></div>
          <p class="muted small">${t("No CAS handy? Type your holdings in the Enter my holdings tab.")}</p>`;
        // The AI's explanation fills in when it arrives; the next upload is not held up by it.
        if (rejected.length || !locked.length) helpCard(rejected, $("#docHelp"));
        L.apply(box);
        return;
      }
      lastRes = res;
      show(res);
      if (res.docs.length > 1 || rejected.length) {
        box.insertAdjacentHTML("beforeend", `${res.docs.some(d => d.status !== "ok") ? `<p class="doc-warn">${t("Some documents were skipped")}</p>` : ""}${docList(res.docs)}<div id="docHelp"></div>`);
        if (rejected.length) helpCard(rejected, $("#docHelp"));
      }
    }
    // Re-draw the found-holdings table in the new language.
    addEventListener("xray:lang", () => {
      if (!lastRes || box.hidden || !$("#casRun", box)) return;
      show(lastRes);
      if (lastRes.docs.length > 1) box.insertAdjacentHTML("beforeend", docList(lastRes.docs));
    });
    function show(res) {
      const total = res.holdings.reduce((s, h) => s + h.value, 0);
      box.innerHTML = `<div class="cas-head"><b>${f("cas.found", { n: res.holdings.length, v: fmt(total) })}</b>
          <small>${res.docs && res.docs.length > 1 ? esc(f("doc.used", { n: res.holdings.length, d: res.docs.filter(d => d.status === "ok").length, t: res.docs.length })) + " · " : ""}${esc(res.source || "CAS")}${res.asOf ? " · " + f("as.of", { d: L.date(res.asOf) }) : ""}${res.investor ? " · " + esc(res.investor) : ""}</small></div>
        <div class="cas-table">${res.holdings.map(h => `<div class="cas-r"><span class="nm">${esc(h.name)}${h.nj || h.viaNJ ? ` <em class="nj-tag">NJ</em>` : ""}</span><span class="k">${esc(t(KINDS[h.kind]))}</span><span>₹${fmt(h.invested)}</span><span>₹${fmt(h.value)}</span></div>`).join("")}</div>
        ${res.notes.includes("cost") ? `<p class="muted small">${t("Your depository statement does not show what you paid for some shares. Edit those in the form for an accurate gain.")}</p>` : ""}
        <p class="muted small">${t("Check these holdings, then confirm to see your scan.")}</p>
        <div class="form-actions"><button type="button" class="btn btn-ghost" id="casEdit">${t("Edit in the form")}</button><button type="button" class="btn btn-primary magnetic" id="casRun">${t("Confirm and see my scan")}</button></div>`;
      const strip = h => { const { name, kind, fund, invested, value, years, viaNJ, rate, rating, maturity, issuer } = h; return kind === "mf" ? { fund, invested, value, years, viaNJ } : { kind, name, issuer, invested, value, years, viaNJ, rate, rating, maturity }; };
      $("#casRun").onclick = () => run(formInput(res.holdings.map(strip), res.investor || undefined), { source: "upload" });
      $("#casEdit").onclick = () => {
        $("#holdingRows").innerHTML = ""; refreshFundSelects();
        res.holdings.forEach(h => addRow(strip(h)));
        if (res.investor) $("#manualForm [name=name]").value = res.investor;
        $('.tab[data-tab="manual"]').click();
        toast(f("cas.loaded", { n: res.holdings.length }));
      };
    }
  }

  // ---------------------------------------------------------- Goal-based investing
  // The user describes one goal; the rules engine (E.goalPlan) works out the
  // cost by then, the SIP needed and an asset mix by horizon and risk. Each
  // fund category then gets real schemes from the live AMFI ranking
  // (/api/funds/top), from any fund house except NJ's own, invested through
  // an NJ advisor. With no live ranking no scheme is named.
  const GOAL_NAMES = { education: "Child's education", retirement: "Retirement", house: "Buying a home", car: "Buying a car", wedding: "Wedding", emergency: "Emergency fund", travel: "Travel", other: "Something else" };
  const Goal = (() => {
    let plan = null, ideas = {}, seq = 0;
    const isNJ = s => /\bNJ\b/i.test(`${s.amc || ""} ${s.name || ""}`);
    const nifty50 = s => /nifty\s*50\b/i.test(s.name) && !/next|equal|value|momentum|quality|alpha|low vol|mid|small|200|500/i.test(s.name);
    async function top(cat, period) {
      const r = await AI.timedFetch(`api/funds/top?period=${period}&n=${cat === "Index" ? 25 : 8}&category=${encodeURIComponent(cat)}`, {}, 8000);
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      if (j.state !== "ready") return null;
      return (j.list || []).filter(s => s.ret != null && !isNJ(s) && (cat !== "Index" || nifty50(s)))
        .slice(0, 2).map(s => ({ ...s, period, asOf: s.navDate || j.asOf }));
    }
    async function loadIdeas(p) {
      const my = ++seq; ideas = {};
      await Promise.all(p.mix.map(async m => {
        if (AI.FORCE_OFFLINE) { ideas[m.category] = null; return; }
        try {
          let list = await top(m.category, p.rankPeriod);
          if (list && !list.length && p.rankPeriod !== 3) list = await top(m.category, 3);
          ideas[m.category] = list;
        } catch (_) { ideas[m.category] = null; }
      }));
      if (my === seq) render();
    }
    function read() {
      const fd = new FormData($("#goalForm"));
      return { type: fd.get("type"), cost: +fd.get("cost"), years: +fd.get("years"), inflation: fd.get("inflation"),
        saved: +fd.get("saved"), sip: +fd.get("sip"), stepUp: +fd.get("stepup"), risk: fd.get("risk") };
    }
    function fundList(m) {
      const list = ideas[m.category];
      if (list === undefined) return `<li class="muted">${t("Loading live AMFI ranking…")}</li>`;
      if (!list) return `<li class="muted">${t("Live AMFI ranking is unavailable right now, so no scheme is named. An NJ advisor can show current options.")}</li>`;
      if (!list.length) return `<li class="muted">${t("No scheme in this category has enough history yet.")}</li>`;
      return list.map(s => `<li><b>${esc(s.name)}</b><span>${s.amc ? esc(s.amc) + " · " : ""}${f("gp.ret", { n: s.ret.toFixed(1), p: s.period })}</span></li>`).join("");
    }
    function render() {
      const p = plan, box = $("#goalResult");
      if (!p) return;
      const g = t(GOAL_NAMES[p.type] || "My goal").toLowerCase();
      const asOf = Object.values(ideas).flat().filter(Boolean).map(s => s.asOf).filter(Boolean).sort().pop();
      let note = !p.sip ? f("gp.note.start", { s: fmt(p.needSip), g })
        : p.onTrack ? f("gp.note.ok", { s: fmt(p.sip), g, v: fmt(p.projected - p.target) })
        : f("gp.note.short", { s: fmt(p.sip), g, p: p.progress, x: fmt(p.extraSip) }) + (p.yearsNeeded ? " " + f("gp.note.later", { y: p.yearsNeeded }) : "");
      if (p.years <= 3 && p.equity < 50) note += " " + t("Your goal is close, so most of the money stays out of equity, where a market fall can't derail it.");
      box.innerHTML = `
        <div class="gp-kpis">
          <div><small>${t("Goal cost by then")}</small><b>₹${fmt(p.target)}</b><em>${f("gp.infl", { c: fmt(p.cost), i: p.inflation, y: p.years })}</em></div>
          <div><small>${t("Monthly SIP needed")}</small><b>₹${fmt(p.needSip)}</b><em>${p.stepUp ? f("gp.stepup", { n: p.stepUp }) : t("Same amount every month")}</em></div>
          <div><small>${t("With your SIP you reach")}</small><b class="${p.onTrack ? "up" : "down"}">${Math.min(p.progress, 999)}%</b><em>₹${fmt(p.projected)}</em></div>
          <div><small>${t("Expected return")}</small><b>${p.expectedReturn}%</b><em>${t("a year, long-run assumption")}</em></div>
        </div>
        <p class="gp-note">${esc(note)}</p>
        <h4>${t("Suggested asset mix")} <small>${esc(f("gp.mixfor", { y: p.years, r: t({ low: "Low", moderate: "Moderate", high: "High" }[p.risk]).toLowerCase() }))}</small></h4>
        <div class="gp-alloc" role="img" aria-label="${esc(f("gp.equity", { n: p.equity }))}, ${esc(f("gp.debt", { n: p.debt }))}"><i class="eq" style="width:${p.equity}%"></i><i class="dt" style="width:${p.debt}%"></i></div>
        <div class="gp-legend"><span><i class="eq"></i>${f("gp.equity", { n: p.equity })}</span><span><i class="dt"></i>${f("gp.debt", { n: p.debt })}</span></div>
        <h4>${t("Goal-based investing ideas")} <small>${asOf ? esc(f("gp.source", { p: p.rankPeriod, d: L.date(asOf) })) : t("Real funds from any fund house, ranked from AMFI data")}</small></h4>
        <div class="gp-ideas">${p.mix.map(m => `
          <div class="gp-idea ${m.asset}">
            <div class="gp-idea-h"><b>${esc(t(m.category))}</b><span>${m.weight}% · ₹${fmt(m.sip)}${t("/month")}</span></div>
            <p>${esc(t(m.why))}</p>
            <ul>${fundList(m)}</ul>
          </div>`).join("")}</div>
        ${advisorBlock("goal")}
        <div class="gp-cta">
          <button class="btn btn-ghost" type="button" id="gpAsk">${t("Ask about this plan")}</button>
        </div>
        <p class="disclaimer">${t("Insights, not advice. Goal costs and SIPs use long-run assumptions (equity 12%, debt 7% a year), not guaranteed returns. Funds are ranked only by past returns from AMFI data, which do not predict future returns. Mutual fund investments are subject to market risks; read all scheme-related documents carefully. Specific recommendations come only from an AMFI-registered NJ partner.")}</p>`;
      $("#gpAsk").onclick = () => { window.ChatUI.open($("#gpAsk")); window.ChatUI.ask(f("gp.ask", { g, a: fmt(p.target), y: p.years })); };
      box.hidden = false;
    }
    function init() {
      if (!$("#goalForm")) return;
      $("#gpType").addEventListener("change", e => { $("#goalForm [name=inflation]").value = E.GOAL_INFLATION[e.target.value] ?? 6; });
      $("#goalForm").addEventListener("submit", e => {
        e.preventDefault();
        plan = E.goalPlan(read(), CFG);
        render();
        $("#goalResult").scrollIntoView({ behavior: "smooth", block: "start" });
        loadIdeas(plan);
      });
    }
    return { init, relang: () => plan && render(), get plan() { return plan; }, name: () => plan && t(GOAL_NAMES[plan.type]) };
  })();

  // ---------------------------------------------------------- What-if simulator
  function initWhatIf() {
    ["#wiSip", "#wiYears", "#wiSwitch"].forEach(s => $(s).addEventListener("input", simulate));
    $("#wiReset").onclick = () => { resetWhatIf(); };
  }
  function resetWhatIf() {
    const { input, analysis } = current;
    $("#wiSip").max = Math.max(100000, Math.ceil((input.sip || 0) * 3 / 5000) * 5000);
    $("#wiSip").value = input.sip || 0; $("#wiYears").value = input.goal.years; $("#wiSwitch").checked = false;
    $(".wi-switch").hidden = !analysis.njSuggestions.some(s => s.with);
    simulate();
  }
  function simulate() {
    if (!current) return;
    const base = current.analysis, inp = structuredClone(current.input);
    inp.sip = +$("#wiSip").value; inp.goal = { ...inp.goal, years: +$("#wiYears").value };
    if ($("#wiSwitch").checked) {
      const map = new Map(base.njSuggestions.filter(s => s.with).map(s => [s.replace, s.with]));
      inp.holdings = inp.holdings.map(h => {
        const nm = (h.kind || "mf") === "mf" ? (CFG.funds.find(x => x.id === h.fund) || {}).name : h.name;
        const w = map.get(nm);
        return w ? { fund: w, invested: h.invested, value: h.value, years: h.years, owner: h.owner } : h;
      });
      // Money moved into the same scheme is one holding, not several look-alikes.
      const merged = [];
      inp.holdings.forEach(h => {
        const same = (h.kind || "mf") === "mf" && merged.find(m => (m.kind || "mf") === "mf" && m.fund === h.fund);
        if (same) { same.invested += h.invested; same.value += h.value; same.years = Math.max(same.years, h.years); }
        else merged.push({ ...h });
      });
      inp.holdings = merged;
    }
    const x = E.analyse(inp, CFG);
    const g0 = base.checks.find(c => c.key === "goal").data, g1 = x.checks.find(c => c.key === "goal").data;
    $("#wiSipV").textContent = "₹" + fmt(inp.sip); $("#wiYearsV").textContent = f("n.years.long", { n: inp.goal.years });
    $("#wiScore0").textContent = base.score; $("#wiScore1").textContent = x.score;
    $("#wiScore1").className = x.score > base.score ? "up" : x.score < base.score ? "down" : "";
    $("#wiGoal0").textContent = g0.progress + "%"; $("#wiGoal1").textContent = g1.progress + "%";
    $("#wiGoal1").className = g1.progress > g0.progress ? "up" : g1.progress < g0.progress ? "down" : "";
    $("#wiCorpus").textContent = f("wi.corpus", { p: fmt(g1.projected), g: fmt(g1.goal.amount) });
    $("#wiBar0").style.width = Math.min(100, g0.progress) + "%"; $("#wiBar1").style.width = Math.min(100, g1.progress) + "%";
    $("#wiNote").textContent = g1.progress >= 100 ? f("wi.ontrack", { v: fmt(g1.projected - g1.goal.amount) }) : f("wi.short", { v: fmt(g1.extraSipNeeded) });
  }

  // ---------------------------------------------------------- MF Central mock
  // Shown to users as "MF Central"; ids stay "aa" (from the old Account Aggregator mock)
  // so saved scans and the backend keep working. The response is one fixed MF portfolio.
  function fetchMFCentral() {
    const nm = (($("#manualForm [name=name]") || {}).value || "").trim() || ((ACC && ACC.user && ACC.user.name) || "");
    run({ ...structuredClone(CFG.aaMock), id: "aa", name: nm || t("Your portfolio"), avatar: "MF" }, { source: "aa" });
  }
  function initAA() {
    initMFC();
    if (!$("#aaBtn")) return;
    $("#aaBtn").onclick = () => {
      const m = $("#aaMobile").value.replace(/\D/g, "");
      if (m.length !== 10) { toast(t("Enter a 10-digit mobile number")); $("#aaMobile").focus(); return; }
      const until = new Date(Date.now() + 864e5);
      $("#consentUntil").textContent = until.toLocaleString(L.locale(), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
      $("#consentCard").hidden = false;
      $("#consentCard").scrollIntoView({ behavior: "smooth", block: "nearest" });
    };
    $("#consentNo").onclick = () => { $("#consentCard").hidden = true; toast(t("Consent rejected. Nothing was shared.")); };
    $("#consentYes").onclick = () => {
      $("#consentCard").hidden = true;
      toast(t("Consent approved · fetching your funds from MF Central"));
      setTimeout(fetchMFCentral, 900);
    };
  }

  // "Connect MF Central" popup, right after a fresh OTP login (General role, NJ flavor).
  // Connect -> consent -> animated fetch -> the usual scan. Skip -> the site as before.
  function initMFC() {
    const box = $("#mfc");
    if (!box || USER || ROLE !== "general") return;
    let timers = [];
    const step = s => $$(".mfc-step", box).forEach(el => { el.hidden = el.dataset.step !== s; });
    const isOpen = () => !box.hidden;
    function open() {
      if (isOpen() || current) return;
      timers.forEach(clearTimeout); timers = [];
      box.classList.remove("fetching", "done");
      if (L.lang !== "en") L.apply(box);
      step("intro");
      box.hidden = false;
      document.body.classList.add("mfc-open");
      setTimeout(() => $("#mfcGo").focus({ preventScroll: true }), 80);
    }
    function close(skipped) {
      timers.forEach(clearTimeout); timers = [];
      box.hidden = true;
      document.body.classList.remove("mfc-open");
      if (skipped) toast(t("You can connect MF Central any time from Scan your portfolio."));
    }
    const skip = () => { if (!box.classList.contains("fetching") && !box.classList.contains("done")) close(true); };
    document.addEventListener("wg:login", e => { if (e.detail && e.detail.fresh) setTimeout(open, 400); });
    document.addEventListener("wg:logout", () => { if (isOpen()) close(false); });
    $("#mfcSkip").onclick = skip;
    $("#mfcX").onclick = skip;
    box.addEventListener("click", e => { if (e.target === box) skip(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && isOpen()) skip(); });
    $("#mfcGo").onclick = () => {
      const u = (ACC && ACC.user) || {};
      $("#mfcMobile").textContent = u.masked || "+91";
      step("consent");
      $("#mfcYes").focus({ preventScroll: true });
    };
    $("#mfcBack").onclick = () => { step("intro"); $("#mfcGo").focus({ preventScroll: true }); };
    $("#mfcYes").onclick = () => {
      step("fetch");
      box.classList.add("fetching");
      const items = $$("#mfcProgress li", box), gap = FAST ? 120 : 700;
      items.forEach(li => { li.className = ""; });
      items.forEach((li, i) => timers.push(setTimeout(() => { if (i) items[i - 1].className = "ok"; li.className = "on"; }, i * gap)));
      timers.push(setTimeout(() => { items[items.length - 1].className = "ok"; box.classList.remove("fetching"); box.classList.add("done"); }, items.length * gap));
      timers.push(setTimeout(() => { close(false); fetchMFCentral(); }, items.length * gap + (FAST ? 200 : 1000)));
    };
  }

  // ---------------------------------------------------------- scanning
  const STEPS = ["Reading holdings", "Checking costs vs category", "Measuring fund overlap", "Comparing returns with Nifty 50", "Testing allocation and goal", "Writing your AI report"];
  const SLOW_AI_MS = 6000; // after this, offer to show the report without waiting for the model
  async function scanAnimation(aiPromise, skip) {
    const ov = $("#scanOverlay"), list = $("#scanSteps"), bar = $("#scanBar"), slow = $("#scanSlow");
    list.innerHTML = STEPS.map(s => `<li><i></i>${esc(t(s))}</li>`).join("");
    $("#scanTitle").textContent = t("Scanning portfolio…");
    if (slow) { slow.hidden = true; L.apply(slow); }
    bar.style.width = "0"; ov.hidden = false; document.body.style.overflow = "hidden";
    const lis = $$("li", list), step = FAST ? 180 : 620;
    try {
      for (let i = 0; i < lis.length; i++) {
        lis[i].classList.add("on");
        if (i === lis.length - 1) { // the AI step waits for the model
          const t0 = setTimeout(() => { if (slow) { slow.hidden = false; $("#scanSkip").focus({ preventScroll: true }); } }, SLOW_AI_MS);
          if (slow) $("#scanSkip").onclick = () => { slow.hidden = true; skip(); };
          await aiPromise.catch(() => {});
          clearTimeout(t0); if (slow) slow.hidden = true;
        }
        await wait(step);
        lis[i].classList.remove("on"); lis[i].classList.add("done");
        bar.style.width = ((i + 1) / lis.length) * 100 + "%";
      }
      await wait(FAST ? 100 : 350);
    } finally {
      ov.hidden = true; document.body.style.overflow = "";
    }
  }
  const wait = ms => new Promise(r => setTimeout(r, ms));

  let running = false; // one scan at a time: double clicks and a second tap are ignored
  // opts.source: aa | upload | manual (saved with the scan).
  // Logged in: a portfolio scanned before opens its saved report (no engine,
  // no AI call); a new or changed portfolio is scanned and then saved.
  async function run(input, opts = {}) {
    if (!input.holdings.length) return toast(t("Add at least one holding"));
    if (running) return toast(t("A scan is already running"));
    running = true;
    try {
      if (ACC && ACC.active) {
        const hit = await ACC.match(input);
        if (hit) { await openSaved(hit.id, { matched: true }); return; }
      }
      // Switch ideas use the live AMFI ranking; never hold the scan up for long.
      if (window.XRayData && window.XRayData.loadPicks) await Promise.race([window.XRayData.loadPicks(), wait(4000)]);
      const analysis = E.analyse(input, CFG);
      // Run the rulebook (js/rulebook.js): the AI explains the rules that fired.
      if (window.XRayRules) analysis.rules = window.XRayRules.evaluate(analysis, CFG);
      // "Show my report now" stops waiting for the model; the offline writer fills in.
      const stopAI = new AbortController();
      const aiPromise = AI.explain(analysis, L.lang, { signal: stopAI.signal });
      await scanAnimation(aiPromise, () => stopAI.abort());
      const ai = await aiPromise;
      const partner = EW ? EW.partner : CFG.partners.find(p => p.city.toLowerCase() === String(input.city || "").toLowerCase()) || CFG.partners[0];
      current = { input, analysis, ai, partner };
      if (ACC && ACC.active) {
        const scan = current;
        ACC.save({ input, result: { analysis, ai, partner }, source: opts.source || "other", lang: L.lang })
          .then(s => { if (s) { scan.savedId = s.id; scan.savedAt = s.createdAt; } });
      }
      if (!USER) { bump("runs"); bump("aum", Math.round(analysis.totals.value * (1 - analysis.njShare / 100))); }
      showReport(true);
      render();
    } catch (e) {
      console.error("[WealthGenix] scan failed", e);
      toast(t("Something went wrong. Please try again."));
    } finally {
      running = false;
    }
  }

  // ---------------------------------------------------------- render report
  // ---------------------------------------------------------- saved scans
  // Opens a stored result exactly as it was saved: the rules engine and the AI
  // model are not run again.
  async function openSaved(id, opts = {}) {
    let scan;
    try { scan = await ACC.load(id); } catch (e) { return toast(t("Could not open this scan. Please try again.")); }
    const r = scan.result || {};
    if (!r.analysis || !r.ai) return toast(t("Could not open this scan. Please try again."));
    current = { input: scan.input, analysis: r.analysis, ai: r.ai, partner: r.partner || CFG.partners[0], savedId: scan.id, savedAt: scan.createdAt };
    showReport(true);
    render();
    scrollTo({ top: 0 });
    toast(f(opts.matched ? "scan.same" : "scan.opened", { d: new Date(scan.createdAt).toLocaleDateString(L.locale(), { day: "numeric", month: "short", year: "numeric" }) }));
  }
  function initSaved() {
    if (!ACC) return;
    ACC.onOpen = id => { if (!running) openSaved(id); };
    document.addEventListener("wg:history", () => { if (document.body.classList.contains("report-mode")) showReport(false); });
    document.addEventListener("wg:logout", () => { current = null; showReport(false); $("#report").hidden = true; scrollTo({ top: 0 }); });
  }

  function render(opts = {}) {
    const { input, analysis: a, ai, partner } = current;
    const rep = $("#report");
    rep.hidden = false;

    $("#rAvatar").textContent = input.avatar || "ME";
    $("#rName").textContent = `${a.investor.name}${a.investor.age ? ", " + a.investor.age : ""}`;
    $("#rMeta").textContent = `${t("Scan report")} · ${(current.savedAt ? new Date(current.savedAt) : new Date()).toLocaleDateString(L.locale(), { day: "numeric", month: "short", year: "numeric" })}${a.investor.city ? " · " + a.investor.city : ""}`;
    const st = $("#rStatus");
    st.className = "status-badge " + (a.status === "nj_client" ? "nj" : a.status === "mixed" ? "mixed" : "non");
    st.textContent = a.status === "nj_client" ? "✓ " + t("NJ client") : a.status === "mixed" ? f("pct.withnj", { n: a.njShare }) : t("Not an NJ client");
    const d = a.data || {};
    const db = $("#rData");
    db.className = "data-badge " + (d.mode === "live" ? "live" : "illus");
    db.innerHTML = d.mode === "live" ? `<i></i>${f("live.data", { d: L.date(d.asOf) })}` : `<i></i>${t("Illustrative data")}`;
    db.title = d.mode === "live" ? `Returns computed from AMFI NAVs. Live: ${d.liveFunds.join(", ") || "benchmark only"}.` : "Demo figures from config.js";
    $("#sources").innerHTML = `<h4>${t("Data and sources")}</h4><ul>
      ${(d.sources || []).map(x => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a>${x.asOf ? ` <span class="tag-live">${esc(f("as.of", { d: L.date(x.asOf) }).toUpperCase())}</span>` : ""}</li>`).join("")}
      <li>${t("Returns are trailing 3-year annualised (CAGR) from NAV history.")} ${d.illustrativeFunds && d.illustrativeFunds.length ? f("src.illus", { list: esc(d.illustrativeFunds.join(", ")) }) : ""}</li>
      <li>${t("Expense ratios come from category medians and scheme factsheets, updated monthly. Overlap uses each scheme's published top-10 holdings.")}</li>
      ${CFG.tax ? `<li>${f("src.tax", { d: L.date(CFG.tax.asOf) })}</li>` : ""}
    </ul>`;
    if ($("#rSource")) $("#rSource").textContent = ai.source === "live" ? f("explained.by", { m: AI.status.model }) : t("Explained by WealthGenix AI (demo mode)");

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
    ].map(([l, v, c]) => `<div class="kpi"><small>${t(l)}</small><b class="${c}">${v}</b></div>`).join("");

    // NJ banner
    const ban = $("#njBanner");
    if (a.status === "nj_client") {
      ban.innerHTML = `<div class="inner good"><span class="ico">🏆</span><div><b>Great choice. Your money is with NJ.</b><p>${esc(ai.nj_message)}</p></div><button class="btn btn-ghost btn-sm" data-lead>Book a review</button></div>`;
    } else {
      ban.innerHTML = `<div class="inner push"><span class="ico">💡</span><div><b>${a.status === "mixed" ? "Your NJ fund is working. The rest can do better." : "There is a better way to grow this money."}</b><p>${esc(ai.nj_message)}</p></div><button type="button" class="btn btn-gold btn-sm magnetic" data-lead>${t("Contact an NJ advisor for free")}</button></div>`;
    }

    // "Contact an NJ advisor for free" after each feature of the report
    $$("#report [data-advisor]").forEach(el => { el.innerHTML = advisorBlock(el.dataset.advisor); });

    // the scan, drawn as charts from this scan's own numbers
    renderCharts(a, ai, input);

    // rule checks: every rule that fired, grouped by severity
    const rs = a.rules;
    $("#rulesCard").hidden = !rs || !rs.triggered;
    if (rs && rs.triggered) {
      const issues = rs.triggered.filter(r => r.severity !== "good" && r.severity !== "info");
      $("#rulesTitle").textContent = f("rules.title", { n: rs.total });
      $("#rulesSub").textContent = f("rules.sub", { n: issues.length, g: rs.counts.good || 0 });
      const groups = [["high", "High impact"], ["medium", "Worth fixing"], ["low", "Minor"], ["info", "Notes"], ["good", "Going well"]];
      $("#rulesList").innerHTML = groups.map(([sev, label]) => {
        const list = rs.triggered.filter(r => r.severity === sev);
        return list.length ? `<h5 class="sev-${sev}">${t(label)} <small>${list.length}</small></h5><ul>${list.map(r =>
          `<li class="sev-${sev}"><b>${esc(r.title)}</b><p>${esc(r.finding)}</p>${sev !== "good" ? `<p class="why">${esc(r.meaning)}</p><p class="act">→ ${esc(r.action)}</p>` : ""}<code>${esc(r.id)}</code></li>`).join("")}</ul>` : "";
      }).join("");
    }

    // portfolio mix by asset type
    const MIXC = { mf: "var(--primary)", stock: "var(--primary-2)", ipo: "#a78bfa", bond: "var(--accent)", fd: "#fb7185", gold: "#facc15" };
    $("#mixCard").hidden = a.mix.length < 2;
    $("#mixBar").innerHTML = a.mix.map(m => `<i style="--w:${m.share}%;background:${MIXC[m.kind]}" title="${esc(m.label)} ${m.share}%"></i>`).join("");
    $("#mixLegend").innerHTML = a.mix.map(m => `<span><i style="background:${MIXC[m.kind]}"></i><b>${esc(m.label)}</b> ${m.share}% · ₹${fmt(m.value)}${m.njValue ? ` <em class="nj-tag">${Math.round(m.njValue / m.value * 100)}% NJ</em>` : ""}</span>`).join("");


    // actions
    $("#actions").innerHTML = ai.actions.slice(0, 3).map((x, i) => `<li style="--d:${i * .15}s"><b>${esc(x.title)}</b><p>${esc(x.why)}</p></li>`).join("");

    // Switch ideas: real schemes from any fund house (live AMFI data), to act on with an NJ advisor
    const sw = a.njSuggestions;
    $("#switchBlock").hidden = !sw.length;
    $("#switchBlock .sub-h").textContent = t("Better options to discuss with an NJ advisor");
    $("#switchGrid").innerHTML = sw.map((s, i) => `<div class="switch">
        <span class="uplift">${esc(t(s.uplift || `+${s.upliftPct}% a year`))}</span>
        <span class="kind-tag">${esc(t(KINDS[s.kind] || "Mutual fund"))}</span>
        <div class="from-to">
          <div class="side old"><small>You hold</small><b>${esc(s.replace)}</b><em class="${String(s.fromVal || "").length > 8 ? "long" : ""}">${esc(s.fromVal || (s.replaceCagr3 != null ? s.replaceCagr3 + "%" : ""))}</em></div>
          <span class="arrow"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>
          <div class="side new"><small>${s.withAmc ? esc(s.withAmc) : "Consider"}</small><b>${esc(s.withName)}</b><em class="${String(s.toVal || "").length > 8 ? "long" : ""}">${esc(t(s.toVal || s.withCagr3 + "%"))}</em></div>
        </div>
        <p class="why">${ai.reasons && ai.reasons[i] ? esc(ai.reasons[i]) : `${t("Why:")} ${esc(s.reason.replace(/\.$/, ""))}.${s.withCagr3 != null ? ` ${esc(s.withName)}: ${s.withCagr3}% a year over 3 years (AMFI NAVs${s.asOf ? " as of " + esc(L.date(s.asOf)) : ""})${s.withTer != null ? `, ${s.withTer}% expense ratio` : ""}.` : s.note ? " " + esc(s.note) : ""}`}</p>
        <button type="button" class="btn btn-primary btn-sm magnetic" data-lead ${s.with ? `data-invest="${s.with}"` : ""}>${t("Contact an NJ advisor for free")}<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
      </div>`).join("");

    // partner card
    $("#partnerCard").innerHTML = `
      <span class="eyebrow"><span class="dot"></span> ${t(a.status === "nj_client" ? "Your NJ partner" : "Recommended NJ partner")}</span>
      <div class="p-top"><span class="avatar">${partner.name.split(" ").map(w => w[0]).join("")}</span><div><b>${esc(partner.name)}</b><small>${esc(partner.firm)} · ${esc(partner.city)} · ${esc(partner.arn)}</small></div></div>
      <div class="p-stats"><span><b>★ ${partner.rating}</b>rating</span><span><b>${partner.clients}+</b>families</span><span><b>${partner.years} yrs</b>experience</span></div>
      <p class="muted">${esc(ai.partner_pitch)}</p>
      <div class="p-btns">
        <button class="btn btn-primary magnetic" data-lead>Fix this with an NJ partner<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
        <a class="btn btn-ghost" href="tel:${partner.phone}">Call</a>
        <a class="btn btn-ghost" target="_blank" rel="noopener" href="https://wa.me/${partner.whatsapp}?text=${encodeURIComponent(f("wa.text", { n: partner.name.split(" ")[0], s: a.score }))}">WhatsApp</a>
      </div>`;
    wireStoreLinks(rep);

    // chat
    window.ChatUI.setReport(a, {
      model: AI.status.live ? f("powered.by", { m: AI.status.model }) : t("AI analyst · demo mode"), // the chat itself uses the live model even if the report fell back
      chipList: [f("chip.score", { s: a.score }), t("How do my funds compare to Nifty 50?"), t("How can I save tax?"), t("Am I on track for my goal?")],
    });

    resetWhatIf();
    L.apply(rep);

    // scroll + animate
    if (!opts.noScroll) scrollTo({ top: 0, behavior: "auto" }); // the report is its own screen now
    setTimeout(() => {
      arc.style.stroke = gColor; arc.style.strokeDashoffset = 395.8 * (1 - a.score / 100);
      M.countUp($("#scoreVal"), a.score, { dur: 2000 });
      M.typeText($("#aiHeadline"), ai.headline).then(() => { $("#aiSummary").style.opacity = 1; });
      $("#aiSummary").innerHTML = esc(ai.summary) + (ai.data_note ? `<br/><span class="data-note">${esc(ai.data_note)}</span>` : ""); $("#aiSummary").style.opacity = 0; $("#aiSummary").style.transition = "opacity .8s";
    }, 450);
    const animateIn = () => {
      $$(".chart-card, .actions li").forEach(el => { el.classList.remove("in"); M.observe(el); });
      const io = new IntersectionObserver(es => es.forEach(e => {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        animateChart(e.target);
      }), { threshold: .15 });
      $$("#charts .c-body").forEach(el => io.observe(el));
    };
    animateIn();
    M.magnetic(rep); M.tilt(rep);
  }

  // ---------------------------------------------------------- scan charts
  // Every check of the scan is drawn as a chart from the analysis itself (no
  // example figures). The AI's plain-language note sits under each chart.
  const CHECK_ICON = { cost: "ci-cost", overlap: "ci-overlap", performance: "ci-perf", allocation: "ci-alloc", goal: "ci-goal", fixedIncome: "ci-fixed", concentration: "ci-conc", tax: "ci-tax" };
  const SEV_LABEL = { high: "High impact", medium: "Worth fixing", low: "Minor", good: "Healthy" };
  // Calm chart palette (css "Chart palette": --v1..--v6, validated light and
  // dark). Colour follows the entity, never its rank.
  const CLASS_COLOR = { Equity: "var(--v2)", Debt: "var(--v1)", Hybrid: "var(--v4)", Commodities: "var(--v3)", Other: "var(--v-muted)" };
  const pct1 = v => `${Math.round(v * 10) / 10}%`;

  // One horizontal bar row: label | track (fill + optional marker) | value.
  function hbar({ label, sub = "", w, color, marker, markerTitle = "", value, tip }) {
    return `<div class="bar-row" title="${esc(tip || `${label}: ${value}`)}"><span class="nm">${esc(label)}${sub}</span>
      <span class="track"><span class="fill" data-w="${Math.max(0, Math.min(100, w))}" style="background:${color}"></span>${marker != null ? `<span class="bm" style="left:${Math.max(0, Math.min(100, marker))}%" title="${esc(markerTitle)}"></span>` : ""}</span>
      <span class="v">${value}</span></div>`;
  }
  const legend = items => `<div class="legend">${items.map(([c, l, line]) => `<span><i style="background:${c}${line ? ";width:2px" : ""}"></i>${l}</span>`).join("")}</div>`;
  const empty = msg => `<p class="c-empty">${t(msg)}</p>`;

  // Multi-slice donut: 2px gaps between slices, legend beside it.
  function sliceDonut(rows, centre, centreSub) {
    const R = 48, C = 2 * Math.PI * R, gap = rows.length > 1 ? 2 : 0;
    let at = 0;
    const segs = rows.map(r => {
      const len = Math.max(0, (r.share / 100) * C - gap);
      const s = `<circle class="d-seg" cx="60" cy="60" r="${R}" style="stroke:${r.color}" data-len="${len}" stroke-dashoffset="${-at}"><title>${esc(r.label)}: ${pct1(r.share)} · ₹${fmt(r.value)}</title></circle>`;
      at += (r.share / 100) * C;
      return s;
    }).join("");
    return `<div class="pie-wrap"><div class="pie"><svg viewBox="0 0 120 120"><circle class="d-track" cx="60" cy="60" r="${R}"/>${segs}</svg><div class="pie-c"><b>${centre}</b><small>${centreSub}</small></div></div>
      <ul class="pie-legend">${rows.map(r => `<li title="${esc(r.label)}: ${pct1(r.share)} · ₹${fmt(r.value)}"><i style="background:${r.color}"></i><span>${esc(r.label)}</span><b>${pct1(r.share)}</b><small>₹${fmt(r.value)}</small></li>`).join("")}</ul></div>`;
  }

  function chartCard({ key, title, sub = "", body, check, wide, ai }) {
    const sev = check ? check.severity : "";
    const ic = CHECK_ICON[key];
    const svg = ic ? ($(`#checks .check-card .${ic}`) || {}).innerHTML || "" : "";
    return `<article class="chart-card glass${sev ? " sev-" + sev : ""}${wide ? " wide" : ""}" data-key="${key}">
      <header><h4>${ic ? `<span class="ci ${ic}">${svg}</span>` : ""}<span>${t(title)}${sub ? `<small>${sub}</small>` : ""}</span></h4>${sev ? `<span class="sev">${t(SEV_LABEL[sev])}</span>` : ""}</header>
      <div class="c-body">${body}</div>
      ${ai ? `<details class="c-ai"><summary>${t("What this means")}</summary>${ai}</details>` : ""}
    </article>`;
  }

  function renderCharts(a, ai, input) {
    const ck = k => a.checks.find(c => c.key === k);
    const note = k => { const c = ck(k); if (!c) return ""; const fact = (ai.facts && ai.facts[k]) || c.fact, why = ai.insights && ai.insights[k];
      return `<p>${esc(fact)}</p>${why ? `<p class="ai">${esc(why)}</p>` : ""}`; };
    const wide = [], pairs = [];

    // 1. Why this score: each check has a share of the 100 points; the bar
    // shows how many of its points the portfolio kept. Same numbers the rules
    // engine used, one calm colour, a plain status word next to each.
    const scored = a.checks.filter(c => c.max > 0);
    const lostSum = Math.round(scored.reduce((s, c) => s + c.penalty, 0) * 10) / 10;
    const raw = 100 - lostSum, limited = raw > 99.5 || raw < 4.5; // the engine keeps scores within 5..99
    const why = scored.slice().sort((x, y) => (y.penalty / y.max) - (x.penalty / x.max)).map(c => {
      const kept = Math.round((c.max - c.penalty) * 10) / 10, sev = c.severity || "good";
      return `<li title="${esc(c.fact)}">
        <span class="w-nm">${esc(t(c.title))}</span>
        <span class="w-sev sev-${sev}">${t(SEV_LABEL[sev] || "Healthy")}</span>
        <span class="w-track" title="${esc(f("why.kept", { p: kept, m: c.max }))}"><span class="fill" data-w="${kept / c.max * 100}"></span></span>
        <b class="w-pts">${kept}<small> / ${c.max}</small></b>
        <p class="w-why">${esc((ai.facts && ai.facts[c.key]) || c.fact)}</p></li>`;
    }).join("");
    wide.push(chartCard({ key: "score", title: "Why this score?", wide: true, sub: f("why.sub", { s: a.score }),
      body: `<div class="score-strip"><div class="ss-num"><b>${a.score}</b><small>/100</small></div>
          <div class="ss-bar"><div class="stack" role="img" aria-label="${esc(f("why.lost", { l: Math.round((100 - a.score) * 10) / 10 }))}"><i class="seg kept" data-w="${a.score}"></i><i class="seg lost" data-w="${100 - a.score}"></i></div>
          <div class="stack-axis"><span><i class="k"></i>${t("Points you kept")}</span><span><i class="l"></i>${f("why.lost", { l: Math.round((100 - a.score) * 10) / 10 })}</span></div></div></div>
        <h5 class="why-h">${t("Points kept in each check")} <small>${t("a full bar means nothing to fix")}</small></h5>
        <ol class="why-list">${why}</ol>
        ${limited ? `<p class="c-cap">${t("Scores are kept between 5 and 99, so the total is capped.")}</p>` : ""}
        ${a.checks.some(c => c.key === "tax") ? `<p class="c-cap">${t("The tax scan is shown for information and does not change the score.")}</p>` : ""}` }));

    // 2. Portfolio vs the market (js/growth.js draws it once data arrives).
    if (a.holdings.some(h => h.value > 0)) wide.push(chartCard({ key: "growth", title: "Your portfolio vs the market", wide: true, sub: t("growth of your money compared with Nifty indices"),
      body: `<div class="growth" id="growthChart"><p class="c-empty">${t("Loading market data…")}</p></div>` }));

    // 3 + 4. Mutual funds by asset class, then by category.
    const mm = a.mfMix || { byClass: [], byCategory: [], funds: 0, total: 0 };
    if (mm.byClass.length) {
      pairs.push(chartCard({ key: "fundClass", title: "Your funds by asset class", sub: t("share of your mutual fund money"),
        body: sliceDonut(mm.byClass.map(r => ({ ...r, label: t(r.label), color: CLASS_COLOR[r.label] || "var(--v-muted)" })), `₹${fmt(mm.total)}`, f(mm.funds === 1 ? "funds.one" : "funds.n", { n: mm.funds })) }));
      const top = Math.max(...mm.byCategory.map(r => r.share));
      pairs.push(chartCard({ key: "fundCat", title: "Your funds by category", sub: t("flexi cap, mid cap, gold, sector funds and more"),
        body: `<div class="bars">${mm.byCategory.map(r => hbar({ label: t(r.label), sub: r.count > 1 ? ` <em>×${r.count}</em>` : "", w: r.share / top * 100, color: "var(--v1)", value: pct1(r.share), tip: `${t(r.label)}: ${pct1(r.share)} · ₹${fmt(r.value)}` })).join("")}</div>` }));
    }

    // 5. Performance vs benchmark (every holding with a return).
    const pc = ck("performance"), perf = pc.data.funds;
    const pmax = Math.max(1, ...perf.map(p => p.cagr3), ...perf.map(p => p.benchmarkCagr3)) * 1.1;
    const vcol = v => (v === "trailing" ? "var(--c-bad)" : v === "in_line" ? "var(--v3)" : "var(--v1)");
    wide.push(chartCard({ key: "performance", check: pc, wide: true, title: "Your holdings vs benchmark", sub: t("% a year: 3-year for funds, since purchase for stocks and IPOs"), ai: note("performance"),
      body: perf.length ? `<div class="bars" id="perfChart">${perf.map(p => hbar({ label: p.fund, sub: `${p.nj ? "<b>NJ</b>" : ""}${p.live ? "<i>● LIVE</i>" : ""}`, w: Math.max(p.cagr3, 0) / pmax * 100, color: vcol(p.verdict),
        marker: p.benchmarkCagr3 / pmax * 100, markerTitle: `${p.benchmark} ${p.benchmarkCagr3}%`, value: `${p.cagr3}%`, tip: `${p.fund}: ${p.cagr3}% · ${p.benchmark} ${p.benchmarkCagr3}%` })).join("")}
        ${legend([["var(--v1)", t("Beating")], ["var(--v3)", t("In line")], ["var(--c-bad)", t("Trailing")], ["var(--ink)", f("bm.legend", { n: esc(CFG.benchmarks.equity.name), v: CFG.benchmarks.equity.cagr3 }), 1]])}</div>` : empty("No holdings with a return to compare yet.") }));

    // 6. Cost: each fund's expense ratio vs its category median.
    const cc = ck("cost"), rows = cc.data.rows;
    const cmax = Math.max(0.5, ...rows.map(r => Math.max(r.ter, r.median))) * 1.15;
    pairs.push(chartCard({ key: "cost", check: cc, title: "Cost", sub: t("expense ratio, % a year"), ai: note("cost"),
      body: rows.length ? `<div class="bars">${rows.map(r => hbar({ label: r.fund, w: r.ter / cmax * 100, color: r.ter > r.median + 0.05 ? "var(--v3)" : "var(--v1)", marker: r.median / cmax * 100,
        markerTitle: `${t("Category median")} ${r.median}%`, value: `${r.ter}%`, tip: `${r.fund}: ${r.ter}% · ${t("Category median")} ${r.median}%` })).join("")}
        ${legend([["var(--v3)", t("Above median")], ["var(--v1)", t("At or below median")], ["var(--ink)", t("Category median"), 1]])}</div>
        ${cc.data.extraPerYear > 0 ? `<p class="c-cap">${f("cost.cap", { v: fmt(cc.data.extraPerYear) })}</p>` : ""}` : empty("No mutual funds, so there are no fund costs to compare.") }));

    // 7. Overlap heatmap: share of top-10 stocks each pair of funds has in common.
    const oc = ck("overlap"), m = oc.data.matrix || { funds: [], pct: [] };
    const n = m.funds.length;
    pairs.push(chartCard({ key: "overlap", check: oc, title: "Overlap", sub: t("% of top-10 stocks two funds share"), ai: note("overlap"),
      body: n >= 2 ? `<div class="heat" style="--n:${n}"><span></span>${m.funds.map((_, j) => `<span class="hx">${j + 1}</span>`).join("")}
        ${m.funds.map((fa, i) => `<span class="hy" title="${esc(fa)}">${i + 1}. ${esc(fa)}</span>${m.pct[i].map((v, j) => i === j ? `<span class="cell self"></span>`
          : `<span class="cell${v >= 50 ? " hot" : ""}" style="--v:${v / 100}" title="${esc(fa)} × ${esc(m.funds[j])}: ${v}%">${v ? v : ""}</span>`).join("")}`).join("")}</div>
        <div class="legend heat-scale"><span>0%</span><i class="ramp"></i><span>100%</span><span>${t("50% or more: they hold mostly the same stocks")}</span></div>`
        : empty("You need two or more funds with holdings data to check overlap.") }));

    // 8. Allocation: your equity / debt split next to the one suggested for the goal.
    const alc = ck("allocation"), al = alc.data;
    const split = (eq, label) => `<div class="split-row"><span class="sp-lbl">${label}</span><div class="split" title="${esc(label)}: ${eq}% / ${100 - eq}%">
        <i class="eq" data-w="${eq}">${eq >= 14 ? `${eq}%` : ""}</i><i class="dt" data-w="${100 - eq}">${100 - eq >= 14 ? `${100 - eq}%` : ""}</i></div></div>`;
    pairs.push(chartCard({ key: "allocation", check: alc, title: "Allocation", sub: t("yours vs suggested for your goal"), ai: note("allocation"),
      body: `<div class="splits" id="allocChart">${split(al.equity, t("You now"))}${split(al.recommendedEquity, f("alloc.suggested", { n: input.goal.years }))}</div>
        ${legend([["var(--v2)", t("Equity")], ["var(--v1)", t("Debt and other")]])}` }));

    // 9. Goal: projected corpus vs the goal amount.
    const gc = ck("goal"), g = gc.data;
    const gmax = Math.max(g.projected, g.goal.amount) * 1.05;
    pairs.push(chartCard({ key: "goal", check: gc, title: "Goal progress", sub: esc(g.goal.name ? t(g.goal.name) : ""), ai: note("goal"),
      body: `<div class="goal-bar" data-p="${g.progress}"><i></i><span>0%</span></div>
        <div class="bars mt">${hbar({ label: t("Projected at current SIP"), w: g.projected / gmax * 100, color: "var(--v1)", value: `₹${fmt(g.projected)}` })}
        ${hbar({ label: t("Your goal"), w: g.goal.amount / gmax * 100, color: "var(--v2)", value: `₹${fmt(g.goal.amount)}` })}</div>
        ${g.extraSipNeeded > 0 ? `<p class="c-cap">${f("goal.cap", { v: fmt(g.extraSipNeeded) })}</p>` : ""}` }));

    // 10. Fixed income: return after tax vs inflation.
    const fc = ck("fixedIncome");
    if (fc) {
      const d = fc.data, fmax = Math.max(d.inflation, ...d.rows.map(r => r.rate)) * 1.15;
      pairs.push(chartCard({ key: "fixedIncome", check: fc, title: "Fixed income", sub: f("fi.sub", { s: d.taxSlab }), ai: note("fixedIncome"),
        body: `<div class="bars">${d.rows.map(r => hbar({ label: r.name, sub: r.rating ? ` <em>${esc(r.rating)}</em>` : "", w: Math.max(0, r.postTax) / fmax * 100, color: r.real < 0 ? "var(--c-bad)" : "var(--v1)",
          marker: d.inflation / fmax * 100, markerTitle: `${t("Inflation")} ${d.inflation}%`, value: `${r.postTax}%`, tip: `${r.name}: ${r.rate}% → ${r.postTax}% · ${t("Inflation")} ${d.inflation}%` })).join("")}
          ${legend([["var(--c-bad)", t("Below inflation")], ["var(--v1)", t("Beats inflation")], ["var(--ink)", `${t("Inflation")} ${d.inflation}%`, 1]])}</div>` }));
    }

    // 11. Stocks & IPOs: share of the whole portfolio in each, vs a 10% limit.
    const sc = ck("concentration");
    if (sc) {
      const direct = a.holdings.filter(h => h.kind === "stock" || h.kind === "ipo").map(h => ({ name: h.name, kind: h.kind, share: a.totals.value ? h.value / a.totals.value * 100 : 0, value: h.value, loss: h.value < h.invested }))
        .sort((x, y) => y.share - x.share);
      const smax = Math.max(12, ...direct.map(x => x.share)) * 1.1;
      pairs.push(chartCard({ key: "concentration", check: sc, title: "Stocks & IPOs", sub: t("% of your whole portfolio"), ai: note("concentration"),
        body: `<div class="bars">${direct.map(x => hbar({ label: x.name, sub: x.kind === "ipo" ? " <em>IPO</em>" : "", w: x.share / smax * 100, color: x.share > 10 ? "var(--v3)" : "var(--v2)",
          marker: 10 / smax * 100, markerTitle: t("10% limit for one stock"), value: pct1(x.share), tip: `${x.name}: ${pct1(x.share)} · ₹${fmt(x.value)}${x.loss ? " · " + t("below what you paid") : ""}` })).join("")}
          ${legend([["var(--v3)", t("Over 10%")], ["var(--v2)", t("Within limit")], ["var(--ink)", t("10% limit for one stock"), 1]])}</div>` }));
    }

    // 12. Tax: what you could save, source by source (not scored).
    const tc = ck("tax");
    if (tc) {
      const d = tc.data;
      const trows = [["Tax-free gains to book", d.harvestSave, "var(--v1)"], ["Losses that offset gains", d.lossSave, "var(--v1)"], ["Unused 80C limit", d.save80C, "var(--v1)"], ["Tax if you switch", d.switchTax, "var(--v3)"]].filter(r => r[1] > 0);
      const tmax = Math.max(1, ...trows.map(r => r[1])) * 1.1;
      pairs.push(chartCard({ key: "tax", check: tc, title: "Tax scan", sub: t("₹ this year, not part of the score"), ai: note("tax"),
        body: trows.length ? `<div class="bars">${trows.map(([l, v, c]) => hbar({ label: t(l), w: v / tmax * 100, color: c, value: `₹${fmt(v)}` })).join("")}
          ${legend([["var(--v1)", t("You could save")], ["var(--v3)", t("Tax you would pay")]].filter(([c]) => trows.some(r => r[2] === c)))}</div>` : empty("Nothing to harvest this year, and no tax leaks found.") }));
    }

    // Layout: full-width cards first, then the rest two to a row. A last card
    // without a partner spans the row, so no row is ever half empty.
    if (pairs.length % 2) pairs[pairs.length - 1] = pairs[pairs.length - 1].replace('class="chart-card glass', 'class="chart-card glass wide');
    $("#charts").innerHTML = wide.slice(0, 2).join("") + pairs.slice(0, 2).join("") + wide.slice(2).join("") + pairs.slice(2).join("");
    if (window.XRayGrowth) window.XRayGrowth.mount($("#growthChart"), a, CFG);
  }

  function animateChart(body) {
    $$(".fill", body).forEach(el => { el.style.width = el.dataset.w + "%"; });
    $$(".seg, .split i", body).forEach(el => { el.style.flexBasis = el.dataset.w + "%"; });
    $$(".d-eq, .d-seg", body).forEach(c => { c.style.strokeDasharray = `${c.dataset.len} 999`; });
    const gb = $(".goal-bar", body);
    if (gb) { const p = +gb.dataset.p, w = Math.min(100, p), i = $("i", gb); i.style.width = w + "%"; M.countUp($("span", gb), p, { suffix: "%" }); }
  }

  // ---------------------------------------------------------- chat
  // Ask WealthGenix lives in js/chat.js (ChatService + the chat sheet); the
  // robot mascot (js/mascot.js) opens it from anywhere on the page.
  function initChat() {
    window.ChatUI.init(ROLE === "ewealth" ? { ai: window.NJRoles.ewealthAI(AI) } : {});
    window.Mascot.mount({ onOpen: from => window.ChatUI.open(from) });
    if (params.get("chat") === "1") window.ChatUI.open(window.Mascot.button);
  }

  // ---------------------------------------------------------- lead modal
  function initLead() {
    const modal = $("#leadModal");
    // A call can be booked from a scan report or from a goal plan.
    let from = "xray";
    const goalPartner = () => (EW ? EW.partner : CFG.partners[0]);
    document.addEventListener("click", e => {
      const goal = e.target.closest("[data-lead-goal]") && Goal.plan;
      if ((e.target.closest("[data-lead]") && current) || goal) {
        from = goal ? "goal" : "xray";
        $("#lmPartner").textContent = goal ? goalPartner().name : current.partner.name;
        $("#leadForm").hidden = false; $("#leadDone").hidden = true;
        $("#leadSubmit [name=name]").value = goal ? (($("#manualForm [name=name]") || {}).value || "").trim() : current.analysis.investor.name;
        modal.hidden = false;
        setTimeout(() => $("#leadSubmit [name=phone]").focus({ preventScroll: true }), 50);
      }
      if (e.target.closest("[data-close]") || e.target === modal) modal.hidden = true;
    });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !modal.hidden) modal.hidden = true; });
    let sending = false;
    $("#leadSubmit").addEventListener("submit", async e => {
      e.preventDefault();
      if (sending || (from === "xray" && !current) || (from === "goal" && !Goal.plan)) return;
      const fd = new FormData(e.target), a = from === "xray" ? current.analysis : null, gp = Goal.plan;
      const lead = from === "goal" ? {
        source: "goal-plan", investor: fd.get("name"), phone: fd.get("phone"), slot: fd.get("slot"), partner: goalPartner().name,
        goal: GOAL_NAMES[gp.type], goal_cost_then: gp.target, years: gp.years, risk: gp.risk,
        sip_needed: gp.needSip, sip_capacity: gp.sip, progress: gp.progress, mix: gp.mix.map(m => `${m.category} ${m.weight}%`),
      } : {
        investor: fd.get("name"), phone: fd.get("phone"), slot: fd.get("slot"), partner: current.partner.name,
        score: a.score, status: a.status, portfolio: a.totals.value, njShare: a.njShare,
        top_actions: current.ai.actions.slice(0, 3).map(x => x.title),
        opportunity: a.njSuggestions.map(s => `${s.replace} → ${s.withName}`),
      };
      try { localStorage.setItem("xray_leads", JSON.stringify([...(JSON.parse(localStorage.getItem("xray_leads") || "[]")), lead])); } catch (_) {}
      const post = AI.timedFetch("api/lead", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(lead) }, 12000);
      if (USER) {
        // Real users: only say "Call booked" once the server has the request.
        const btn = $("#leadSubmit button"); sending = true; btn.disabled = true;
        const ok = await post.then(r => r.ok, () => false);
        sending = false; btn.disabled = false;
        if (!ok) return toast(t("Could not save your request. Check your connection and try again."));
      } else post.catch(() => {}); // the NJ demo also works offline
      $("#leadDoneText").textContent = f(USER ? "lead.done.user" : "lead.done", { n: lead.partner, s: t(lead.slot) });
      if ($("#leadCard") && !a) $("#leadCard").innerHTML = `
        <div class="row"><b>${esc(lead.investor)}</b><span>${t("Goal-based investing")}</span></div>
        <div class="row"><span>${t("Goal")}</span><b>${esc(Goal.name())} · ${f("n.years", { n: gp.years })}</b></div>
        <div class="row"><span>${t("Goal cost by then")}</span><b>₹${fmt(gp.target)}</b></div>
        <div class="row"><span>${t("Monthly SIP needed")}</span><b style="color:var(--ok)">₹${fmt(gp.needSip)}</b></div>
        <div class="row"><span>${t("Call slot")}</span><b>${esc(t(lead.slot))}</b></div>
        <div class="talk"><b style="color:var(--ink)">${t("Talking points")}</b><br/>${gp.mix.map(m => "• " + esc(t(m.category)) + " " + m.weight + "%").join("<br/>")}</div>`;
      else if ($("#leadCard")) $("#leadCard").innerHTML = `
        <div class="row"><b>${esc(lead.investor)}</b><span>${a.investor.age ? f("n.yrs", { n: a.investor.age }) + " · " : ""}${esc(a.investor.city || "")}</span></div>
        <div class="row"><span>${t("Wealth Health Score")}</span><b>${a.score}/100</b></div>
        <div class="row"><span>${t("Portfolio")}</span><b>₹${fmt(a.totals.value)} · ${f("pct.nj", { n: a.njShare })}</b></div>
        <div class="row"><span>${t("AUM opportunity")}</span><b style="color:var(--ok)">₹${fmt(a.totals.value * (1 - a.njShare / 100))}</b></div>
        <div class="row"><span>${t("Call slot")}</span><b>${esc(t(lead.slot))}</b></div>
        <div class="talk"><b style="color:var(--ink)">${t("Talking points")}</b><br/>${lead.top_actions.map(t => "• " + esc(t)).join("<br/>")}</div>`;
      $("#leadForm").hidden = true; $("#leadDone").hidden = false;
      if (!USER) bump("leads");
    });
  }

  // ---------------------------------------------------------- NJ business view
  const STATS_KEY = "xray_stats";
  function getStats() { try { return JSON.parse(localStorage.getItem(STATS_KEY)) || { runs: 0, leads: 0, aum: 0 }; } catch (_) { return { runs: 0, leads: 0, aum: 0 }; } }
  function bump(k, by = 1) { const st = getStats(); st[k] += by; try { localStorage.setItem(STATS_KEY, JSON.stringify(st)); } catch (_) {} showStats(); }
  function showStats(animate) {
    if (!$("#liveRuns")) return;
    const st = getStats();
    if (animate) {
      M.countUp($("#liveRuns"), st.runs); M.countUp($("#liveLeads"), st.leads);
      M.countUp($("#liveAum"), st.aum, { prefix: "₹", format: v => fmt(v) });
    } else {
      $("#liveRuns").textContent = st.runs; $("#liveLeads").textContent = st.leads; $("#liveAum").textContent = "₹" + fmt(st.aum);
    }
  }
  // ---------------------------------------------------------- language
  function initLang() {
    const btn = $("#langBtn"), menu = $("#langMenu");
    const mark = () => { $("#langCode").textContent = { en: "EN", hi: "हि", gu: "ગુ" }[L.lang]; $$("[data-lang]", menu).forEach(b => { const on = b.dataset.lang === L.lang; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); }); };
    btn.onclick = e => { e.stopPropagation(); menu.hidden = !menu.hidden; btn.setAttribute("aria-expanded", !menu.hidden); };
    document.addEventListener("click", e => { if (!e.target.closest(".lang-wrap")) { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); } });
    menu.addEventListener("click", async e => {
      const b = e.target.closest("[data-lang]"); if (!b) return;
      menu.hidden = true; L.set(b.dataset.lang); mark();
      if (!USER) initBusiness(true);
      Goal.relang();
      $$(".h-row select[name=kind] option").forEach(o => { o.textContent = t(KINDS[o.value]); });
      if (current) {
        toast(t("Rewriting your report in the new language…"));
        const want = L.lang, cur = current, ai = await AI.explain(cur.analysis, want);
        if (want !== L.lang || current !== cur) return; // a newer switch or a new scan took over
        current.ai = ai;
        render({ noScroll: true });
      }
    });
    mark();
  }

  function initBusiness(textOnly) {
    const b = CFG.business, calls = b.xrays * b.callRate, clients = calls * b.clientRate, aum = clients * b.avgAumMoved;
    const rows = [
      ["Scans completed", b.xrays.toLocaleString("en-IN"), "", 100, "var(--primary)"],
      ["Partner calls booked", Math.round(calls).toLocaleString("en-IN"), f("f.calls", { n: Math.round(b.callRate * 100) }), 78, "var(--primary-2)"],
      ["New NJ clients", Math.round(clients).toLocaleString("en-IN"), f("f.clients", { n: Math.round(b.clientRate * 100) }), 58, "#a78bfa"],
      ["AUM moved to NJ", "₹" + fmt(aum), f("f.per", { v: fmt(b.avgAumMoved) }), 42, "var(--accent)"],
    ];
    $("#funnel").innerHTML = rows.map((r, i) => `<div class="f-row"><div class="f-bar" data-w="${r[3]}" style="--d:${i * .15}s;background:${r[4]}">${t(r[0])}</div><b>${r[1]}<small>${r[2]}</small></b></div>`).join("");
    $("#funnelNote").textContent = f("f.note", { x: b.xrays.toLocaleString("en-IN"), c: Math.round(b.callRate * 100), k: Math.round(b.clientRate * 100), v: fmt(b.avgAumMoved) });
    if (textOnly) { $$(".f-bar").forEach(el => el.style.width = el.dataset.w + "%"); return; }
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return; io.disconnect();
      $$(".f-bar").forEach(f => f.style.width = f.dataset.w + "%");
      showStats(true);
    }), { threshold: .3 });
    io.observe($("#funnel"));
    showStats();
    $("#liveReset").onclick = () => { try { localStorage.removeItem(STATS_KEY); } catch (_) {} showStats(); };
  }

  // ---------------------------------------------------------- report screen
  // Once a scan has run, the page becomes the investor's report screen: the
  // landing sections step aside. "New scan" and the nav links bring them back.
  function showReport(on) {
    document.body.classList.toggle("report-mode", on);
    $("#navReport").hidden = on || !current;
  }
  function initReportScreen() {
    $("#againBtn").onclick = () => { showReport(false); requestAnimationFrame(() => $("#scan").scrollIntoView({ behavior: "auto" })); };
    document.addEventListener("click", e => {
      const a = e.target.closest('a[href^="#"]');
      if (!a) return;
      const id = a.getAttribute("href").slice(1);
      if (id === "report") {
        if (!current) return;
        e.preventDefault(); showReport(true); scrollTo({ top: 0 });
        return;
      }
      if (id === "top" || id === "") { // the logo: always back to the top of the home view
        e.preventDefault();
        if (document.body.classList.contains("report-mode")) showReport(false);
        scrollTo({ top: 0, behavior: Motion && Motion.reduced ? "auto" : "smooth" });
        return;
      }
      if (!document.body.classList.contains("report-mode")) return;
      showReport(false); // let the browser scroll to the landing section
      if (id && $("#" + id)) { e.preventDefault(); requestAnimationFrame(() => $("#" + id).scrollIntoView({ behavior: "auto" })); }
      else if (!id || id === "top") { e.preventDefault(); scrollTo({ top: 0 }); }
    });
  }

  function toast(msg) {
    const el = $("#toast"); el.textContent = msg; el.classList.add("show");
    clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove("show"), 2800);
  }

  // ---------------------------------------------------------- E-Wealth client role
  // WealthGenix inside NJ E-Wealth: the client's NJ holdings come straight
  // from NJ (mock API), so the scan runs with no upload. Outside holdings can
  // still be added from a CAS / MF Central statement or typed in.
  function ewInput(extra = []) {
    const base = structuredClone(EW.client.engineInput);
    const have = new Set(base.holdings.filter(h => h.fund).map(h => h.fund));
    const add = extra.filter(h => !(h.fund && have.has(h.fund))); // NJ already knows these
    return { ...base, avatar: EW.client.profile.avatar, holdings: base.holdings.concat(add) };
  }
  async function initEwealth() {
    let me;
    try { me = await window.NJRoles.ensureSession(); } catch (e) { console.warn("[WealthGenix] E-Wealth session failed", e); }
    const home = $("#ewHome");
    if (!me || !me.client) {
      home.hidden = false;
      home.innerHTML = `<div class="ew-hello glass"><h2>${t("Open WealthGenix from NJ E-Wealth")}</h2><p class="muted">${t("Sign in to NJ E-Wealth and open WealthGenix there to see your NJ portfolio without uploading anything.")}</p></div>`;
      return;
    }
    const c = me.client, p = me.partner, pr = c.profile, s = c.summary;
    const known = CFG.partners.find(x => x.name === p.name) || {};
    EW = { client: c, partner: { rating: 4.8, clients: 300, years: 8, phone: "+910000000000", whatsapp: "910000000000", ...known, ...p } };
    const first = pr.name.split(" ")[0];
    const sev = { high: "bad", medium: "warn", low: "", good: "ok" };
    home.hidden = false;
    home.innerHTML = `
      <div class="ew-bar"><button type="button" class="ew-back" aria-label="Back to NJ E-Wealth" data-host="close">‹</button><b>NJ E-Wealth</b><span>WealthGenix</span><span class="mock-tag" title="Fictional demo data from the mock NJ data API">Mock NJ data</span></div>
      <div class="ew-hello glass">
        <small class="muted">${t("Synced from your NJ E-Wealth account")} · ${esc(f("as.of", { d: L.date(me.asOf) }))}</small>
        <h2>${esc(f("ew.hello", { n: first }))}</h2>
        <p>${esc(`We read ${c.holdings.length} holdings worth ₹${fmt(s.totalValue)} straight from your NJ account. No statement upload needed.`)}</p>
        <div class="ew-kpis">
          <div><small>${t("Portfolio")}</small><b>₹${fmt(s.totalValue)}</b></div>
          <div><small>${t("Monthly SIPs")}</small><b>₹${fmt(s.sipMonthly)}</b></div>
          <div><small>${t("Held through NJ")}</small><b>${s.njShare}%</b></div>
          <div><small>${t("Your NJ partner")}</small><b>${esc(p.name)}</b></div>
        </div>
        ${c.alerts.length ? `<ul class="ew-alerts">${c.alerts.slice(0, 4).map(a => `<li class="${sev[a.severity] || ""}"><b>${esc(a.title)}</b><span>${esc(a.detail)}</span></li>`).join("")}</ul>` : ""}
        <div class="ew-btns">
          <button class="btn btn-primary magnetic" type="button" id="ewRun">${t("See my scan")}</button>
          <button class="btn btn-ghost" type="button" id="ewOutside">${t("Add holdings from outside NJ")}</button>
          <button class="btn btn-ghost" type="button" id="ewAsk">${t("Ask about my portfolio")}</button>
        </div>
        <p class="muted small">${t("Your NJ holdings are read directly from NJ with your E-Wealth login. Funds bought elsewhere appear only if you add a CAS or MF Central statement.")}</p>
      </div>`;
    $("#ewRun").onclick = () => run(ewInput());
    $("#ewOutside").onclick = () => { showReport(false); const tab = $('.tab[data-tab="cas"]'); if (tab) tab.click(); $("#scan").scrollIntoView({ behavior: "smooth" }); };
    $("#ewAsk").onclick = () => window.ChatUI.open(window.Mascot.button);
    const nm = $("#manualForm [name=name]"); if (nm) nm.value = pr.name;
    // The scan section becomes "add what NJ can't see": statement upload first.
    $$("#scan .section-head h2").forEach(h2 => { h2.innerHTML = `${t("Add holdings from")} <span class="grad">${t("outside NJ")}</span>`; });
    const cas = $('.tab[data-tab="cas"]'); if (cas) cas.click();
    // Buttons that would leave for the app store go to the host app instead.
    document.addEventListener("click", e => {
      const host = e.target.closest("[data-host]");
      if (host) { e.preventDefault(); window.NJHost.send(host.dataset.host); return; }
      const a = e.target.closest("#switchGrid a, #njBanner a.btn-gold, [data-app]");
      if (!a) return;
      e.preventDefault();
      const card = a.closest(".switch");
      const scheme = card ? (card.querySelector(".side.new b") || {}).textContent : "";
      window.NJHost.send(card && card.querySelector(".side.old") ? "switch" : "invest", { scheme });
    }, true);
    run(ewInput());
  }

  // ---------------------------------------------------------- boot
  document.addEventListener("DOMContentLoaded", async () => {
    if (window.NJRoles) window.NJRoles.mountSwitcher();
    wireStoreLinks();
    initLang(); initTabs(); initManual(); initCAS(); initAA(); Goal.init(); initWhatIf(); initChat(); initLead();
    if (!USER) initBusiness();
    initReportScreen(); initSaved();
    $("#pdfBtn").onclick = () => window.print();
    await initAI();
    window.ChatUI.refreshStatus();
    await window.XRayData.load();
    window.XRayData.loadPicks(); // best real scheme per category, for switch ideas (background)
    const ds = CFG.dataStatus;
    if (ds.mode === "live") toast(f("live.loaded", { d: L.date(ds.asOf) }));
    if (ROLE === "partner") return window.PartnerDesk && window.PartnerDesk.init({ toast });
    if (ROLE === "ewealth") return initEwealth();
    if (ACC) await ACC.boot(); // login first; saved scans load after it
  });
})();
