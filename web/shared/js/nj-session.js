/* ==========================================================================
   NJ WealthGenix — NJ session (Client and Partner apps)
   Who is logged in comes from the NJ app that opens the page:
     https://<client app>/#token=<sso>     NJ E-Wealth
     https://<partner app>/#token=<sso>    NJ Partner Desk
   or the host posts {type:"nj:session", role, token} into the WebView. The
   token is a short-lived signed SSO token; the server resolves it to one
   client or one partner and scopes every lookup to it. In this demo the
   tokens are fixed strings from GET /api/nj/demo-logins.
   Which role a page has is fixed by its own index.html (<html data-role>) and
   enforced by its server: there is no switch.

   Talking back to the host (NJHost.send)
     Android: WebViewCompat.addWebMessageListener exposes window.NJBridge
     iOS:     WKScriptMessageHandler exposes webkit.messageHandlers.njBridge
     Flutter/React Native webviews: window.flutter_inappwebview / ReactNativeWebView
     Plain browser (demo): a toast says what the app would do.
   ========================================================================== */
(function (root) {
  "use strict";
  const USER = root.XRAY_FLAVOR === "user";
  const q = new URLSearchParams(location.search);
  const hash = new URLSearchParams(location.hash.replace(/^#/, ""));
  const role = document.documentElement.dataset.role; // ewealth | partner

  const tokenKey = r => "wg_token_" + r;
  function getToken(r = role) {
    const t = hash.get("token") || q.get("token");
    if (t) { try { sessionStorage.setItem(tokenKey(r), t); } catch (_) {} return t; }
    try { return sessionStorage.getItem(tokenKey(r)) || ""; } catch (_) { return ""; }
  }
  function setToken(t, r = role) { try { sessionStorage.setItem(tokenKey(r), t); } catch (_) {} }

  // ---------------------------------------------------------------- API
  async function api(path, opts = {}) {
    const r = await fetch(path, {
      ...opts,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + getToken(), ...(opts.headers || {}) },
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || "HTTP " + r.status); e.status = r.status; throw e; }
    return j;
  }
  let demo = null;
  async function demoLogins() {
    if (USER) return null;
    if (!demo) demo = await fetch("api/nj/demo-logins").then(r => (r.ok ? r.json() : null)).catch(() => null);
    return demo;
  }
  const defaultToken = d => (role === "partner" ? d.partners[0].token : (d.ewealth.find(x => /meera/i.test(x.name)) || d.ewealth[0]).token);
  // Make sure there is a session; in the demo, fall back to a default login.
  async function ensureSession() {
    if (!getToken()) {
      const d = await demoLogins();
      if (d) setToken(defaultToken(d));
    }
    if (!getToken()) return null;
    return api("api/nj/me").catch(async e => { // a demo login saved before the demo data changed
      const d = e.status === 401 && await demoLogins();
      if (!d) throw e;
      setToken(defaultToken(d));
      return api("api/nj/me");
    });
  }
  // Q&A over NJ data: the server's AI model answers with the NJ data tools
  // (njdata.py). Returns {reply, tools, mode}. There is no rules-based answer:
  // when the model is missing, fails or takes longer than ASK_LIMIT, this
  // throws (error.server / error.timeout) and the chat says the AI server is
  // not responding.
  const ASK_LIMIT = 90000;
  async function ask({ messages, clientId, chatId, lang, signal }) {
    const ctrl = new AbortController();
    let slow = false;
    const timer = setTimeout(() => { slow = true; ctrl.abort(); }, ASK_LIMIT);
    const onAbort = () => ctrl.abort();
    if (signal) { if (signal.aborted) ctrl.abort(); else signal.addEventListener("abort", onAbort, { once: true }); }
    try {
      const r = await api("api/nj/ask", { method: "POST", signal: ctrl.signal, body: JSON.stringify({ token: getToken(), clientId, chatId, messages, lang }) });
      if (!r || !r.reply || !String(r.reply).trim()) { const e = new Error("empty reply"); e.server = true; throw e; }
      return r;
    } catch (e) {
      if (slow) { const t = new Error("The AI took too long to answer"); t.timeout = true; throw t; }
      if (e.name === "AbortError") throw e;
      e.server = true;
      throw e;
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onAbort);
    }
  }

  // ---------------------------------------------------------------- host bridge
  function toastMsg(msg) { const el = document.getElementById("toast"); if (!el) return; el.textContent = msg; el.classList.add("show"); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove("show"), 3200); }
  const NJHost = {
    get embedded() { return !!(root.NJBridge || (root.webkit && root.webkit.messageHandlers && root.webkit.messageHandlers.njBridge) || root.ReactNativeWebView || root.flutter_inappwebview); },
    // action: "invest" | "switch" | "sip" | "callPartner" | "close"
    send(action, payload = {}) {
      const msg = JSON.stringify({ source: "wealthgenix", action, payload });
      try {
        if (root.NJBridge && root.NJBridge.postMessage) return root.NJBridge.postMessage(msg), true;
        if (root.webkit && root.webkit.messageHandlers && root.webkit.messageHandlers.njBridge) return root.webkit.messageHandlers.njBridge.postMessage(msg), true;
        if (root.ReactNativeWebView) return root.ReactNativeWebView.postMessage(msg), true;
        if (root.flutter_inappwebview) return root.flutter_inappwebview.callHandler("njBridge", msg), true;
      } catch (e) { console.warn("[WealthGenix] host bridge failed", e); }
      const what = { invest: "open the E-Wealth order screen for", switch: "open the E-Wealth switch screen for", sip: "open SIP setup for", callPartner: "call your partner", close: "close WealthGenix" }[action] || action;
      toastMsg(`Demo: inside NJ E-Wealth this would ${what}${payload.scheme ? " " + payload.scheme : ""}.`);
      return false;
    },
  };
  // The host can hand over (or refresh) the session at any time.
  addEventListener("message", e => {
    if (e.origin !== location.origin && !NJHost.embedded) return; // only same origin, or inside the host WebView
    let d = e.data;
    try { if (typeof d === "string") d = JSON.parse(d); } catch (_) { return; }
    if (d && d.type === "nj:session" && d.token && d.role === role) {
      setToken(d.token);
      location.reload();
    }
  });

  // ---------------------------------------------------------------- demo login
  // NJ presentation only: pick which client or partner is "logged in". Real
  // visitors come with the session of the NJ app that opens the page.
  async function mountDemoLogin() {
    const right = document.querySelector(".nav-right"), d = await demoLogins();
    if (!right || !d) return;
    const logins = role === "partner" ? d.partners : d.ewealth;
    if (!getToken()) setToken(defaultToken(d));
    if (logins.length < 2) return; // nobody else to choose
    const cur = getToken(), who = document.createElement("label");
    who.className = "role-sel role-who";
    who.title = "Demo login (mock NJ session)";
    who.innerHTML = `<span>${role === "partner" ? "Partner" : "Logged in"}</span><select id="whoSelect" aria-label="Demo login">${logins.map(x => `<option value="${x.token}"${x.token === cur ? " selected" : ""}>${x.name}</option>`).join("")}</select>`;
    right.insertBefore(who, right.firstChild);
    who.querySelector("select").addEventListener("change", e => { setToken(e.target.value); location.reload(); });
  }

  root.NJRoles = { role, api, ask, ensureSession, demoLogins, getToken, setToken, mountDemoLogin };
  root.NJHost = NJHost;
})(window);
