/* ==========================================================================
   NJ Wealth X-Ray — language engine (English, Hindi, Gujarati)
   Static text is translated by matching each text node (and placeholder /
   title / aria-label) against the phrase book in i18n.js. Sentences with
   numbers use templates (I18N.f). The AI's own text comes back from the
   model in the chosen language; in demo mode I18N.writer() writes it.
   ========================================================================== */
(function (root) {
  "use strict";
  const LANGS = ["en", "hi", "gu"];
  const LOCALE = { en: "en-IN", hi: "hi-IN", gu: "gu-IN" };
  const ATTRS = ["placeholder", "title", "aria-label"];
  const params = new URLSearchParams(location.search);
  let lang = params.get("lang");
  try { lang = lang || localStorage.getItem("xray_lang"); } catch (_) {}
  if (!LANGS.includes(lang)) lang = "en";

  const I = { DICT: {}, TPL: {}, PATTERNS: [], NARR: {} };
  const idx = () => (lang === "hi" ? 0 : 1);
  const clean = s => s.replace(/\s+/g, " ").trim();

  function t(s) {
    if (lang === "en" || s == null) return s;
    const k = clean(String(s)), e = I.DICT[k];
    if (e) return e[idx()];
    for (const [re, fn] of I.PATTERNS) { const m = re.exec(k); if (m) return fn(m, lang, t); }
    return s;
  }
  function f(key, v = {}) {
    const e = I.TPL[key];
    if (!e) return key;
    const s = e[lang === "en" ? 0 : lang === "hi" ? 1 : 2] || e[0];
    return s.replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ""));
  }

  // Remember each node's English so switching back is exact.
  const orig = new WeakMap(), origAttr = new WeakMap();
  function apply(scope) {
    scope = scope || document.body;
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, {
      acceptNode: n => (!n.nodeValue.trim() || n.parentElement.closest("script,style,[data-noi18n],.w") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(n => {
      if (!orig.has(n)) orig.set(n, n.nodeValue);
      const en = orig.get(n), core = en.trim();
      const out = lang === "en" ? core : t(core);
      const next = en.replace(core, out);
      if (n.nodeValue !== next) n.nodeValue = next;
    });
    [scope, ...scope.querySelectorAll("[placeholder],[title],[aria-label]")].forEach(el => {
      if (!el.getAttribute || el.closest("[data-noi18n]")) return;
      let o = origAttr.get(el); if (!o) { o = {}; origAttr.set(el, o); }
      ATTRS.forEach(a => {
        const v = el.getAttribute(a); if (v == null) return;
        if (!(a in o)) o[a] = v;
        const next = lang === "en" ? o[a] : t(o[a]);
        if (v !== next) el.setAttribute(a, next);
      });
    });
    // Split-text headings are rebuilt from a translated HTML template.
    scope.querySelectorAll("[data-i18n-html]").forEach(el => {
      const e = I.TPL[el.dataset.i18nHtml]; if (!e) return;
      el.innerHTML = e[lang === "en" ? 0 : lang === "hi" ? 1 : 2]; delete el.dataset.splitDone;
      if (root.Motion && root.Motion.split) root.Motion.split(el);
    });
  }

  function set(l) {
    if (!LANGS.includes(l)) return;
    lang = l;
    try { localStorage.setItem("xray_lang", l); } catch (_) {}
    document.documentElement.setAttribute("lang", l);
    apply(document.body);
    document.title = t("NJ Wealth X-Ray");
    root.dispatchEvent(new CustomEvent("xray:lang", { detail: l }));
  }
  const locale = () => LOCALE[lang];
  const date = iso => {
    if (!iso) return "";
    const d = iso instanceof Date ? iso : new Date(iso + "T00:00:00");
    return d.toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
  };

  function writer(a, l) { const w = I.NARR[l]; return w ? w(a, { t, f, fmt: root.XRayEngine.fmt }) : root.XRayAI.offline(a); }
  function chat(a, q, l) { const w = I.NARR[l + "Chat"]; return w ? w(a, q, { t, f, fmt: root.XRayEngine.fmt }) : ""; }

  Object.assign(I, { t, f, apply, set, locale, date, writer, chat, LANGS });
  Object.defineProperty(I, "lang", { get: () => lang, enumerable: true });
  root.I18N = I;
  document.addEventListener("DOMContentLoaded", () => { document.documentElement.setAttribute("lang", lang); if (lang !== "en") { apply(document.body); document.title = t("NJ Wealth X-Ray"); } });
})(window);
