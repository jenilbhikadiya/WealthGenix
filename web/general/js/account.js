/* ==========================================================================
   NJ WealthGenix — login (mobile OTP) and saved scans
   Talks to /api/v1/auth/* and /api/v1/scans on the web server itself
   (server.py + accounts.py, SQLite). Backend URL, first match wins:
     ?api=https://host     (remembered in this browser; ?api=self clears it)
     window.XRAY_BACKEND   (server.py from XRAY_BACKEND_URL, for a separate backend later)
     same origin           (default: the server that serves this page)
   Only the General role logs in here; E-Wealth and Partner have their own logins.
   Portfolio data goes only to this backend, never to an outside service.
   ========================================================================== */
(function (root) {
  "use strict";
  const L = root.I18N;
  const t = s => (L ? L.t(s) : s), f = (k, v) => (L ? L.f(k, v) : k);
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } },
    set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
  };

  // ---------------------------------------------------------- backend URL
  function backendUrl() {
    // ?api= is a developer option. On a public site a link like /?api=https://evil.example
    // would send a visitor's mobile, OTP and portfolio there, so it works on localhost only.
    const dev = root.XRAY_FLAVOR !== "user" && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
    if (!dev) { store.set("wg_api", null); return root.XRAY_BACKEND ? String(root.XRAY_BACKEND).replace(/\/+$/, "") : ""; }
    const q = new URLSearchParams(location.search).get("api");
    if (q && /^https?:\/\//i.test(q)) store.set("wg_api", q.replace(/\/+$/, ""));
    else if (q === "self") store.set("wg_api", null);
    let saved = store.get("wg_api");
    // A URL remembered from the old Spring Boot setup (port 8081) would keep the login
    // pointing at a server that is no longer needed: forget it.
    if (saved && /:8081$/.test(saved)) { store.set("wg_api", null); saved = null; }
    if (saved) return saved;
    if (root.XRAY_BACKEND) return String(root.XRAY_BACKEND).replace(/\/+$/, "");
    return "";  // same origin: server.py answers /api/v1/*
  }
  const BASE = backendUrl();
  const SESSION_KEY = "wg_session";

  // Cached login: { token, user, base, expiresAt } in localStorage, so a reload or a
  // return visit stays logged in until Log out or the server-side expiry (30 days).
  const DEFAULT_TTL = 30 * 864e5;
  let session = store.get(SESSION_KEY);
  if (session && (session.base !== BASE || !session.token)) session = null;      // token belongs to another backend
  if (session && Date.parse(session.expiresAt) <= Date.now()) session = null;     // expired: log in again
  if (!session) store.set(SESSION_KEY, null);
  let active = false;  // logged in: scans are matched and saved
  let scans = [];
  let onOpen = null;   // app.js: open a saved scan

  class ApiError extends Error { constructor(msg, status) { super(msg); this.status = status; } }
  async function api(path, { method = "GET", body, timeout = 8000 } = {}) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeout);
    let r;
    try {
      const headers = { Accept: "application/json" };
      if (body !== undefined) headers["Content-Type"] = "application/json";
      if (session && session.token) headers.Authorization = "Bearer " + session.token;
      r = await fetch(BASE + "/api/v1" + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctl.signal });
    } catch (e) {
      throw new ApiError("offline", 0);
    } finally { clearTimeout(timer); }
    let j = null;
    try { j = await r.json(); } catch (_) {}
    if (!r.ok) {
      if (r.status === 401 && /^\/(scans|chats)/.test(path)) signedOut();
      throw new ApiError((j && j.error) || "Request failed", r.status);
    }
    return j;
  }

  // ---------------------------------------------------------- login screen
  let resolveReady;
  const ready = new Promise(r => { resolveReady = r; });
  let otpLen = 4, mobile = "";

  // The landing page shows first. "Scan your portfolio" (any link to #scan) asks for
  // the OTP login, then opens the scan section. Logged in: straight to the scan section.
  const lock = on => {
    const was = document.body.classList.contains("scan-locked");
    document.body.classList.toggle("scan-locked", on);
    if (was && !on) requestAnimationFrame(() => dispatchEvent(new Event("resize"))); // tab underline was measured while hidden
  };
  const locked = () => document.body.classList.contains("scan-locked");
  function toScan() {
    const s = $("#scan");
    if (!s) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() => s.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" }));
    // Unlocking the section and the saved scans above it move the page: land again if they did.
    let moved = false; const stop = () => { moved = true; };
    ["wheel", "touchstart", "keydown"].forEach(ev => addEventListener(ev, stop, { once: true, passive: true }));
    setTimeout(() => { if (!moved && !document.body.classList.contains("report-mode") && Math.abs(s.getBoundingClientRect().top) > 60) s.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" }); }, 900);
  }
  /** Go to the scan section, asking for the login first when needed. */
  function goScan() {
    if (locked()) { showLogin(true); return; }
    toScan();
  }
  function initGate() {
    document.addEventListener("click", e => {
      const a = e.target.closest('a[href="#scan"]');
      if (!a || !locked()) return;
      e.preventDefault(); e.stopImmediatePropagation();
      showLogin(true);
    }, true);
    $("#loginClose").onclick = () => showLogin(false);
    $("#login").addEventListener("click", e => { if (e.target.id === "login") showLogin(false); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("#login").hidden) showLogin(false); });
  }

  function showLogin(on) {
    const el = $("#login");
    if (!el) return;
    el.hidden = !on;
    document.body.classList.toggle("login-open", on);
    if (on) {
      if (L) L.apply(el);
      step("mobile");
      setTimeout(() => $("#loginMobile").focus({ preventScroll: true }), 50);
    }
  }
  function step(which) {
    $("#loginMobileForm").hidden = which !== "mobile";
    $("#loginOtpForm").hidden = which !== "otp";
    error("");
    $("#loginOffline").hidden = true;
  }
  function error(msg) {
    const e = $("#loginError");
    e.textContent = msg ? t(msg) : "";
    e.hidden = !msg;
  }
  function busy(btn, on) { btn.disabled = on; }
  function offline() {
    error("");
    $("#loginOffline p").hidden = false;
    $("#loginOffline").hidden = false;
  }

  function otpBoxes(n) {
    const wrap = $("#otpBoxes");
    wrap.innerHTML = Array.from({ length: n }, (_, i) => `<input inputmode="numeric" autocomplete="${i ? "off" : "one-time-code"}" maxlength="1" aria-label="${esc(f("otp.digit", { n: i + 1 }))}" />`).join("");
    const boxes = [...wrap.querySelectorAll("input")];
    boxes.forEach((b, i) => {
      b.addEventListener("input", () => {
        const d = b.value.replace(/\D/g, "");
        if (d.length > 1) return fill(d, i);
        b.value = d;
        if (d && i < n - 1) boxes[i + 1].focus();
        if (boxes.every(x => x.value)) $("#loginOtpForm").requestSubmit();
      });
      b.addEventListener("keydown", e => {
        if (e.key === "Backspace" && !b.value && i) { boxes[i - 1].focus(); boxes[i - 1].value = ""; }
        if (e.key === "ArrowLeft" && i) boxes[i - 1].focus();
        if (e.key === "ArrowRight" && i < n - 1) boxes[i + 1].focus();
      });
      b.addEventListener("paste", e => {
        const d = (e.clipboardData || root.clipboardData).getData("text").replace(/\D/g, "");
        if (d) { e.preventDefault(); fill(d, 0); }
      });
    });
    function fill(d, from) {
      [...d].slice(0, n - from).forEach((c, k) => { boxes[from + k].value = c; });
      (boxes[Math.min(from + d.length, n - 1)]).focus();
      if (boxes.every(x => x.value)) $("#loginOtpForm").requestSubmit();
    }
    return boxes;
  }

  async function sendOtp(btn) {
    const raw = $("#loginMobile").value;
    const digits = raw.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
    if (!/^[6-9]\d{9}$/.test(digits)) { error("Enter a valid 10-digit mobile number"); $("#loginMobile").focus(); return; }
    busy(btn, true); error("");
    try {
      const r = await api("/auth/otp", { method: "POST", body: { mobile: digits } });
      mobile = digits; otpLen = r.length || 4;
      step("otp");
      $("#loginSentTo").textContent = f("otp.sent", { m: r.sentTo || digits });
      otpBoxes(otpLen)[0].focus();
    } catch (e) {
      if (e.status === 0) offline(); else error(e.message);
      // No SMS login for this number (yet): the scan still works, it just isn't saved.
      if (e.status === 403 || e.status === 502) { offline(); $("#loginOffline p").hidden = true; error(e.message); }
    } finally { busy(btn, false); }
  }

  async function verify(btn) {
    const code = [...document.querySelectorAll("#otpBoxes input")].map(b => b.value).join("");
    if (code.length < otpLen) { error("Enter the full OTP"); return; }
    busy(btn, true); error("");
    try {
      const r = await api("/auth/verify", { method: "POST", body: { mobile, otp: code } });
      session = { token: r.token, user: r.user, base: BASE, expiresAt: r.expiresAt || new Date(Date.now() + DEFAULT_TTL).toISOString() };
      store.set(SESSION_KEY, session);
      showLogin(false);
      signedIn();
      toScan();
      document.dispatchEvent(new CustomEvent("wg:login", { detail: { fresh: true } })); // app.js: "Connect MF Central" popup
    } catch (e) {
      if (e.status === 0) return offline();
      error(e.message);
      const wrap = $("#otpBoxes");
      wrap.classList.remove("shake"); void wrap.offsetWidth; wrap.classList.add("shake");
      const boxes = [...wrap.querySelectorAll("input")];
      if (e.status === 410 || e.status === 429) { boxes.forEach(b => { b.disabled = true; }); }
      else { boxes.forEach(b => { b.value = ""; }); boxes[0].focus(); }
    } finally { busy(btn, false); }
  }

  function initLoginForm() {
    $("#loginMobileForm").addEventListener("submit", e => { e.preventDefault(); sendOtp($("#loginSend")); });
    $("#loginOtpForm").addEventListener("submit", e => { e.preventDefault(); verify($("#loginVerify")); });
    $("#loginChange").onclick = () => { step("mobile"); $("#loginMobile").focus(); };
    $("#loginResend").onclick = () => { $("#loginMobile").value = mobile; sendOtp($("#loginResend")); };
    $("#loginRetry").onclick = () => { $("#loginOffline").hidden = true; $("#loginOtpForm").hidden ? sendOtp($("#loginSend")) : verify($("#loginVerify")); };
    $("#loginSkip").onclick = () => { showLogin(false); active = false; lock(false); resolveReady(false); toScan(); };
  }

  // ---------------------------------------------------------- account menu
  function initMenu() {
    const btn = $("#acctBtn"), menu = $("#acctMenu");
    btn.onclick = e => { e.stopPropagation(); menu.hidden = !menu.hidden; btn.setAttribute("aria-expanded", String(!menu.hidden)); };
    document.addEventListener("click", e => { if (!menu.hidden && !e.target.closest("#acctWrap")) { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); } });
    $("#acctScans").onclick = () => { menu.hidden = true; showHistory(); };
    const del = $("#acctDelete");
    del.onclick = async () => { // two taps, like deleting one scan
      if (!del.classList.contains("confirm")) {
        del.classList.add("confirm"); del.textContent = t("Delete account and all scans?");
        setTimeout(() => { del.classList.remove("confirm"); del.textContent = t("Delete my account"); }, 5000);
        return;
      }
      del.disabled = true;
      try {
        await api("/auth/me", { method: "DELETE", timeout: 10000 });
        menu.hidden = true; signedOut();
        try { Object.keys(localStorage).filter(k => /^wg_needs|^xray_needs|^wg_chat_/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (_) {}
        document.dispatchEvent(new CustomEvent("wg:logout"));
        document.dispatchEvent(new CustomEvent("wg:deleted"));
      } catch (e) { del.textContent = t(e.status === 0 ? "Can't reach the WealthGenix server right now." : e.message); }
      finally { del.disabled = false; }
    };
    $("#acctLogout").onclick = async () => {
      menu.hidden = true;
      try { await api("/auth/logout", { method: "POST", timeout: 4000 }); } catch (_) {}
      signedOut();
      document.dispatchEvent(new CustomEvent("wg:logout"));
    };
  }
  function showHistory() {
    document.dispatchEvent(new CustomEvent("wg:history")); // app.js leaves the report screen
    const h = $("#history");
    if (h && !h.hidden) requestAnimationFrame(() => h.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function signedIn() {
    active = true;
    lock(false);
    const u = session.user || {};
    $("#acctWrap").hidden = false;
    $("#acctMobile").textContent = u.masked || "";
    $("#acctName").textContent = u.name || u.masked || "";
    $("#history").hidden = false;
    refresh();
    document.dispatchEvent(new CustomEvent("wg:session", { detail: { on: true } })); // chat.js: chats are saved in the account now
    resolveReady(true);
  }
  function signedOut() {
    active = false;
    session = null; store.set(SESSION_KEY, null);
    document.dispatchEvent(new CustomEvent("wg:session", { detail: { on: false } }));
    scans = [];
    if ($("#acctWrap")) $("#acctWrap").hidden = true;
    if ($("#history")) $("#history").hidden = true;
    if ($("#login")) { $("#loginMobile").value = ""; lock(true); }
  }

  // ---------------------------------------------------------- saved scans list
  const SOURCES = { aa: "MF Central", upload: "Statement upload", manual: "Entered by hand", sample: "Sample investor", family: "Family scan", ewealth: "NJ E-Wealth", other: "Portfolio" };
  const fmtINR = v => (root.XRayEngine ? root.XRayEngine.fmt(Math.round(v || 0)) : Math.round(v || 0).toLocaleString("en-IN"));
  const when = iso => {
    const d = new Date(iso);
    return d.toLocaleString(L ? L.locale() : "en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  };
  const colour = s => (s >= 75 ? "var(--ok)" : s >= 50 ? "var(--warn)" : "var(--bad)");

  async function refresh() {
    const list = $("#historyList");
    if (!list || !active) return;
    if (!scans.length) list.innerHTML = `<div class="history-empty">${esc(t("Loading your saved scans…"))}</div>`;
    try {
      scans = (await api("/scans")).scans || [];
      draw();
    } catch (e) {
      if (!active) return;
      list.innerHTML = `<div class="history-empty">${esc(t(e.status === 0 ? "Can't reach the WealthGenix server right now." : e.message))} <button type="button" class="link-btn" id="historyRetry">${esc(t("Try again"))}</button></div>`;
      $("#historyRetry").onclick = refresh;
    }
  }
  function trend(s) { // points up or down since the same person's scan before this one
    const p = older(s.title, s.id, s.createdAt), d = p && s.score != null && p.score != null ? s.score - p.score : 0;
    return d ? `<span class="si-trend ${d > 0 ? "up" : "down"}">${esc(f(d > 0 ? "scan.up" : "scan.down", { n: Math.abs(d) }))}</span>` : "";
  }
  function draw() {
    const list = $("#historyList");
    if (!scans.length) {
      list.innerHTML = `<div class="history-empty">${esc(t("No saved scans yet. Scan your portfolio once and it will be saved here."))}</div>`;
      return;
    }
    list.innerHTML = scans.map(s => `
      <div class="scan-item" role="button" tabindex="0" data-scan="${esc(s.id)}" aria-label="${esc(f("scan.open", { n: s.title || "" }))}">
        <span class="si-score" style="--c:${colour(s.score)}">${s.score ?? "–"}<small>/100</small></span>
        <span>
          <span class="si-src">${esc(t(SOURCES[s.source] || SOURCES.other))}</span>
          <h3>${esc(s.title || t("My portfolio"))}</h3>
          <span class="si-meta">${trend(s)}<span>₹${fmtINR(s.value)}</span><span>${esc(f("n.holdings", { n: s.holdings || 0 }))}</span><span>${esc(when(s.createdAt))}</span></span>
        </span>
        <button type="button" class="si-del" data-del="${esc(s.id)}" aria-label="${esc(t("Delete this scan"))}" title="${esc(t("Delete this scan"))}">×</button>
      </div>`).join("");
  }
  function initList() {
    const list = $("#historyList");
    const open = el => { if (onOpen && el) onOpen(el.dataset.scan); };
    list.addEventListener("click", async e => {
      const del = e.target.closest("[data-del]");
      if (del) {
        e.stopPropagation();
        if (!del.classList.contains("confirm")) { // two taps: × then "Delete?"
          del.classList.add("confirm"); del.textContent = t("Delete?"); del.title = t("Tap again to delete");
          setTimeout(() => { if (del.isConnected) { del.classList.remove("confirm"); del.textContent = "×"; } }, 3000);
          return;
        }
        try { await api("/scans/" + encodeURIComponent(del.dataset.del), { method: "DELETE" }); } catch (_) {}
        scans = scans.filter(s => s.id !== del.dataset.del); draw();
        return;
      }
      open(e.target.closest("[data-scan]"));
    });
    list.addEventListener("keydown", e => {
      if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-scan]")) { e.preventDefault(); open(e.target); }
    });
  }

  // ---------------------------------------------------------- used by app.js
  /** The saved scan of this exact portfolio, or null (also when offline). */
  async function match(input) {
    if (!active) return null;
    try { return (await api("/scans/match", { method: "POST", body: { input }, timeout: 4000 })).scan || null; } catch (_) { return null; }
  }
  async function save(scan) {
    if (!active) return null;
    try {
      const s = await api("/scans", { method: "POST", body: scan, timeout: 15000 });
      scans = [s, ...scans.filter(x => x.id !== s.id)];
      draw();
      return s;
    } catch (e) { console.warn("[WealthGenix] scan not saved", e); return null; }
  }
  /** The newest saved scan with its input, or null. */
  async function last() {
    if (!active) return null;
    if (!scans.length) try { scans = (await api("/scans", { timeout: 4000 })).scans || []; } catch (_) { return null; }
    return scans.length ? load(scans[0].id) : null;
  }
  /** The full scan of the same person just before this one, or null. */
  const older = (title, id, at) => scans.find(s => s.id !== id && (s.title || "") === (title || "") && (!at || s.createdAt < at));
  async function previous(title, id, at) {
    if (!active) return null;
    if (!scans.length) scans = (await api("/scans", { timeout: 4000 })).scans || [];
    const s = older(title, id, at);
    return s ? load(s.id) : null;
  }
  async function load(id) { return api("/scans/" + encodeURIComponent(id), { timeout: 10000 }); }

  async function boot() {
    if (!$("#login")) { resolveReady(false); return ready; }
    if (root.XRAY_LOGIN === false) { // no OTP can be sent (no SMS gateway): no login, scans are not saved
      session = null; store.set(SESSION_KEY, null);
      lock(false); resolveReady(false);
      return ready;
    }
    initLoginForm(); initMenu(); initList(); initGate();
    if (session && session.token) {
      signedIn(); // from the cache straight away; the server check below confirms it
      try {
        const r = await api("/auth/me", { timeout: 5000 });
        if (session) {
          session.user = r.user; store.set(SESSION_KEY, session);
          $("#acctMobile").textContent = r.user.masked || ""; $("#acctName").textContent = r.user.name || r.user.masked || "";
        }
      } catch (e) {
        if (e.status !== 0) signedOut(); // revoked or expired on the server; offline: stay logged in, the list offers a retry
      }
    } else lock(true); // landing page first; the login opens from "Scan your portfolio"
    return ready;
  }

  root.WGAccount = {
    /** Logged in (also before boot() has checked the cached login with the server). */
    get loggedIn() { return !!session && root.XRAY_LOGIN !== false; },
    request: api, // chat.js: saved chats, /chats
    boot, goScan, ready: () => ready, match, save, load, last, previous, refresh, showHistory,
    get active() { return active; }, get base() { return BASE; }, get user() { return session && session.user; },
    set onOpen(fn) { onOpen = fn; },
  };
})(window);
