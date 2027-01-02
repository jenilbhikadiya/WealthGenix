/* ==========================================================================
   NJ WealthGenix — app controller
   Flavor (js/flavor.js, set by server.py / build.py):
     "nj"   NJ presentation: For NJ pages, demo shortcuts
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
  // ---------------------------------------------------------- free NJ partner
  // Every feature ends with "Contact an NJ partner for free": book a free call
  // or call the advisor now. Investing then happens through that advisor and
  // their app, so there are no direct invest buttons anywhere.
  function advisorContact() {
    const p = (current && current.partner) || (EW && EW.partner) || null;
    const line = CFG.advisorLine || {};
    return { name: p ? p.name : t(line.name || "NJ partner desk"), phone: realPhone((p || line).phone) }; // never one person's name with another's number
  }
  // Placeholder numbers (+91 00000 00000 in config.js) are never offered to call:
  // the button only shows once a real number is filled in.
  function realPhone(ph) { const d = String(ph || "").replace(/\D/g, ""); return d.length >= 10 && d.length <= 13 && !/0{6}/.test(d) ? String(ph) : ""; }
  // The partner for a report: the one in config.js for the investor's city, or the NJ partner desk.
  const DESK = { name: (CFG.advisorLine || {}).name || "NJ partner desk", desk: true, phone: (CFG.advisorLine || {}).phone || "" };
  function partnerFor(city) {
    if (EW) return EW.partner;
    const list = CFG.partners;
    return list.find(p => (p.city || "").toLowerCase() === (String(city || "").trim().toLowerCase() || "-")) || list[0] || DESK;
  }
  function phoneLabel(ph) {
    const d = String(ph || "").replace(/[^\d+]/g, "");
    const m = d.match(/^\+91(\d{5})(\d{5})$/);
    return m ? `+91 ${m[1]} ${m[2]}` : d;
  }
  const ADVISOR_SUB = {
    findings: "An NJ partner walks you through every finding and fixes them with you.",
    needs: "An NJ partner can set up the SIPs these family needs call for, invested through them and their app.",
    switch: "Your NJ partner compares these options with you, and you invest through them and their app.",
    goal: "Your NJ partner turns this plan into SIPs, invested through them and their app.",
  };
  function advisorBlock(kind) {
    const c = advisorContact(), lead = kind === "goal" ? "data-lead-goal" : "data-lead";
    return `<div class="advisor-cta glass" data-kind="${kind}">
      <span class="ac-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 0 1 16 0v5a2 2 0 0 1-2 2h-2v-6h4M4 13h4v6H6a2 2 0 0 1-2-2z"/></svg></span>
      <div class="ac-text"><b>${t("Contact an NJ partner for free and grow your portfolio")}</b><p>${t(ADVISOR_SUB[kind])}</p>${c.name ? `<small class="ac-name">${esc(c.name)}</small>` : ""}</div>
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
    if (!$(".tab.active")) { // MF Central not set up: no such tab, start with the first one there is
      const first = $(".tab"); first.classList.add("active");
      $(`.panel[data-panel="${first.dataset.tab}"]`).classList.add("active");
    }
    const set = () => move($(".tab.active"));
    addEventListener("resize", set); document.fonts && document.fonts.ready.then(set); setTimeout(set, 100);
  }

  // ---------------------------------------------------------- manual form
  function fundOptions(sel) {
    const opt = f => `<option value="${f.id}" ${f.id === sel ? "selected" : ""}>${esc(f.name)} · ${esc(f.category)}</option>`;
    // Real schemes only: the ones added with the AMFI search, a statement or MF Central,
    // never the test funds in config.js.
    return `<option value="" ${sel ? "" : "selected"}>${esc(t("Search your fund above to add it"))}</option>${CFG.funds.filter(f => f.isLive || f.amfiCode || f.nj || f.fromCas || f.id === sel).map(opt).join("")}`;
  }
  const KINDS = { mf: "Mutual fund", stock: "Stock", ipo: "IPO", bond: "Bond", fd: "FD", gold: "Gold" };
  const RATINGS = ["Bank", "Govt", "AAA", "AA", "A", "BBB", "Below BBB", "Unrated"];
  const EMPTY_ROW = { fund: "", invested: "", value: "", years: "" };
  function addRow(h = EMPTY_ROW) {
    const kind = h.kind || "mf";
    const row = document.createElement("div");
    row.className = "h-row";
    row.dataset.kind = kind;
    if (h.costKnown === false) row.dataset.guess = h.invested; // the cost is not on the statement: stays unknown until it is typed in
    row.innerHTML = `<select name="kind" aria-label="Type">${Object.entries(KINDS).map(([k, l]) => `<option value="${k}" ${k === kind ? "selected" : ""}>${l}</option>`).join("")}</select>
      <span class="h-name"><select name="fund" aria-label="Fund">${fundOptions(h.fund)}</select><input name="name" placeholder="Name, e.g. HDFC Bank / SBI FD" value="${esc(h.name || "")}" /></span>
      <label class="h-f"><span>Invested (₹)</span><input name="invested" type="number" min="1" step="any" value="${h.invested}" required aria-label="Invested" /></label>
      <label class="h-f"><span>Current value (₹)</span><input name="value" type="number" min="0" step="any" value="${h.value}" required aria-label="Current value" /></label>
      <label class="h-f"><span>Years held</span><input name="years" type="number" min="0.1" max="40" step="any" value="${h.years}" placeholder="${esc(t("if known"))}" aria-label="Years held" /></label>
      <button type="button" class="rm" aria-label="Remove">×</button>
      <div class="h-extra">
        <label class="x-rate">Rate %<input name="rate" type="number" min="0" max="30" step="any" value="${h.rate ?? 7}" /></label>
        <label class="x-rating">Rating<select name="rating">${RATINGS.map(r => `<option ${r === (h.rating || (kind === "fd" ? "Bank" : "AAA")) ? "selected" : ""}>${r}</option>`).join("")}</select></label>
        <label class="x-mat">Matures in (yrs)<input name="maturity" type="number" min="0" step="any" value="${h.maturity ?? 3}" /></label>
        <label class="check x-nj"><input type="checkbox" name="viaNJ" ${h.viaNJ ? "checked" : ""} /> Held via NJ</label>
      </div>`;
    const kindSel = row.querySelector("[name=kind]");
    const need = () => { row.querySelector("[name=fund]").required = kindSel.value === "mf"; }; // a hidden required field would block the form
    kindSel.onchange = () => { row.dataset.kind = kindSel.value; need(); };
    need();
    row.querySelector(".rm").onclick = () => { if ($$(".h-row").length > 1) row.remove(); };
    $("#holdingRows").appendChild(row);
    if (L.lang !== "en") L.apply(row);
  }
  function readRow(r) {
    const kind = $("[name=kind]", r).value, num = n => +$(`[name=${n}]`, r).value;
    const years = num("years"), base = { invested: num("invested"), value: num("value"), years: years || (kind === "mf" ? 3 : 1), ...(years ? {} : { yearsKnown: false }),
      ...(r.dataset.guess && +r.dataset.guess === num("invested") ? { costKnown: false } : {}) };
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
        list.hidden = false; list.innerHTML = `<li>${esc(L.t("Searching AMFI schemes…"))}</li>`;
        try {
          const rows = await window.XRayData.search(q);
          if (my !== seq) return;
          list.innerHTML = rows.length ? rows.map(r => `<li data-code="${r.code}">${esc(r.name)}<small>#${r.code}</small></li>`).join("") : `<li>${esc(L.t("No matching scheme"))}</li>`;
        } catch (_) { list.innerHTML = `<li>${esc(L.t("Fund search is not available right now. Please try again."))}</li>`; }
      }, 300);
    });
    list.addEventListener("click", async e => {
      const li = e.target.closest("li[data-code]"); if (!li) return;
      list.innerHTML = `<li>${esc(L.t("Loading NAV history…"))}</li>`;
      try {
        const f = await window.XRayData.addScheme(+li.dataset.code);
        refreshFundSelects();
        // Fill the first mutual fund row that has no fund yet, else add a row.
        const free = $$(".h-row").find(r => r.dataset.kind === "mf" && !$("[name=fund]", r).value);
        if (free) $("[name=fund]", free).value = f.id;
        else addRow({ ...EMPTY_ROW, fund: f.id });
        toast(`Added ${f.name}${f.noRecord ? "" : ` · ${f.cagr3}% 3-yr return`} (AMFI, ${window.XRayData.fmtDate(f.asOf)})`);
        input.value = ""; list.hidden = true;
      } catch (_) { list.innerHTML = `<li>${esc(L.t("Could not load this scheme. Try again."))}</li>`; }
    });
    document.addEventListener("click", e => { if (!e.target.closest("#liveSearch")) list.hidden = true; });
  }

  function initManual() {
    initLiveSearch();
    addRow();
    $("#addRow").onclick = () => addRow();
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
    const num = k => +fd.get(k) || 0; // the browser (or About, for a statement) has checked these
    const name = (nameOverride || fd.get("name") || t("Investor")).toString().trim();
    return {
      id: "manual", name, age: num("age"), city: fd.get("city"), avatar: initials(name),
      goal: { name: fd.get("goalName") || t("My goal"), amount: num("goalAmount"), years: num("goalYears") },
      sip: +fd.get("sip"), taxSlab: +fd.get("taxSlab"), taxRegime: fd.get("taxRegime"), used80C: fd.get("taxRegime") === "old" ? +fd.get("used80C") : 0,
      holdings: holdings || $$(".h-row").map(readRow),
    };
  }

  // ---------------------------------------------------------- rupee amounts in words
  // "3000000" is easy to mistype by a zero: while a rupee box is being filled,
  // a small label above it reads the amount back ("₹30 lakh").
  function inWords(n) {
    if (!(n >= 1000)) return "";
    const s = (v, d) => String(+v.toFixed(d));
    return n >= 1e7 ? f("inr.cr", { n: s(n / 1e7, 2) }) : n >= 1e5 ? f("inr.lakh", { n: s(n / 1e5, 2) }) : "₹" + Math.round(n).toLocaleString("en-IN");
  }
  function initRupees() {
    const tip = document.createElement("div");
    tip.className = "inr-tip"; tip.hidden = true; tip.setAttribute("aria-hidden", "true"); tip.dataset.noi18n = "";
    let on = null;
    const rupees = el => el && el.matches && el.matches('input[type=number]') && (["invested", "value"].includes(el.name) || /₹/.test((el.closest("label") || {}).textContent || ""));
    const show = () => {
      const w = on && inWords(+on.value);
      tip.hidden = !w; if (!w) return;
      tip.textContent = w;
      const host = on.closest("dialog, .modal") || document.body, r = on.getBoundingClientRect(), fixed = host !== document.body;
      if (tip.parentNode !== host) host.appendChild(tip);
      tip.style.position = fixed ? "fixed" : "absolute";
      tip.style.left = r.right - tip.offsetWidth + (fixed ? 0 : scrollX) + "px"; tip.style.top = r.top - tip.offsetHeight - 2 + (fixed ? 0 : scrollY) + "px"; // right end of the label line
    };
    document.addEventListener("focusin", e => { on = rupees(e.target) ? e.target : null; show(); });
    document.addEventListener("focusout", () => { on = null; tip.hidden = true; });
    document.addEventListener("input", e => { if (e.target === on) show(); });
    addEventListener("resize", show);
    document.addEventListener("scroll", e => { if (on && e.target !== document) show(); }, true); // a dialog scrolled under it
  }

  // ---------------------------------------------------------- about you
  // A statement or MF Central says what someone owns, never their age, goal or
  // tax slab. Ask before the scan instead of assuming, start from what they
  // typed already or from their last saved scan, and keep the answers in the
  // manual form, where formInput() reads them.
  const About = (() => {
    const KEYS = ["age", "sip", "goalName", "goalAmount", "goalYears", "taxSlab", "taxRegime", "used80C"];
    let next = null, back = null, touched = false;
    const box = () => $("#aboutModal"), form = () => $("#aboutForm"), manual = () => $("#manualForm");
    const regime = el => { $("[data-old-regime]", el).hidden = el.elements.taxRegime.value !== "old"; };
    const copy = (from, to) => { KEYS.forEach(k => { to.elements[k].value = from.elements[k].value; }); regime(to); };
    // The answers of an earlier scan, in the form's own fields.
    function fill(input) {
      const g = input.goal || {}, m = manual().elements;
      const set = (k, v) => { if (v != null && v !== "") m[k].value = v; };
      set("age", input.age); set("sip", input.sip); set("goalName", g.name); set("goalAmount", g.amount); set("goalYears", g.years);
      set("taxSlab", input.taxSlab); set("taxRegime", input.taxRegime); set("used80C", input.used80C); set("city", input.city);
      regime(manual());
    }
    async function ask(found, then) {
      if (EW) return then();
      if (!touched && !manual().elements.age.value && ACC && ACC.active) {
        const last = await ACC.last().catch(() => null);
        if (last && last.input && last.input.goal) fill(last.input);
      }
      copy(manual(), form());
      if (found.sip && !touched) form().elements.sip.value = Math.round(found.sip); // the SIPs in the statement
      next = then; back = document.activeElement;
      box().hidden = false; document.body.style.overflow = "hidden";
      const first = KEYS.map(k => form().elements[k]).find(i => !i.value) || form().elements.age;
      if (matchMedia("(pointer: fine)").matches) first.focus(); // no keyboard popping up on phones
    }
    function close() { if (box().hidden) return; box().hidden = true; document.body.style.overflow = ""; next = null; if (back && back.isConnected) back.focus({ preventScroll: true }); }
    function init() {
      const names = () => { $("#goalNames").innerHTML = Object.values(GOAL_NAMES).filter(n => n !== GOAL_NAMES.other).map(n => `<option value="${esc(t(n))}"></option>`).join(""); };
      names(); addEventListener("xray:lang", names);
      [form(), manual()].forEach(el => el.elements.taxRegime.addEventListener("change", () => regime(el)));
      manual().addEventListener("input", e => { if (KEYS.includes(e.target.name)) touched = true; });
      form().addEventListener("submit", e => {
        e.preventDefault();
        const go = next; copy(form(), manual()); touched = true; close();
        if (go) go();
      });
      box().addEventListener("click", e => { if (e.target === box() || e.target.closest("[data-about-close]")) close(); });
      addEventListener("keydown", e => {
        if (box().hidden) return;
        if (e.key === "Escape") close();
        if (e.key === "Tab") { // stay inside the dialog
          const els = $$("button, input, select", box()).filter(x => x.offsetParent), a = els[0], z = els[els.length - 1];
          if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
          else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
        }
      });
    }
    return { init, ask, fill };
  })();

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
        ${res.holdings.some(h => h.yearsKnown === false && ["stock", "ipo", "mf"].includes(h.kind)) ? `<p class="muted small">${t("Your statement does not show when you bought some holdings, so their yearly return and tax are left out. Add the years in the form to include them.")}</p>` : ""}
        <p class="muted small">${t("Check these holdings, then confirm to see your scan.")}</p>
        <div class="form-actions"><button type="button" class="btn btn-ghost" id="casEdit">${t("Edit in the form")}</button><button type="button" class="btn btn-primary magnetic" id="casRun">${t("Confirm and see my scan")}</button></div>`;
      const strip = h => { const { name, kind, fund, invested, value, years, viaNJ, rate, rating, maturity, issuer } = h;
        const unknown = { ...(h.costKnown === false ? { costKnown: false } : {}), ...(h.yearsKnown === false ? { yearsKnown: false } : {}) };
        return kind === "mf" ? { fund, invested, value, years, viaNJ, ...unknown } : { kind, name, issuer, invested, value, years, viaNJ, rate, rating, maturity, ...unknown }; };
      $("#casRun").onclick = () => About.ask({ sip: res.sip }, () => run(formInput(res.holdings.map(strip), res.investor || undefined), { source: "upload" }));
      $("#casEdit").onclick = () => {
        $("#holdingRows").innerHTML = ""; refreshFundSelects();
        res.holdings.forEach(h => addRow({ ...strip(h), ...(h.yearsKnown === false ? { years: "" } : {}) })); // what the statement leaves out is for them to fill in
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
  // an NJ partner. With no live ranking no scheme is named.
  const GOAL_NAMES = { education: "Child's education", retirement: "Retirement", house: "Buying a home", car: "Buying a car", wedding: "Wedding", emergency: "Emergency fund", travel: "Travel", other: "Something else" };
  const Goal = (() => {
    let plan = null, ideas = {}, seq = 0;
    const isNJ = s => /\bNJ\b/i.test(`${s.amc || ""} ${s.name || ""}`);
    async function top(cat, period) {
      const r = await AI.timedFetch(`api/funds/top?period=${period}&n=8&category=${encodeURIComponent(cat === "Index" ? "Nifty 50" : cat)}`, {}, 8000);
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      if (j.state !== "ready") return null;
      return (j.list || []).filter(s => s.ret != null && !isNJ(s))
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
      if (!list) return `<li class="muted">${t("Live AMFI ranking is unavailable right now, so no scheme is named. An NJ partner can show current options.")}</li>`;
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

  // ---------------------------------------------------------- Family needs
  // Replaces the old what-if simulator (2026-12-16, from jenil's reference):
  // the investor creates family needs (goals), maps the holdings and SIP in
  // this scan to them, and each need shows current vs target, projected
  // value, a status and the extra SIP or lump sum that closes the gap. All
  // numbers come from XRayEngine.needPlan; nothing here asks the AI.
  const NEED_NAMES = { retirement: "Retirement", wealth: "Wealth creation", house: "Buying a home", education: "Child's education",
    wedding: "Marriage", car: "Buying a car", other: "Other", emergency: "Emergency fund", life: "Life cover" };
  const NEED_ICONS = {
    retirement: "M12 3a9 9 0 0 1 9 9H3a9 9 0 0 1 9-9zM12 12v7a2 2 0 0 0 4 0",
    wealth: "M3 17l6-6 4 4 8-8M15 7h6v6",
    house: "M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6",
    education: "M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5",
    wedding: "M14 14a5 5 0 1 1-10 0 5 5 0 0 1 10 0zM20 14a5 5 0 1 1-10 0 5 5 0 0 1 10 0z",
    car: "M3 13l2-5h14l2 5v5H3zM7 18v2M17 18v2M3 13h18",
    other: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z",
    emergency: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM12 9v6M9 12h6",
    life: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z",
  };
  const GOAL_TYPES = ["house", "education", "wedding", "car", "other", "wealth"];
  const NEED_COST = { house: 5000000, education: 2500000, wedding: 1500000, car: 1000000, other: 500000, wealth: 10000000 };
  const NEED_YEARS = { house: 5, education: 10, wedding: 8, car: 3, other: 5, wealth: 15 };
  const needIcon = type => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${NEED_ICONS[type] || NEED_ICONS.other}"/></svg>`;
  const Needs = (() => {
    let needs = [], rows = [], key = "", editing = null, formType = "education", mapDraft = null, seq = 0;
    const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
    const ahead = months => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + Math.round(months)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
    const monthLabel = months => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + Math.round(months)); return d.toLocaleDateString(L.locale(), { month: "short", year: "numeric" }); };
    const money = v => "₹" + fmt(v);
    function hash(str) { let h = 5381; for (let i = 0; i < str.length; i++) h = (h * 33 + str.charCodeAt(i)) >>> 0; return h.toString(36); }
    const save = () => { try { localStorage.setItem(key, JSON.stringify(needs)); } catch (_) {} };
    const mappedOf = n => ({ value: rows.reduce((s, r) => s + r.value * (+(n.alloc || {})[r.key] || 0) / 100, 0), sip: +n.sip || 0 });
    const planOf = n => E.needPlan(n, mappedOf(n), CFG, today());
    const usedElsewhere = (rowKey, id) => needs.filter(n => n.id !== id).reduce((s, n) => s + (+(n.alloc || {})[rowKey] || 0), 0);
    function guessType(name) {
      const s = String(name || "").toLowerCase();
      // The suggested goal names are offered in the visitor's language.
      const own = Object.entries({ ...GOAL_NAMES, ...NEED_NAMES }).find(([, n]) => [n, ...(window.I18N.DICT[n] || [])].some(x => x && x.toLowerCase() === s.trim()));
      if (own && NEED_NAMES[own[0]]) return own[0];
      return /retire/.test(s) ? "retirement" : /home|house|flat/.test(s) ? "house" : /educat|child|college|school/.test(s) ? "education"
        : /wedding|marriage/.test(s) ? "wedding" : /car\b/.test(s) ? "car" : /emergenc/.test(s) ? "emergency" : /wealth/.test(s) ? "wealth" : "other";
    }
    // First visit to a scan: one need from the goal the scan already has, with everything mapped to it.
    function seed() {
      const g = current.input.goal || {}, gd = (current.analysis.checks.find(c => c.key === "goal") || {}).data || {};
      if (!g.amount) return [];
      const type = guessType(g.name), years = Math.max(1, +g.years || 1);
      const n = { id: "n" + (++seq), type: type === "retirement" || type === "emergency" ? "other" : type, name: g.name || "", member: "",
        cost: Math.round(g.amount / Math.pow(1 + E.NEED_INFLATION[type] / 100, years) / 1000) * 1000, date: ahead(years * 12),
        inflation: E.NEED_INFLATION[type], ret: gd.expectedReturn ?? E.needReturn(years, CFG), ownTarget: g.amount,
        alloc: Object.fromEntries(rows.map(r => [r.key, 100])), sip: current.input.sip || 0 };
      if (n.type === "other" && !n.name) n.name = t("My goal");
      return [n];
    }
    function reset() {
      if (!current || !$("#needs")) return;
      rows = E.holdingRows(current.input, CFG, current.analysis.holdings);
      key = "wg_needs:" + hash(JSON.stringify(rows.map(r => [r.name, Math.round(r.value)])) + "|" + (current.input.sip || 0));
      let saved = null; try { saved = JSON.parse(localStorage.getItem(key) || "null"); } catch (_) {}
      needs = Array.isArray(saved) ? saved : seed();
      seq = needs.reduce((m, n) => Math.max(m, +String(n.id).slice(1) || 0), seq);
      $("#needForm").hidden = true; $("#needMap").hidden = true;
      render();
    }
    // ---------------- cards and summary
    function keys(n, p) {
      if (n.type === "retirement") return f("nd.k.ret", { e: fmt(n.monthlyExp || 0), l: p.lifeExp, k: p.kittyRet });
      if (n.type === "emergency") return f("nd.k.em", { e: fmt(n.monthlyExp || 0), m: n.months || 6 });
      if (n.type === "life") return f("nd.k.life", { e: fmt(n.monthlyExp || 0), y: n.coverYears || 15, d: fmt(n.liabilities || 0) });
      return f(+n.ownTarget > 0 ? "nd.k.own" : "nd.k.goal", { c: fmt(n.cost || 0), i: p.inflation, r: p.expectedReturn });
    }
    function status(p) {
      const s = { matured: ["🏁", t("Matured: the target date has passed.")],
        ontrack: ["👍", p.type === "life" ? t("On track: your cover is enough for this need.") : t("On track: the mapped investments are expected to reach the target.")],
        required: ["💡", f("nd.st.req", { s: fmt(p.extraSip), l: fmt(p.lumpsum) })],
        improve: ["⚠️", p.type === "emergency" ? f("nd.st.em", { s: fmt(p.extraSip), l: fmt(p.lumpsum) }) : f("nd.st.imp", { s: fmt(p.extraSip), l: fmt(p.lumpsum) })],
        cover: ["💡", f("nd.st.cover", { g: fmt(p.coverGap) })] }[p.status];
      return `<p class="nc-status st-${p.status}"><span aria-hidden="true">${s[0]}</span><span>${esc(s[1])}</span></p>`;
    }
    function remaining(months) {
      const y = Math.floor(months / 12), m = months % 12;
      return y && m ? f("nd.ym", { y, m }) : y ? f("n.years.long", { n: y }) : f("nd.m", { m });
    }
    function card(n) {
      const p = planOf(n), name = t(NEED_NAMES[n.type]);
      const title = n.member ? `${esc(n.member)} – ${esc(name)}` : esc(name);
      const sub = n.name && n.name !== name ? `<small class="nc-name">${esc(n.name)}</small>` : "";
      const val = (label, v, cls = "") => `<div class="${cls}"><small>${label}</small><b>${v}</b></div>`;
      const vals = n.type === "life"
        ? val(t("Existing cover"), money(p.existing)) + val(t("Cover needed"), money(p.target)) + val(t("Cover gap"), money(p.coverGap), p.coverGap ? "neg" : "")
        : val(t("Current value"), money(p.current))
          + val(n.type === "emergency" ? t("Target") : f("nd.target.by", { d: monthLabel(p.months) }), money(p.target))
          + val(n.type === "emergency" ? t("Still needed") : t("Projected value"), money(n.type === "emergency" ? p.gap : p.projected));
      const proj = n.type === "life" ? p.funded : p.projectedPct;
      const legend = n.type === "life" ? f("nd.leg.life", { a: p.funded })
        : n.type === "emergency" || p.matured ? f("nd.leg.now", { a: p.funded }) : f("nd.leg", { a: p.funded, b: p.projectedPct });
      const flows = n.type === "life" || p.matured ? "" : `<details class="nc-flows"><summary>${t("Monthly cashflows")}</summary><dl>
          <dt>${t("Inflows (SIP)")}</dt><dd>${money(p.sip)} ${t("a month")}</dd>
          <dt>${t("Outflows (SWP)")}</dt><dd>₹0</dd>
          ${n.type === "emergency" ? "" : `<dt>${t("Time remaining")}</dt><dd>${remaining(p.months)}</dd>
          <dt>${f("nd.proj.at", { r: p.expectedReturn })}</dt><dd>${money(p.projected)}</dd>`}
          <dt>${t("Gap to the target")}</dt><dd>${money(p.gap)}</dd>
          ${p.gap ? `<dt>${t("Closes the gap")}</dt><dd>${f("nd.either", { s: fmt(p.extraSip), l: fmt(p.lumpsum) })}</dd>` : ""}
        </dl></details>`;
      return `<article class="need-card glass st-${p.status}" data-id="${esc(n.id)}">
        <div class="nc-top"><span class="nc-ico">${needIcon(n.type)}</span>
          <div class="nc-id"><b>${title}</b>${sub}<small class="nc-keys">${esc(keys(n, p))}</small></div>
          <button type="button" class="nc-edit" data-edit="${esc(n.id)}" aria-label="${t("Edit this need")}" title="${t("Edit this need")}"><svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/></svg></button></div>
        <div class="nc-vals">${vals}</div>
        <div class="nc-bar" role="img" aria-label="${esc(legend)}"><i class="proj" style="width:${proj}%"></i><i class="now" style="width:${p.funded}%"></i></div>
        <small class="nc-legend">${esc(legend)}</small>
        ${status(p)}
        ${flows}
        ${n.type === "life" ? "" : `<button type="button" class="link-btn nc-map" data-map="${esc(n.id)}">${t("Map investments")}</button>`}
      </article>`;
    }
    function render() {
      if (!$("#needs") || !current) return;
      const plans = needs.map(n => ({ plan: planOf(n), mappedValue: mappedOf(n).value }));
      const total = rows.reduce((s, r) => s + r.value, 0), sum = E.needsSummary(plans, total);
      $("#needsTitle").innerHTML = `${t("Family needs")}${needs.length ? ` <span class="nd-count">${needs.length}</span>` : ""}`;
      $("#needsSummary").innerHTML = `
        <div><small>${t("Mapped investments")}</small><b>${money(sum.mapped)}</b><span>${f("nd.pct.port", { p: sum.mappedPct })}</span></div>
        <div><small>${t("Unmapped investments")}</small><b>${money(sum.unmapped)}</b><span>${f("nd.pct.port", { p: total ? 100 - sum.mappedPct : 0 })}</span></div>
        <div class="ns-add"><small>${t("Additional investment required")}</small>${sum.extraSip || sum.lumpsum
          ? `<b>${money(sum.extraSip)} <em>${t("a month (SIP)")}</em></b><i>${t("or")}</i><b>${money(sum.lumpsum)} <em>${t("once (lump sum)")}</em></b>`
          : `<b>₹0</b><span>${t(needs.length ? "Every need is on track." : "Create a need to see this.")}</span>`}</div>`;
      $("#needsList").innerHTML = needs.length ? needs.map(card).join("")
        : `<div class="needs-empty glass"><span class="nc-ico">${needIcon("other")}</span><p>${t("It is always better to plan for your needs. Let's create your first family need!")}</p><button type="button" class="btn btn-ghost btn-sm" data-first>${t("+ Create a need")}</button></div>`;
      $("#needMapBtn").hidden = !needs.some(n => n.type !== "life") || !rows.length;
    }
    // ---------------- create / edit
    function defaults(type) {
      const age = +(current && current.input.age) || 35;
      const base = { type, name: "", member: "", inflation: E.NEED_INFLATION[type], ownTarget: "" };
      if (GOAL_TYPES.includes(type)) { const y = NEED_YEARS[type]; return { ...base, cost: NEED_COST[type], date: ahead(y * 12), ret: E.needReturn(y, CFG) }; }
      if (type === "retirement") return { ...base, age, retireAge: Math.max(60, age + 1), lifeExp: 85, monthlyExp: 50000, kittyRet: 7, ret: E.needReturn(Math.max(60, age + 1) - age, CFG) };
      if (type === "emergency") return { ...base, monthlyExp: 50000, months: 6 };
      return { ...base, monthlyExp: 50000, coverYears: 15, existing: 0, liabilities: 0, goalsAmt: 0 };
    }
    const FIELDS = ["name", "member", "cost", "date", "age", "retireAge", "lifeExp", "monthlyExp", "kittyRet", "months", "existing", "coverYears", "liabilities", "goalsAmt", "inflation", "ret", "ownTarget"];
    const formEl = () => $("#needForm");
    function fill(v) {
      FIELDS.forEach(k => { const el = formEl().elements[k]; if (el) el.value = v[k] ?? ""; });
      formEl().elements.ret.dataset.touched = "";
    }
    function read() {
      const v = { type: formType };
      FIELDS.forEach(k => { const el = formEl().elements[k]; if (!el) return; v[k] = el.type === "number" ? (el.value === "" ? "" : +el.value) : el.value.trim(); });
      return v;
    }
    function setType(type, keep) {
      formType = type;
      $$("#nfTypes [data-type]").forEach(b => { const on = b.dataset.type === type; b.classList.toggle("on", on); b.setAttribute("aria-checked", on); });
      const group = GOAL_TYPES.includes(type) && type !== "wealth" ? "goal" : type;
      $$("#needForm [data-for]").forEach(l => { l.hidden = !l.dataset.for.split(" ").includes(group); });
      if (!keep) fill(defaults(type));
      estimate();
    }
    function estimate() {
      const v = read(), el = formEl().elements;
      if (!el.ret.dataset.touched && (GOAL_TYPES.includes(v.type) || v.type === "retirement")) {
        const p0 = E.needPlan({ ...v, ret: "" }, { value: 0, sip: 0 }, CFG, today());
        if (p0.expectedReturn != null) el.ret.value = p0.expectedReturn;
      }
      const p = E.needPlan(read(), { value: 0, sip: 0 }, CFG, today());
      const lbl = v.type === "life" ? t("Life cover needed") : v.type === "emergency" ? t("Emergency fund needed")
        : p.matured ? t("The target date has to be in the future.") : f("nd.est", { d: monthLabel(p.months) });
      $("#nfEst").innerHTML = `<small>${esc(lbl)}</small>${p.matured ? "" : `<b>${money(p.target)}</b>`}${v.type === "life" && p.existing ? `<span>${f("nd.est.life", { g: fmt(p.coverGap) })}</span>` : ""}`;
    }
    function openForm(id) {
      const n = needs.find(x => x.id === id);
      editing = n ? n.id : null;
      $("#needMap").hidden = true; formEl().hidden = false; $("#nfDone").hidden = true;
      $$("#needForm .nf-grid, #needForm .nf-types, #nfEst, #needForm > .nf-btns").forEach(e => { e.hidden = false; });
      $("#nfTitle").textContent = t(n ? "Edit family need" : "Create a family need");
      $("#nfSave").textContent = t(n ? "Update" : "Add this need");
      $("#nfDelete").hidden = !n;
      if (n) { setType(n.type, true); fill({ ...defaults(n.type), ...n }); formEl().elements.ret.dataset.touched = n.ret !== "" && n.ret != null ? "1" : ""; estimate(); }
      else setType(formType === "life" ? "education" : formType);
      formEl().scrollIntoView({ behavior: "smooth", block: "start" });
    }
    function submit(e) {
      e.preventDefault();
      const v = read(), p = E.needPlan(v, { value: 0, sip: 0 }, CFG, today());
      if (GOAL_TYPES.includes(v.type) && (!(v.cost > 0) && !(v.ownTarget > 0) || p.matured)) { toast(t(p.matured ? "The target date has to be in the future." : "Enter what the goal costs today.")); return; }
      if (["retirement", "emergency", "life"].includes(v.type) && !(v.monthlyExp > 0)) { toast(t("Enter your monthly household expenses.")); return; }
      if (editing) {
        const n = needs.find(x => x.id === editing); Object.assign(n, v);
        save(); render(); formEl().hidden = true; editing = null; toast(t("Family need updated."));
        return;
      }
      const n = { id: "n" + (++seq), ...v, alloc: {}, sip: 0 };
      needs.push(n); save(); render();
      editing = null; formEl().dataset.last = n.id;
      $$("#needForm .nf-grid, #needForm .nf-types, #nfEst, #needForm > .nf-btns").forEach(x => { x.hidden = true; });
      $("#nfDone").hidden = false; $("#nfToMap").hidden = n.type === "life" || !rows.length;
    }
    // ---------------- map investments
    function openMap(id) {
      const list = needs.filter(n => n.type !== "life");
      if (!list.length || !rows.length) return;
      formEl().hidden = true; $("#needMap").hidden = false; $("#nmOk").hidden = true;
      $("#nmNeed").innerHTML = list.map(n => `<option value="${esc(n.id)}">${esc((n.member ? n.member + " – " : "") + t(NEED_NAMES[n.type]) + (n.name ? " · " + n.name : ""))}</option>`).join("");
      $("#nmNeed").value = list.some(n => n.id === id) ? id : list[0].id;
      const owners = [...new Set(rows.map(r => r.owner).filter(Boolean))];
      $("#nmOwnerWrap").hidden = owners.length < 2;
      $("#nmOwner").innerHTML = `<option value="">${t("All investors")}</option>` + owners.map(o => `<option>${esc(o)}</option>`).join("");
      loadDraft();
      $("#needMap").scrollIntoView({ behavior: "smooth", block: "start" });
    }
    function loadDraft() {
      const n = needs.find(x => x.id === $("#nmNeed").value);
      mapDraft = { id: n.id, alloc: { ...(n.alloc || {}) }, sip: +n.sip || 0 };
      $("#nmSip").value = mapDraft.sip || "";
      drawMap();
    }
    function drawMap() {
      const owner = $("#nmOwner").value;
      $("#nmRows").innerHTML = `<div class="nm-row nm-hd"><span>${t("Holding")}</span><span>${t("Value")}</span><span>${t("% to this need")}</span><span>${t("Amount")}</span></div>`
        + rows.filter(r => !owner || r.owner === owner).map(r => {
          const free = Math.max(0, 100 - usedElsewhere(r.key, mapDraft.id)), pct = +mapDraft.alloc[r.key] || 0;
          return `<div class="nm-row"><span><b>${esc(r.name)}</b><small>${esc(t(r.category))}${r.owner ? " · " + esc(r.owner) : ""} · ${f("nd.free", { p: Math.round(free) })}</small></span>
            <span>${money(r.value)}</span>
            <span><input type="number" min="0" max="${free}" step="5" value="${pct || ""}" placeholder="0" ${!free && !pct ? "disabled" : ""} data-row="${r.key}" aria-label="${t("% to this need")}: ${esc(r.name)}" /></span>
            <span class="nm-amt" data-amt="${r.key}">${money(r.value * pct / 100)}</span></div>`;
        }).join("");
      totals();
    }
    function totals() {
      const total = rows.reduce((s, r) => s + r.value, 0);
      const mapped = rows.reduce((s, r) => s + r.value * Math.min(100, usedElsewhere(r.key, mapDraft.id) + (+mapDraft.alloc[r.key] || 0)) / 100, 0);
      const pc = v => total ? Math.round(v / total * 100) : 0;
      $("#nmTotals").innerHTML = `<div><small>${t("Total portfolio")}</small><b>${money(total)}</b></div>
        <div><small>${t("Mapped")}</small><b>${money(mapped)}</b><span>${pc(mapped)}%</span></div>
        <div><small>${t("Unmapped")}</small><b>${money(total - mapped)}</b><span>${100 - pc(mapped)}%</span></div>`;
      const scanSip = +current.input.sip || 0, otherSip = needs.filter(n => n.id !== mapDraft.id).reduce((s, n) => s + (+n.sip || 0), 0);
      const left = scanSip - otherSip - mapDraft.sip;
      $("#nmSipNote").textContent = !scanSip ? t("Your scan has no SIP. Enter a SIP you plan to start.")
        : left >= 0 ? f("nd.sip.free", { u: fmt(left), t: fmt(scanSip) }) : f("nd.sip.over", { u: fmt(-left), t: fmt(scanSip) });
    }
    function init() {
      if (!$("#needs")) return;
      $("#nfTypes").innerHTML = E.NEED_TYPES.map(k => `<button type="button" role="radio" aria-checked="false" data-type="${k}">${needIcon(k)}<span>${t(NEED_NAMES[k])}</span></button>`).join("");
      $("#nfTypes").addEventListener("click", e => { const b = e.target.closest("[data-type]"); if (b && !editing) setType(b.dataset.type); else if (b && editing) toast(t("To change the type, create a new need.")); });
      formEl().addEventListener("input", e => { if (e.target.name === "ret") e.target.dataset.touched = "1"; estimate(); });
      formEl().addEventListener("submit", submit);
      $("#nfReset").onclick = () => { const n = editing && needs.find(x => x.id === editing); if (n) { fill({ ...defaults(n.type), ...n }); estimate(); } else setType(formType); };
      $("#nfDelete").onclick = () => { needs = needs.filter(n => n.id !== editing); editing = null; save(); render(); formEl().hidden = true; toast(t("Family need deleted.")); };
      $("#nfClose").onclick = () => { formEl().hidden = true; editing = null; };
      $("#nfAnother").onclick = () => openForm(null);
      $("#nfToMap").onclick = () => openMap(formEl().dataset.last);
      $("#needAddBtn").onclick = () => openForm(null);
      $("#needMapBtn").onclick = () => openMap(null);
      $("#needsList").addEventListener("click", e => {
        const ed = e.target.closest("[data-edit]"), mp = e.target.closest("[data-map]");
        if (ed) openForm(ed.dataset.edit); else if (mp) openMap(mp.dataset.map); else if (e.target.closest("[data-first]")) openForm(null);
      });
      $("#nmNeed").onchange = loadDraft;
      $("#nmOwner").onchange = drawMap;
      $("#nmRows").addEventListener("input", e => {
        const k = e.target.dataset.row; if (k == null) return;
        const free = Math.max(0, 100 - usedElsewhere(+k, mapDraft.id));
        let v = Math.max(0, +e.target.value || 0); if (v > free) { v = free; e.target.value = Math.round(free); }
        mapDraft.alloc[k] = v;
        const r = rows.find(x => x.key === +k); $(`[data-amt="${k}"]`).textContent = money(r.value * v / 100);
        totals();
      });
      $("#nmSip").addEventListener("input", e => { mapDraft.sip = Math.max(0, +e.target.value || 0); totals(); });
      $("#nmSave").onclick = () => {
        const n = needs.find(x => x.id === mapDraft.id);
        n.alloc = Object.fromEntries(Object.entries(mapDraft.alloc).filter(([, v]) => v > 0)); n.sip = mapDraft.sip;
        save(); render(); $("#nmOk").hidden = false;
      };
      $("#nmCancel").onclick = $("#nmClose").onclick = () => { $("#needMap").hidden = true; };
    }
    function relang() {
      if (!$("#needs")) return;
      $$("#nfTypes [data-type] span").forEach(s => { s.textContent = t(NEED_NAMES[s.parentElement.dataset.type]); });
      render();
      if (!formEl().hidden) estimate();
      if (!$("#needMap").hidden && mapDraft) drawMap();
    }
    return { init, reset, render, relang, get needs() { return needs.map(n => ({ ...n, plan: planOf(n) })); } };
  })();

  // ---------------------------------------------------------- MF Central (live)
  // Consent with PAN and mobile -> the investor approves on MF Central's own page (a new
  // tab) and gets a QR code -> uploaded here, or in the tab MF Central sends back to
  // (/?mfc=id) -> the server fetches the holdings (mfcentral.py) -> the usual scan. The popup is only in the page when the
  // server has MF Central set up. Saved scans keep the old source id "aa".
  function initMFC() {
    const box = $("#mfc");
    if (!box || ROLE !== "general") return;
    let id = null, busy = false, turn = 0, timers = [];
    const error = m => { const e = $("#mfcError"); e.textContent = m ? t(m) : ""; e.hidden = !m; if (m) setTimeout(() => e.scrollIntoView({ block: "nearest" }), 100); };
    const step = s => { error(""); $$(".mfc-step", box).forEach(el => { el.hidden = el.dataset.step !== s; }); };
    const isOpen = () => !box.hidden;
    const focus = s => setTimeout(() => $(s).focus({ preventScroll: true }), 80);
    function open() {
      if (isOpen()) return;
      box.classList.remove("fetching", "done");
      if (L.lang !== "en") L.apply(box);
      step("intro");
      box.hidden = false;
      document.body.classList.add("mfc-open");
      focus("#mfcGo");
    }
    function close(skipped) {
      turn++; busy = false; id = null;
      timers.forEach(clearTimeout); timers = [];
      $("#mfcPan").value = ""; $("#mfcOpen").removeAttribute("href"); pick(null); // never kept in the page
      box.hidden = true;
      document.body.classList.remove("mfc-open");
      if (skipped) toast(t("You can connect MF Central any time from Scan your portfolio."));
    }
    const skip = () => { if (!box.classList.contains("fetching") && !box.classList.contains("done")) close(true); };
    async function post(path, body, ms) {
      let r;
      try { r = await AI.timedFetch("api/mfc/" + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, ms); }
      catch (_) { throw new Error("Can't reach the WealthGenix server right now."); }
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(j.error || "MF Central is not available right now. Please try again later."), { status: r.status });
      return j;
    }
    document.addEventListener("wg:login", e => { if (e.detail && e.detail.fresh) setTimeout(() => { if (!current) open(); }, 400); });
    document.addEventListener("wg:logout", () => { if (isOpen()) close(false); });
    $("#aaBtn").onclick = open;
    $("#mfcSkip").onclick = skip;
    $("#mfcX").onclick = skip;
    box.addEventListener("click", e => { if (e.target === box && $("#mfcQrForm").hidden) skip(); }); // not by a stray click while they are on MF Central
    document.addEventListener("keydown", e => { if (e.key === "Escape" && isOpen()) skip(); });
    const pick = f => {
      if (!f) $("#mfcQr").value = "";
      $("#mfcFile").classList.toggle("has", !!f);
      $("#mfcQrName").textContent = f ? f.name : t("Choose the QR code");
    };
    $("#mfcQr").onchange = () => { error(""); pick($("#mfcQr").files[0]); };
    function qrStep(url) { // without url: back from MF Central, already approved
      const a = $("#mfcOpen");
      if (url) a.href = url; else a.removeAttribute("href");
      a.closest("li").hidden = !url;
      pick(null); step("qr"); focus(url ? "#mfcOpen" : "#mfcQr");
    }
    const details = () => { step("consent"); if (!$("#mfcPhone").value) $("#mfcPhone").value = (ACC && ACC.user && ACC.user.mobile) || ""; focus("#mfcPan"); };
    $("#mfcGo").onclick = details;
    $("#mfcBack").onclick = () => { step("intro"); focus("#mfcGo"); };
    $("#mfcAgain").onclick = details;
    $("#mfcForm").onsubmit = async e => {
      e.preventDefault();
      if (busy) return;
      const pan = $("#mfcPan").value.replace(/\s/g, "").toUpperCase(), mobile = $("#mfcPhone").value.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
      if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(pan)) { error("Enter a valid PAN, like ABCDE1234F"); return $("#mfcPan").focus(); }
      if (!/^[6-9]\d{9}$/.test(mobile)) { error("Enter a valid 10-digit mobile number"); return $("#mfcPhone").focus(); }
      const my = turn;
      busy = true; $("#mfcYes").disabled = true; error("");
      try {
        const r = await post("start", { pan, mobile, consent: true }, 90000);
        if (my !== turn) return;
        id = r.id; $("#mfcPan").value = "";
        qrStep(r.url);
      } catch (err) { if (my === turn) error(err.message); }
      finally { if (my === turn) busy = false; $("#mfcYes").disabled = false; }
    };
    const readQr = file => new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result).split(",")[1] || ""); fr.onerror = () => rej(new Error("Something went wrong. Please try again."));
      fr.readAsDataURL(file);
    });
    $("#mfcQrForm").onsubmit = async e => {
      e.preventDefault();
      if (busy) return;
      const file = $("#mfcQr").files[0];
      if (!file) { error("Upload the QR code you got from MF Central."); return $("#mfcQr").focus(); }
      if (file.size > 4 * 1024 * 1024) return error("This file is too large. Upload the QR code you got from MF Central.");
      const my = turn, items = $$("#mfcProgress li", box);
      const at = n => items.forEach((li, i) => { li.className = i < n ? "ok" : i === n ? "on" : ""; });
      busy = true; step("fetch"); box.classList.add("fetching"); at(0);
      try {
        const res = await post("verify", { id, qr: await readQr(file) }, 300000);
        if (my !== turn) return;
        at(1);
        await Promise.race([marketReady, wait(6000)]);
        const rows = await window.XRayCAS.resolve(res, { live: CFG.dataStatus.mode === "live" });
        if (my !== turn) return;
        at(2);
        const input = () => formInput(rows.map(({ fund, invested, value, years, viaNJ }) => ({ fund, invested, value, years, viaNJ })),
          $("#manualForm [name=name]").value.trim() || (ACC && ACC.user && ACC.user.name) || t("Your portfolio"));
        refreshFundSelects();
        timers.push(setTimeout(() => {
          at(3); box.classList.remove("fetching"); box.classList.add("done");
          timers.push(setTimeout(() => { close(false); About.ask({ sip: res.sip }, () => run({ ...input(), id: "aa", avatar: "MF" }, { source: "aa" })); }, FAST ? 200 : 900));
        }, FAST ? 50 : 400));
      } catch (err) {
        if (my !== turn) return;
        console.warn("[WealthGenix] MF Central", err.status || err.name);
        box.classList.remove("fetching"); busy = false;
        step("qr"); error(err.status || /server/.test(err.message) ? err.message : "Something went wrong. Please try again.");
        focus("#mfcQr");
      }
    };
    const back = (params.get("mfc") || "").match(/^[\w-]{20,}/); // MF Central may add its own values after it
    if (back) {
      const u = new URL(location.href); u.search = "";
      for (const k of ["lang", "theme", "api", "role"]) if (params.has(k)) u.searchParams.set(k, params.get(k));
      history.replaceState(history.state, "", u); // the id works once; not kept in the address
      open(); id = back[0]; qrStep();
    }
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

  let marketReady = Promise.resolve(); // live AMFI returns (js/data.js), set at start-up
  let running = false; // one scan at a time: double clicks and a second tap are ignored
  // opts.source: aa | upload | manual (saved with the scan).
  // Logged in: a portfolio scanned before opens its saved report (no engine,
  // no AI call); a new or changed portfolio is scanned and then saved.
  async function run(input, opts = {}) {
    if (!input.holdings.length) return toast(t("Add at least one holding"));
    if (!input.holdings.some(h => h.value > 0)) return toast(t("Enter the current value of at least one holding"));
    if (running) return toast(t("A scan is already running"));
    running = true;
    try {
      if (ACC && ACC.active) {
        const hit = await ACC.match(input);
        if (hit) { await openSaved(hit.id, { matched: true }); return; }
      }
      // A scan started right after the page opened waits a little for the live returns.
      await Promise.race([marketReady, wait(6000)]);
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
      const partner = partnerFor(input.city);
      current = { input, analysis, ai, partner };
      if (ACC && ACC.active) {
        const scan = current;
        ACC.save({ input, result: { analysis, ai, partner }, source: opts.source || "other", lang: L.lang })
          .then(s => { if (!s) return; scan.savedId = s.id; scan.savedAt = s.createdAt; if (scan === current) window.XRayHoldings.since(scan); }); // only once saved, so a scan is never compared with itself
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
    current = { input: scan.input, analysis: r.analysis, ai: r.ai, partner: partnerFor(scan.input.city), savedId: scan.id, savedAt: scan.createdAt };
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
    db.title = d.mode === "live" ? t("Returns are worked out from AMFI NAVs.") : t("Sample figures, not live market data.");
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
    const gColor = a.score >= 80 ? "var(--ok)" : a.score >= 65 ? "var(--v2)" : a.score >= 45 ? "var(--warn)" : "var(--bad)";
    $("#gradeVal").textContent = a.grade; $("#gradeVal").style.color = a.score >= 45 && a.score < 80 ? "var(--ink)" : gColor; // the mid blues are too pale for small text

    // KPIs
    $("#kpis").innerHTML = [
      ["Portfolio value", `₹${fmt(a.totals.value)}`, ""],
      ["Total gain", `${a.totals.gain >= 0 ? "+" : "-"}₹${fmt(Math.abs(a.totals.gain))}`, a.totals.gain >= 0 ? "pos" : "neg"],
      ["Holdings", a.totals.funds, ""],
      ["With NJ", `${a.njShare}%`, a.njShare >= 50 ? "pos" : ""],
    ].map(([l, v, c]) => `<div class="kpi"><small>${t(l)}</small><b class="${c}">${v}</b></div>`).join("");

    // NJ banner: praises the NJ funds only when they keep pace
    const ck0 = x => (((x.checks || []).find(k => k.key === "performance") || {}).data || {}).funds || [];
    const ban = $("#njBanner");
    if (a.status === "nj_client") {
      ban.innerHTML = `<div class="inner good"><span class="ico">🏆</span><div><b>Great choice. Your money is with NJ.</b><p>${esc(ai.nj_message)}</p></div><button class="btn btn-ghost btn-sm" data-lead>Book a review</button></div>`;
    } else {
      ban.innerHTML = `<div class="inner push"><span class="ico">💡</span><div><b>${!a.actions.length ? "Your portfolio is in good shape."
        : a.status !== "mixed" ? "There is a better way to grow this money."
        : a.njUnderperformers.length || !ck0(a).some(p => !p.nj && p.verdict === "trailing") ? "Your portfolio is good. A few changes can make it better." : "Your NJ fund is working. The rest can do better."}</b><p>${esc(ai.nj_message)}</p></div><button type="button" class="btn btn-gold btn-sm magnetic" data-lead>${t("Contact an NJ partner for free")}</button></div>`;
    }

    // "Contact an NJ partner for free" after each feature of the report
    $$("#report [data-advisor]").forEach(el => { el.innerHTML = advisorBlock(el.dataset.advisor); });

    // the scan, drawn as charts from this scan's own numbers
    window.XRayHoldings.render(a);
    window.XRayHoldings.since(current);
    renderCharts(a, ai, input);

    // rule checks: a short summary in the report; the full list opens in a popup (Rules)
    Rules.render(a.rules);

    // portfolio mix by asset type
    const MIXC = { mf: "var(--v1)", stock: "var(--v2)", ipo: "var(--v5)", bond: "var(--v3)", fd: "var(--v4)", gold: "var(--v6)" };
    $("#mixCard").hidden = a.mix.length < 2;
    $("#mixBar").innerHTML = a.mix.map(m => `<i style="--w:${m.share}%;background:${MIXC[m.kind]}" title="${esc(m.label)} ${m.share}%"></i>`).join("");
    $("#mixLegend").innerHTML = a.mix.map(m => `<span><i style="background:${MIXC[m.kind]}"></i><b>${esc(m.label)}</b> ${m.share}% · ₹${fmt(m.value)}${m.njValue ? ` <em class="nj-tag">${Math.round(m.njValue / m.value * 100)}% NJ</em>` : ""}</span>`).join("");


    // actions
    $("#actions").innerHTML = ai.actions.slice(0, 3).map((x, i) => `<li style="--d:${i * .15}s"><b>${esc(x.title)}</b><p>${esc(x.why)}</p></li>`).join("");

    // Switch ideas: real schemes from any fund house (live AMFI data), to act on with an NJ partner
    const end = L.lang === "hi" ? "।" : ".";
    const whyText = s => t(s.reason.replace(/\.$/, "")).replace(/[.।]$/, "") + end + (s.withCagr3 != null
      ? " " + f(s.asOf ? "sw.with.asof" : "sw.with", { n: s.withName, r: s.withCagr3, d: s.asOf ? L.date(s.asOf) : "" }) + (s.withTer != null ? f("sw.ter", { r: s.withTer }) : "") + end
      : s.note ? " " + (s.category ? f("sw.note", { c: t(s.category) }) : t(s.note)) : "");
    const sw = a.njSuggestions;
    $("#switchBlock").hidden = !sw.length;
    $("#switchBlock .sub-h").textContent = t("Better options to discuss with an NJ partner");
    $("#switchGrid").innerHTML = sw.map((s, i) => `<div class="switch">
        <div class="sw-head"><span class="kind-tag">${esc(t(KINDS[s.kind] || "Mutual fund"))}</span><span class="uplift">${esc(t(s.uplift || `+${s.upliftPct}% a year`))}</span></div>
        <div class="from-to">
          <div class="side old"><small>You hold</small><b>${esc(s.replace)}</b><em class="${String(s.fromVal || "").length > 8 ? "long" : ""}">${esc(s.fromVal || (s.replaceCagr3 != null ? s.replaceCagr3 + "%" : ""))}</em></div>
          <span class="arrow"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>
          <div class="side new"><small>${s.withAmc ? esc(s.withAmc) : "Consider"}</small><b>${esc(!s.with && s.category ? f("sw.top", { c: t(s.category) }) : t(s.withName))}</b><em class="${String(s.toVal || "").length > 8 ? "long" : ""}">${esc(t(s.toVal || s.withCagr3 + "%"))}</em></div>
        </div>
        <p class="why">${ai.reasons && ai.reasons[i] ? esc(ai.reasons[i]) : `${t("Why:")} ${esc(whyText(s))}`}</p>
      </div>`).join("");

    // partner card
    $("#partnerCard").innerHTML = `
      <span class="eyebrow"><span class="dot"></span> ${t(a.status === "nj_client" ? "Your NJ partner" : "Recommended NJ partner")}</span>
      ${partner.desk ? `<div class="p-top"><span class="avatar">NJ</span><div><b>${esc(t(partner.name))}</b><small>${t("A registered NJ partner near you calls you back")}</small></div></div>` : `<div class="p-top"><span class="avatar">${partner.name.split(" ").map(w => w[0]).join("")}</span><div><b>${esc(partner.name)}</b><small>${[partner.firm, partner.city, partner.arn].filter(Boolean).map(esc).join(" · ") || [t("NJ partner"), phoneLabel(realPhone(partner.phone))].filter(Boolean).map(esc).join(" · ")}</small></div></div>
      ${partner.rating && partner.clients && partner.years ? `<div class="p-stats"><span><b>★ ${partner.rating}</b>rating</span><span><b>${partner.clients}+</b>families</span><span><b>${partner.years} yrs</b>experience</span></div>` : ""}`}
      <p class="muted">${esc(ai.partner_pitch)}</p>
      <div class="p-btns">
        <button class="btn btn-primary magnetic" data-lead>Fix this with an NJ partner<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
        ${realPhone(partner.phone) ? `<a class="btn btn-ghost" href="tel:${esc(partner.phone)}">Call</a>` : ""}
        ${realPhone(partner.whatsapp) ? `<a class="btn btn-ghost" target="_blank" rel="noopener" href="https://wa.me/${partner.whatsapp}?text=${encodeURIComponent(f("wa.text", { n: partner.name.split(" ")[0], s: a.score }))}">WhatsApp</a>` : ""}
      </div>`;
    wireStoreLinks(rep);

    // chat
    window.ChatUI.setReport(a, {
      model: AI.status.live ? f("powered.by", { m: AI.status.model }) : t("AI analyst · demo mode"), // the chat itself uses the live model even if the report fell back
      chipList: [f("chip.score", { s: a.score }), t("How do my funds compare to Nifty 50?"), t("How can I save tax?"), t("Am I on track for my goal?")],
    });

    Needs.reset();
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
    if (initReportNav.build) initReportNav.build(a);
    M.magnetic(rep); M.tilt(rep);
  }

  // ---------------------------------------------------------- scan charts
  // Every check of the scan is drawn as a chart from the analysis itself (no
  // example figures). The AI's plain-language note sits under each chart.
  const CHECK_ICON = { cost: "ci-cost", overlap: "ci-overlap", performance: "ci-perf", allocation: "ci-alloc", goal: "ci-goal", fixedIncome: "ci-fixed", concentration: "ci-conc", tax: "ci-tax" };
  const SEV_LABEL = { high: "High impact", medium: "Worth fixing", low: "Minor", good: "Healthy" };
  // Calm chart palette (css "Chart palette": --v1..--v6, validated on
  // white). Colour follows the entity, never its rank.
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
      return `<li>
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

    // Crash test: what past Nifty 50 falls would do to the equity part of this portfolio.
    const inShares = a.holdings.reduce((s, h) => s + (h.equity || 0) * h.value, 0), yrs = input.goal && input.goal.years;
    if (inShares > 0 && (CFG.crashes || []).length) {
      const total = a.totals.value, falls = CFG.crashes.map(c => ({ ...c, loss: inShares * c.fall / 100 }));
      wide.push(chartCard({ key: "crash", wide: true, title: "Crash test", sub: t("what past market falls would do to this portfolio today"),
        body: `<div class="crash">${falls.map(c => { const left = total - c.loss, pc = Math.round(c.loss / total * 100);
          return `<div class="crash-row" title="${esc(f("crash.tip", { l: fmt(left), v: fmt(total) }))}"><div class="cr-top"><b>${esc(t(c.name))}</b><small>${esc(f("crash.fell", { p: c.fall }))}</small></div>
            <div class="cr-bar"><i class="seg cr-left" data-w="${100 - pc}"></i><i class="seg cr-lost" data-w="${pc}"></i></div>
            <div class="cr-nums"><b>−₹${fmt(c.loss)}</b><small>${esc(f("crash.left", { v: fmt(left), p: pc }))}</small></div></div>`; }).join("")}</div>
          <p class="c-cap">${esc(f(yrs && yrs <= 3 && inShares / total > .3 ? "crash.soon" : "crash.cap", { e: fmt(inShares), v: fmt(total), n: yrs }))}</p>
          <p class="c-cap">${t("An illustration, not a forecast. It assumes your equity falls as much as the Nifty 50 did and everything else holds its value. Mid and small caps often fall more.")}</p>` }));
    }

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
      body: `<div class="goal-bar${g.progress > 84 ? " full" : ""}" data-p="${g.progress}"><i></i><span>0%</span></div>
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
    // Partner role: the same robot opens the Partner Copilot side panel.
    window.Mascot.mount({ onOpen: from => (ROLE === "partner" && window.PartnerDesk ? window.PartnerDesk.openCopilot(true) : window.ChatUI.open(from)) });
    if (params.get("chat") === "1" && ROLE !== "partner") window.ChatUI.open(window.Mascot.button);
  }

  // ---------------------------------------------------------- rule checks
  // The report shows counts by impact and the top three flagged rules; every
  // rule that fired is listed in a popup with impact tabs and a search box.
  const Rules = (() => {
    const GROUPS = [["high", "High impact"], ["medium", "Worth fixing"], ["low", "Minor"], ["info", "Notes"], ["good", "Going well"]];
    const RANK = { high: 0, medium: 1, low: 2 };
    let rs = null, sev = "all", lastFocus = null;
    const modal = () => $("#rulesModal");

    function render(r) {
      rs = r && r.triggered && r.triggered.length ? r : null;
      $("#rulesCard").hidden = !rs;
      if (!rs) return;
      // The sentences in the visitor's language. data-noi18n: already translated.
      const shown = rs.triggered.map(x => ({ ...x, ...window.XRayRules.localise(x, L.lang, t) }));
      const by = s => shown.filter(x => x.severity === s);
      const issues = shown.filter(x => x.severity in RANK);
      const sub = f("rules.sub", { n: issues.length, g: by("good").length });
      $("#rulesTitle").textContent = f("rules.title", { n: rs.total });
      $("#rulesSub").textContent = sub;
      $("#rulesOpen").textContent = f("rules.open", { n: rs.triggered.length });
      $("#rulesCounts").innerHTML = GROUPS.map(([s, label]) => {
        const n = by(s).length;
        return n ? `<span class="rc-chip sev-${s}"><i></i>${t(label)} <b>${n}</b></span>` : "";
      }).join("");
      const top = issues.slice().sort((x, y) => RANK[x.severity] - RANK[y.severity]).slice(0, 3);
      $("#rulesTop").innerHTML = top.map(x => `<li class="sev-${x.severity}" data-noi18n><b>${esc(x.title)}</b><span>${esc(x.finding)}</span></li>`).join("");
      $("#rulesTop").hidden = !top.length;

      // popup content
      $("#rulesModalTitle").textContent = f("rules.title", { n: rs.total });
      $("#rulesModalSub").textContent = sub;
      $("#rulesTabs").innerHTML = [["all", "All", rs.triggered.length], ...GROUPS.map(([s, l]) => [s, l, by(s).length])]
        .filter(x => x[2]).map(([s, l, n]) => `<button type="button" role="tab" class="rm-tab${s === "all" ? "" : " sev-" + s}" data-sev="${s}">${t(l)} <b>${n}</b></button>`).join("");
      $("#rulesList").innerHTML = GROUPS.map(([s, label]) => {
        const list = by(s);
        return list.length ? `<section class="rm-group sev-${s}" data-sev="${s}"><h4>${t(label)} <small>${list.length}</small></h4><ul>${list.map(x =>
          `<li class="rm-rule sev-${s}" data-noi18n><div class="rm-top"><b>${esc(x.title)}</b><code>${esc(x.id)}</code></div><p>${esc(x.finding)}</p>${s !== "good" && x.meaning ? `<p class="rm-why">${esc(x.meaning)}</p>` : ""}${s !== "good" && x.action ? `<p class="rm-act">→ ${esc(x.action)}</p>` : ""}</li>`).join("")}</ul></section>` : "";
      }).join("") + `<p class="rm-empty" hidden>${t("No rule matches your search.")}</p>`;
      L.apply(modal());
      $("#rulesSearch").value = ""; sev = "all"; filter();
    }

    function filter() {
      const q = $("#rulesSearch").value.trim().toLowerCase();
      $$("#rulesTabs .rm-tab").forEach(b => { const on = b.dataset.sev === sev; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); });
      let shown = 0;
      $$("#rulesList .rm-group").forEach(g => {
        let n = 0;
        if (sev === "all" || g.dataset.sev === sev) g.querySelectorAll(".rm-rule").forEach(li => {
          const hit = !q || li.textContent.toLowerCase().includes(q);
          li.hidden = !hit; if (hit) n++;
        });
        g.hidden = !n; shown += n;
        g.querySelector("h4 small").textContent = n;
      });
      $("#rulesList .rm-empty").hidden = shown > 0;
      $("#rulesList").scrollTop = 0;
    }

    function open() {
      if (!rs) return;
      lastFocus = document.activeElement;
      modal().hidden = false; document.body.classList.add("rules-open");
      setTimeout(() => (matchMedia("(pointer: fine)").matches ? $("#rulesSearch") : $("#rulesList")).focus({ preventScroll: true }), 60);
    }
    function close() {
      if (modal().hidden) return;
      modal().hidden = true; document.body.classList.remove("rules-open");
      if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    }

    function init() {
      $("#rulesOpen").addEventListener("click", open);
      addEventListener("xray:lang", () => { if (rs) render(rs); });
      modal().addEventListener("click", e => {
        if (e.target === modal() || e.target.closest("[data-close]")) return close();
        const tab = e.target.closest(".rm-tab"); if (tab) { sev = tab.dataset.sev; filter(); }
      });
      $("#rulesSearch").addEventListener("input", filter);
      document.addEventListener("keydown", e => {
        if (modal().hidden) return;
        if (e.key === "Escape") { e.preventDefault(); close(); }
        if (e.key === "Tab") { // keep focus inside the popup
          const els = $$("#rulesModal button, #rulesModal input").filter(x => x.offsetParent);
          if (!els.length) return;
          if (e.shiftKey && document.activeElement === els[0]) { e.preventDefault(); els[els.length - 1].focus(); }
          else if (!e.shiftKey && document.activeElement === els[els.length - 1]) { e.preventDefault(); els[0].focus(); }
        }
      });
      document.addEventListener("wg:logout", close);
    }
    return { render, init, close };
  })();

  // ---------------------------------------------------------- lead modal
  function initLead() {
    const modal = $("#leadModal");
    // A call can be booked from a scan report or from a goal plan.
    let from = "xray";
    const goalPartner = () => partnerFor("");
    document.addEventListener("click", e => {
      const goal = e.target.closest("[data-lead-goal]") && Goal.plan;
      if ((e.target.closest("[data-lead]") && current) || goal) {
        from = goal ? "goal" : "xray";
        $("#leadTitle").textContent = (goal ? goalPartner() : current.partner).desk ? t("Fix this with an NJ partner") : f("lead.title", { n: t(goal ? goalPartner().name : current.partner.name) });
        $("#leadForm").hidden = false; $("#leadDone").hidden = true;
        fillSlots();
        const ph = $("#leadSubmit [name=phone]"); if (!ph.value && ACC && ACC.user && ACC.user.mobile) ph.value = ACC.user.mobile;
        $("#leadSubmit [name=name]").value = goal ? (($("#manualForm [name=name]") || {}).value || "").trim() : current.analysis.investor.name;
        modal.hidden = false;
        setTimeout(() => $("#leadSubmit [name=phone]").focus({ preventScroll: true }), 50);
      }
      if (e.target.closest("[data-close]") || e.target === modal) modal.hidden = true;
    });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !modal.hidden) modal.hidden = true; });
    // Call slots from the current time in India, so a passed slot is never offered.
    const slots = () => {
      const now = new Date(Date.now() + (330 + new Date().getTimezoneOffset()) * 6e4), day = now.getDay();
      const on = n => { const d = new Date(now); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
      return [
        ...(now.getHours() < 17 ? [["Today, 6–8 PM", on(0)]] : []),
        ["Tomorrow, 10 AM–12 PM", on(1)], ["Tomorrow, 4–6 PM", on(1)],
        day >= 1 && day <= 4 ? ["This weekend", on(6 - day)] : ["Next week", on(((8 - day) % 7) || 7)],
      ];
    };
    const fillSlots = () => { $("#leadSubmit [name=slot]").innerHTML = slots().map(([s, d]) => `<option value="${esc(s)}" data-date="${d}">${esc(t(s))}</option>`).join(""); };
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
      lead.slot_date = ($("#leadSubmit [name=slot]").selectedOptions[0] || { dataset: {} }).dataset.date || "";
      if (!USER) try { localStorage.setItem("xray_leads", JSON.stringify([...(JSON.parse(localStorage.getItem("xray_leads") || "[]")), lead])); } catch (_) {}
      const post = AI.timedFetch("api/lead", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(lead) }, 12000);
      // Only say "Call booked" once the server has the request.
      const btn = $("#leadSubmit button"); sending = true; btn.disabled = true;
      const res = await post.catch(() => null);
      sending = false; btn.disabled = false;
      if (!res || !res.ok) return toast(t(res && res.status === 400 ? "Enter your name and a valid 10-digit mobile number"
        : res && res.status === 429 ? "Too many requests. Please wait a few minutes and try again." : "Could not save your request. Check your connection and try again."));
      $("#leadDoneText").textContent = f(USER ? "lead.done.user" : "lead.done", { n: t(lead.partner), s: t(lead.slot) });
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
      Needs.relang();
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
      ["Partner calls booked", Math.round(calls).toLocaleString("en-IN"), f("f.calls", { n: Math.round(b.callRate * 100) }), 78, "var(--v2)"],
      ["New NJ clients", Math.round(clients).toLocaleString("en-IN"), f("f.clients", { n: Math.round(b.clientRate * 100) }), 58, "var(--v3)"],
      ["AUM moved to NJ", "₹" + fmt(aum), f("f.per", { v: fmt(b.avgAumMoved) }), 42, "var(--v4)"],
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
  // Opening the report adds a history entry, so the phone's Back button returns to
  // the home view instead of leaving the site. (E-Wealth opens on the report: no entry.)
  function showReport(on, fromHistory) {
    const was = document.body.classList.contains("report-mode"), mine = history.state && history.state.wg === "report";
    if (!fromHistory && !EW) {
      if (on && !was && !mine) history.pushState({ wg: "report" }, "");
      else if (!on && was && mine) history.replaceState(null, "");
    }
    document.body.classList.toggle("report-mode", on);
    if (initReportNav.fit) initReportNav.fit();
    $("#navReport").hidden = on || !current;
  }
  // The home page comes back in full when the report closes, and parts of it
  // settle a moment later: scroll again once they have.
  function toScan(sel) {
    const go = () => $(sel).scrollIntoView({ behavior: "instant", block: "start" });
    requestAnimationFrame(go);
    let moved = false; const stop = () => { moved = true; };
    ["wheel", "touchstart", "keydown"].forEach(ev => addEventListener(ev, stop, { once: true, passive: true }));
    setTimeout(() => { if (!moved && !document.body.classList.contains("report-mode")) go(); }, 250);
  }
  // Puts a scan's answers and holdings back in the form, to change and scan again.
  async function editScan({ input, analysis }) {
    // A fund of a saved scan may not be loaded in this visit: fetch its latest
    // record, or else list it from the stored result.
    const codes = input.holdings.map(h => /^amfi-(\d+)$/.exec(h.fund || "")).filter(m => m && !CFG.funds.some(x => x.id === m[0])).map(m => +m[1]), btn = $("#editBtn");
    if (codes.length && window.XRayData) {
      btn.disabled = true;
      await Promise.race([Promise.allSettled(codes.map(c => window.XRayData.addScheme(c))), new Promise(ok => setTimeout(ok, 6000))]);
      btn.disabled = false;
      if (!document.body.classList.contains("report-mode")) return; // they left the report meanwhile
    }
    (analysis.holdings || []).filter(h => h.kind === "mf" && !CFG.funds.some(x => x.id === h.id)).forEach(h => {
      const perf = (analysis.checks.find(c => c.key === "performance") || { data: { funds: [] } }).data.funds.find(p => p.id === h.id);
      const cost = (analysis.checks.find(c => c.key === "cost") || { data: { rows: [] } }).data.rows.find(c => c.fund === h.name);
      CFG.funds.push({ id: h.id, name: h.name, amc: h.amc, nj: /\bNJ\b/.test(h.amc || ""), category: h.category, type: !h.equity && /\b(gold|silver)\b/i.test(h.name) ? "gold" : h.equity >= .65 ? "equity" : h.equity > 0 ? "hybrid" : "debt", equity: h.equity,
        ter: cost ? cost.ter : CFG.categoryTER[h.category] ?? 1, terKnown: false, cagr3: perf ? perf.cagr3 : 0, noRecord: !perf, cagr5: null, risk: "", top: [], fromCas: true, ...(/^amfi-\d+$/.test(h.id) ? { amfiCode: +h.id.slice(5) } : {}) });
    });
    $("#holdingRows").innerHTML = ""; refreshFundSelects();
    input.holdings.forEach(h => addRow({ ...h, ...(h.yearsKnown === false ? { years: "" } : {}) }));
    $("#manualForm [name=name]").value = input.name || "";
    About.fill(input);
    showReport(false);
    $('.tab[data-tab="manual"]').click();
    toScan("#manualForm");
    toast(t("Change what is different, then scan again."));
  }
  function initReportScreen() {
    if (history.state && history.state.wg) history.replaceState(null, ""); // a reload starts on the home view
    addEventListener("popstate", e => {
      const want = !!(e.state && e.state.wg === "report"), on = document.body.classList.contains("report-mode");
      if (on && !want) { showReport(false, true); toScan("#scan"); }
      else if (!on && want && current) { showReport(true, true); scrollTo({ top: 0 }); }
    });
    $("#editBtn").onclick = () => { if (current) editScan(current); };
    $("#againBtn").onclick = () => { showReport(false); toScan("#scan"); };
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

  // Shares the score and the site's address only: never a name, fund or amount.
  function initShare() {
    $("#shareBtn").onclick = async () => {
      if (!current) return;
      const text = f("share.text", { s: current.analysis.score }), url = location.origin + "/";
      if (navigator.share) {
        try { await navigator.share({ title: "NJ WealthGenix", text, url }); return; } catch (e) { if (e.name === "AbortError") return; }
      }
      window.open("https://wa.me/?text=" + encodeURIComponent(`${text} ${url}`), "_blank", "noopener");
    };
  }
  // Outline of the report, like the one beside a Google Doc. It lists
  // every section, chart and action with its result. Tapping one scrolls to it,
  // and the part on screen is marked. Wide screens open the report with the
  // outline beside it, until the visitor closes it; on smaller ones, where it
  // would cover the report, it is a drawer that closes after a tap.
  function initReportNav() {
    const body = document.body, nav = $("#repNav"), panel = $("#outline"), btn = $("#outlineBtn");
    const beside = matchMedia("(min-width: 1100px)");
    const SECTIONS = [["repSummary", "Summary"], ["holdCard", "Your holdings"], ["chartsHead", "Charts"], ["rulesCard", "Rule checks"], ["needs", "Family needs"], ["actionsHead", "Top 3 actions"], ["switchBlock", "Better options"], ["partnerCard", "Your partner"]];
    let items = [], tick = false, picked = null, closed = false;
    const isOpen = () => body.classList.contains("outline-open");

    function setOpen(on, { focus = true } = {}) {
      if (on === isOpen()) return;
      body.classList.toggle("outline-open", on);
      panel.inert = !on;
      btn.setAttribute("aria-expanded", String(on));
      if (focus) (on ? $("button[aria-current]", nav) || $("#outlineClose") : btn).focus({ preventScroll: true });
    }

    // Rebuilt with every report, so names and results are always this scan's.
    function build(a) {
      const subs = {
        chartsHead: $$("#charts .chart-card").map(el => ({ el, label: ($("h4 > span:last-child", el).firstChild || {}).textContent || "", note: ($(".sev", el) || {}).textContent || "", sev: (el.className.match(/sev-\w+/) || [""])[0] })),
        actionsHead: $$("#actions > li").map(el => ({ el, label: ($("h4, b", el) || el).textContent })),
      };
      const notes = { repSummary: a.score + "/100", rulesCard: $("#rulesCounts b") ? String($$(".rc-chip:not(.sev-good):not(.sev-info) b", $("#rulesCounts")).reduce((n, b) => n + (+b.textContent || 0), 0)) : "" };
      items = []; picked = null;
      nav.innerHTML = "";
      const add = (el, label, note, cls) => {
        const b = document.createElement("button");
        b.type = "button"; b.className = cls;
        b.innerHTML = `<span>${esc(label.trim())}</span>${note ? `<small>${esc(note)}</small>` : ""}`;
        b.onclick = () => go(el);
        nav.appendChild(b);
        items.push({ b, el });
        return b;
      };
      SECTIONS.forEach(([id, label]) => {
        const el = document.getElementById(id);
        if (!el || el.hidden) return;
        add(el, t(label), notes[id], "ol-top").dataset.to = id;
        (subs[id] || []).forEach(x => add(x.el, x.label, x.note, ("ol-sub " + (x.sev || "")).trim()));
      });
      requestAnimationFrame(mark);
    }

    function go(el) {
      picked = el;
      if (!beside.matches) setOpen(false, { focus: false });
      el.scrollIntoView({ behavior: M.reduced ? "auto" : "smooth", block: "start" });
      el.classList.remove("ol-flash"); void el.offsetWidth; el.classList.add("ol-flash");
    }

    // The last item whose top has passed the upper part of the screen is the one being read.
    function mark() {
      tick = false;
      if (!body.classList.contains("report-mode")) return;
      const shown = items.filter(x => { const ok = x.el.offsetParent !== null; x.b.hidden = !ok; return ok; });
      let on = shown[0];
      shown.forEach(x => { if (x.el.getBoundingClientRect().top < 150) on = x; });
      // Two charts can share a row, and the last parts can't reach the top: the tapped one wins there.
      const p = shown.find(x => x.el === picked), top = x => x.el.getBoundingClientRect().top;
      if (p && p !== on && (Math.abs(top(p) - top(on)) < 4 || (innerHeight + scrollY > document.documentElement.scrollHeight - 4 && top(p) > 0))) on = p;
      items.forEach(x => {
        if (x !== on) return x.b.removeAttribute("aria-current");
        if (x.b.hasAttribute("aria-current")) return;
        x.b.setAttribute("aria-current", "true");
        $("#outlineNow").textContent = $("span", x.b).textContent;
        nav.scrollTo({ top: x.b.offsetTop - nav.clientHeight / 2, behavior: M.reduced ? "auto" : "smooth" });
      });
    }
    addEventListener("scroll", () => { if (!tick) { tick = true; requestAnimationFrame(mark); } }, { passive: true });
    btn.onclick = () => { closed = false; setOpen(true); };
    $("#outlineClose").onclick = $("#outlineScrim").onclick = () => { closed = beside.matches; setOpen(false); };
    const fit = () => setOpen(body.classList.contains("report-mode") && beside.matches && !closed, { focus: false });
    beside.addEventListener("change", fit);
    document.addEventListener("keydown", e => { if (e.key === "Escape" && isOpen() && !$(".modal:not([hidden])") && !beside.matches) setOpen(false); });
    initReportNav.build = build;
    initReportNav.fit = fit;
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
    // Name, age and goal come from NJ: the form only takes the holdings bought elsewhere.
    const grid = $("#manualForm .form-grid");
    grid.style.display = "none"; $$("[required]", grid).forEach(i => { i.required = false; });
    $("#editBtn").hidden = true; // it would put NJ's own holdings in that form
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
    // The model check runs first and on its own, so a failure anywhere else
    // in start-up can never leave the chat thinking there is no model.
    const aiReady = AI.health().catch(() => null);
    if (window.NJRoles) window.NJRoles.mountSwitcher();
    wireStoreLinks();
    initLang(); initTabs(); initManual(); initCAS(); initMFC(); Goal.init(); Needs.init(); initChat(); initLead(); Rules.init(); About.init(); initRupees();
    // The registered name and tagline stay in English, as AMFI words them.
    if (CFG.distributorName && CFG.njArn) $$(".mfd-line").forEach(p => { p.hidden = false; p.textContent = `${CFG.distributorName} · ${CFG.njArn} · AMFI-registered Mutual Fund Distributor`; });
    const legal = [["privacy", "Privacy policy"], ["terms", "Terms of use"], ["grievance", "Complaints"]].filter(([k]) => /^(https:\/\/|mailto:|\/)/.test((CFG.legal || {})[k] || ""));
    $("#footLegal").hidden = !legal.length;
    $("#footLegal").innerHTML = legal.map(([k, l]) => `<a href="${esc(CFG.legal[k])}"${/^https/.test(CFG.legal[k]) ? ' target="_blank" rel="noopener"' : ""}>${l}</a>`).join("");
    document.addEventListener("wg:deleted", () => toast(t("Your account and every saved scan are deleted."))); window.XRayHoldings.init();
    if (!USER) initBusiness();
    initReportScreen(); initSaved();
    $("#pdfBtn").onclick = () => window.print();
    // A PDF has the headline written out in full.
    addEventListener("beforeprint", () => {
      const head = $("#aiHeadline"); if (head._finish) head._finish();
      $("#aiSummary").style.opacity = 1;
      $$("#charts .c-body").forEach(animateChart); // also the charts they haven't scrolled to yet
      // Numbers still counting up must not be printed half way.
      const say = (el, text) => { el._count = null; el.textContent = text; };
      if (current) { say($("#scoreVal"), current.analysis.score); $$(".goal-bar").forEach(b => say($("span", b), b.dataset.p + "%")); }
    });
    initShare(); initReportNav();
    marketReady = Promise.all([window.XRayData.load().catch(() => {}), aiReady]);
    // The login must work from the first second: it used to wait for the live data,
    // and until then "Scan my portfolio" went past it.
    if (ROLE === "general" && ACC) ACC.boot();
    if (ROLE === "partner" && window.PartnerDesk) window.PartnerDesk.init({ toast });
    if (ROLE === "ewealth") initEwealth();
    await aiReady;
    await initAI();
    window.ChatUI.refreshStatus();
    await marketReady;
    window.XRayData.loadPicks(); // best real scheme per category, for switch ideas (background)
    const ds = CFG.dataStatus;
    if (ds.mode === "live" && !USER) toast(f("live.loaded", { d: L.date(ds.asOf) }));
  });
})();
