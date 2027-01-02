/* ==========================================================================
   NJ WealthGenix — Client app (an NJ client, inside NJ E-Wealth)
   The client's NJ holdings come from NJ's data, so the page opens on their
   report with no login and no upload (shared/js/scan.js draws it).
   ========================================================================== */
(function () {
  "use strict";
  const CFG = window.XRAY_CONFIG, AI = window.XRayAI, L = window.I18N, S = window.WGScan;
  const t = s => L.t(s), f = (k, v) => L.f(k, v);
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const fmt = window.XRayEngine.fmt;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let EW = null; // this session: { client, partner, input } from NJ's data (mock for now)

  // ---------------------------------------------------------- home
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
    EW = { client: c, input: ewInput, partner: { ...known, ...p } };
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
    $("#ewRun").onclick = () => S.run(ewInput());
    $("#ewOutside").onclick = () => { S.showReport(false); const tab = $('.tab[data-tab="cas"]'); if (tab) tab.click(); $("#scan").scrollIntoView({ behavior: "smooth" }); };
    $("#ewAsk").onclick = () => window.ChatUI.open(window.Mascot.button);
    const nm = $("#manualForm [name=name]"); if (nm) nm.value = pr.name;
    // Name, age and goal come from NJ: the form only takes the holdings bought elsewhere.
    const grid = $("#manualForm .form-grid");
    grid.style.display = "none"; $$("[required]", grid).forEach(i => { i.required = false; });
    $("#editBtn").hidden = true; // it would put NJ's own holdings in that form
    $('.tab[data-tab="cas"]').click(); // the section adds what NJ can't see: statement upload first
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
    S.run(ewInput());
  }

  // ---------------------------------------------------------- chat
  // Chat adapter for the E-Wealth role: the AI model answers with the
  // investor's NJ data, market rankings and web search as tools.
  function ewealthAI(base) {
    const local = async (text, onToken, signal) => {
      const parts = text.match(/\S+\s*/g) || [text];
      for (let i = 0; i < parts.length; i += 3) { if (signal && signal.aborted) return; onToken(parts.slice(i, i + 3).join("")); await new Promise(r => setTimeout(r, 25)); }
    };
    return Object.create(base, {
      chatStream: {
        // Every question goes to the AI model with the investor's NJ data and
        // the AMFI market tools; another country's market goes to the general
        // model chat. A failure is an error ("AI server not responding"), never
        // a built-in answer.
        value: async (analysis, messages, lang, onToken = () => {}, opts = {}) => {
          const last = messages.filter(m => m.role === "user").pop();
          if (last && base.marketOf(last.content) !== "India") return base.chatStream(analysis, messages, lang, onToken, opts);
          const r = await window.NJRoles.ask({ messages, lang, signal: opts.signal });
          await local(r.reply, onToken, opts.signal);
          return r.reply;
        },
      },
    });
  }

  document.addEventListener("DOMContentLoaded", () => S.start({
    session: () => EW,
    chatAI: ewealthAI(AI),
    afterStart() { window.NJRoles.mountDemoLogin(); initEwealth(); },
  }));
})();
