/* ==========================================================================
   NJ WealthGenix — language engine (English, Hindi, Gujarati)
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
    // A filled-in English template (f() text that apply() mapped back to
    // English): fill the same values into this language's template. Only text
    // with a number, or a template with a good length of fixed words (the chat's
    // greeting), so a name like "Your NJ fund" is never matched.
    const num = /\d/.test(k);
    for (const [re, keys, e, fixed] of enTemplates()) {
      if (!num && fixed < 25) continue;
      const m = re.exec(k); if (!m) continue;
      const v = {}; keys.forEach((n, i) => { v[n] = m[i + 1]; });
      return (e[idx() + 1] || e[0]).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? "");
    }
    return s;
  }
  let ENTPL = null;
  function enTemplates() {
    if (ENTPL) return ENTPL;
    ENTPL = [];
    for (const e of Object.values(I.TPL)) {
      const x = e[0];
      if (!x || /</.test(x) || !/\{\w+\}/.test(x)) continue;
      const keys = [], src = "^" + esc(clean(x)).replace(/\\\{(\w+)\\\}/g, (_, n) => { keys.push(n); return "(.+?)"; }) + "$";
      if (src === "^(.+?)$") continue; // a bare "{x}" template would match anything
      ENTPL.push([new RegExp(src), keys, e, x.replace(/\{\w+\}/g, "").length]);
    }
    return ENTPL;
  }
  function f(key, v = {}) {
    const e = I.TPL[key];
    if (!e) return key;
    const s = e[lang === "en" ? 0 : lang === "hi" ? 1 : 2] || e[0];
    const out = s.replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ""));
    return lang === "en" ? out.replace(/(^|[^\d.,₹])1 (holding|point|fund|stock|client|finding|month|day|year|rule)s\b/g, (_, a, w) => `${a}1 ${w}`) : out; // "1 holding"
  }

  // Remember each node's English so switching back is exact.
  const orig = new WeakMap(), origAttr = new WeakMap();
  // Text first seen while Hindi/Gujarati is on may already be translated (the
  // app renders with t()/f()). Map it back to English, or switching back to
  // English would keep the old language.
  let REV = null, REVTPL = null;
  const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  function toEn(s) {
    const k = clean(String(s)); if (!k) return s;
    if (!REV) {
      REV = new Map(); REVTPL = [];
      for (const [en, tr] of Object.entries(I.DICT)) tr.forEach(x => { if (x && x !== en && !REV.has(clean(x))) REV.set(clean(x), en); });
      for (const e of Object.values(I.TPL)) [e[1], e[2]].forEach(x => {
        if (!x || x === e[0] || !/\{\w+\}/.test(x) || /</.test(x)) return;
        const keys = []; const re = new RegExp("^" + esc(clean(x)).replace(/\\\{(\w+)\\\}/g, (_, n) => { keys.push(n); return "(.+?)"; }) + "$");
        REVTPL.push([re, keys, e[0]]);
      });
    }
    if (REV.has(k)) return s.replace(s.trim(), REV.get(k));
    for (const [re, keys, en] of REVTPL) {
      const m = re.exec(k); if (!m) continue;
      const v = {}; keys.forEach((n, i) => { v[n] = m[i + 1]; });
      return s.replace(s.trim(), en.replace(/\{(\w+)\}/g, (_, n) => v[n] ?? ""));
    }
    return s;
  }
  function apply(scope) {
    scope = scope || document.body;
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, {
      acceptNode: n => (!n.nodeValue.trim() || n.parentElement.closest("script,style,[data-noi18n],.w") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(n => {
      if (!orig.has(n)) orig.set(n, lang === "en" ? n.nodeValue : toEn(n.nodeValue));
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
        if (!(a in o)) o[a] = lang === "en" ? v : toEn(v);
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
    if (lang !== "en" && l !== lang) apply(document.body); // record the English of text drawn since the last switch
    lang = l;
    try { localStorage.setItem("xray_lang", l); } catch (_) {}
    document.documentElement.setAttribute("lang", l);
    apply(document.body);
    document.title = t("NJ WealthGenix");
    root.dispatchEvent(new CustomEvent("xray:lang", { detail: l }));
  }
  const locale = () => LOCALE[lang];
  const date = iso => {
    if (!iso) return "";
    const d = iso instanceof Date ? iso : new Date(iso + "T00:00:00");
    return d.toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
  };

  function writer(a, l) { const w = I.NARR[l]; return w ? w(a, { t, f, fmt: root.XRayEngine.fmt }) : root.XRayAI.offline(a); }

  Object.assign(I, { t, f, apply, set, locale, date, writer, LANGS });
  Object.defineProperty(I, "lang", { get: () => lang, enumerable: true });
  root.I18N = I;
  document.addEventListener("DOMContentLoaded", () => { document.documentElement.setAttribute("lang", lang); if (lang !== "en") { apply(document.body); document.title = t("NJ WealthGenix"); } });
})(window);
