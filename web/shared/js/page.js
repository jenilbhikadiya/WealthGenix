/* ==========================================================================
   NJ WealthGenix — page parts every app has (General, Client, Partner):
   the toast, the language menu, the AI status pill and the legal footer.
   ========================================================================== */
(function () {
  "use strict";
  const CFG = window.XRAY_CONFIG, L = window.I18N;
  const t = s => L.t(s);
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function toast(msg) {
    const el = $("#toast"); el.textContent = msg; el.classList.add("show");
    clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove("show"), 2800);
  }

  // onChange runs after a visitor picks another language.
  function initLang(onChange) {
    const btn = $("#langBtn"), menu = $("#langMenu");
    const mark = () => { $("#langCode").textContent = { en: "EN", hi: "हि", gu: "ગુ" }[L.lang]; $$("[data-lang]", menu).forEach(b => { const on = b.dataset.lang === L.lang; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); }); };
    btn.onclick = e => { e.stopPropagation(); menu.hidden = !menu.hidden; btn.setAttribute("aria-expanded", !menu.hidden); };
    document.addEventListener("click", e => { if (!e.target.closest(".lang-wrap")) { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); } });
    menu.addEventListener("click", e => {
      const b = e.target.closest("[data-lang]"); if (!b) return;
      menu.hidden = true; L.set(b.dataset.lang); mark();
      if (onChange) onChange();
    });
    mark();
  }

  // The pill in the header (NJ presentation only); s = XRayAI.status.
  function showAI(s) {
    const pill = $("#aiPill");
    if (!pill) return;
    pill.classList.toggle("live", s.live);
    pill.querySelector("span").textContent = s.live ? `AI live · ${s.model}` : t("AI · demo mode");
    pill.title = s.live ? "Connected to the hosted model" : "No model configured: using the built-in offline writer";
  }

  function initLegal() {
    // The registered name and tagline stay in English, as AMFI words them.
    if (CFG.distributorName && CFG.njArn) $$(".mfd-line").forEach(p => { p.hidden = false; p.textContent = `${CFG.distributorName} · ${CFG.njArn} · AMFI-registered Mutual Fund Distributor`; });
    const legal = [["privacy", "Privacy policy"], ["terms", "Terms of use"], ["grievance", "Complaints"]].filter(([k]) => /^(https:\/\/|mailto:|\/)/.test((CFG.legal || {})[k] || ""));
    $("#footLegal").hidden = !legal.length;
    $("#footLegal").innerHTML = legal.map(([k, l]) => `<a href="${esc(CFG.legal[k])}"${/^https/.test(CFG.legal[k]) ? ' target="_blank" rel="noopener"' : ""}>${l}</a>`).join("");
  }

  window.WGPage = { toast, initLang, showAI, initLegal };
})();
