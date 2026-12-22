/* ==========================================================================
   NJ WealthGenix — roles
     general  the public scan (any investor; upload / MF Central / manual entry)
     ewealth  WealthGenix embedded inside NJ E-Wealth for a logged-in NJ client:
              their NJ holdings come straight from NJ (mock API), no upload
     partner  the NJ partner desk: client book, per-client summary and a
              copilot that answers from the client's data through tools

   How the role is chosen
     ?role=general|ewealth|partner   (the host app opens this URL)
     For now there is also a dropdown in the nav to switch (demo only).

   How the session reaches the page (production design, mocked here)
     The host app opens  https://<wealthgenix>/?role=ewealth#token=<sso>
     or posts {type:"nj:session", role, token} into the WebView. The token is
     a short-lived signed SSO token; the server resolves it to one client or
     one partner and scopes every lookup to it. In this demo the tokens are
     fixed strings from GET /api/nj/demo-logins.

   Talking back to the host (NJHost.send)
     Android: WebViewCompat.addWebMessageListener exposes window.NJBridge
     iOS:     WKScriptMessageHandler exposes webkit.messageHandlers.njBridge
     Flutter/React Native webviews: window.flutter_inappwebview / ReactNativeWebView
     Plain browser (demo): a toast says what the app would do.
   ========================================================================== */
(function (root) {
  "use strict";
  const ROLES = [
    { id: "general", label: "General" },
    { id: "ewealth", label: "E-Wealth client" },
    { id: "partner", label: "Partner" },
  ];
  const USER = root.XRAY_FLAVOR === "user";
  const q = new URLSearchParams(location.search);
  const hash = new URLSearchParams(location.hash.replace(/^#/, ""));
  let stored = null;
  try { stored = localStorage.getItem("wg_role"); } catch (_) {}
  let role = q.get("role") || (USER ? null : stored) || "general";
  if (!ROLES.some(r => r.id === role)) role = "general";
  document.documentElement.setAttribute("data-role", role);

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
      headers: { "Content-Type": "application/json", "X-NJ-Role": role, Authorization: "Bearer " + getToken(), ...(opts.headers || {}) },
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
    if (role === "general") return null;
    if (!getToken()) {
      const d = await demoLogins();
      if (d) setToken(defaultToken(d));
    }
    return getToken() ? api("api/nj/me") : null;
  }
  // Q&A over NJ data: the server's AI model answers with the NJ data tools
  // (njdata.py). Returns {reply, tools, mode}. There is no rules-based answer:
  // when the model is missing, fails or takes longer than ASK_LIMIT, this
  // throws (error.server / error.timeout) and the chat says the AI server is
  // not responding.
  const ASK_LIMIT = 90000;
  async function ask({ messages, clientId, lang, signal }) {
    const ctrl = new AbortController();
    let slow = false;
    const timer = setTimeout(() => { slow = true; ctrl.abort(); }, ASK_LIMIT);
    const onAbort = () => ctrl.abort();
    if (signal) { if (signal.aborted) ctrl.abort(); else signal.addEventListener("abort", onAbort, { once: true }); }
    try {
      const r = await api("api/nj/ask", { method: "POST", signal: ctrl.signal, body: JSON.stringify({ role, token: getToken(), clientId, messages, lang }) });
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
    if (d && d.type === "nj:session" && d.token && (d.role === "ewealth" || d.role === "partner")) {
      setToken(d.token, d.role);
      if (d.role !== role) switchRole(d.role); else location.reload();
    }
  });

  // ---------------------------------------------------------------- switcher
  function switchRole(r) {
    try { localStorage.setItem("wg_role", r); } catch (_) {}
    const u = new URL(location.href);
    u.searchParams.set("role", r);
    ["sample", "autorun", "token"].forEach(k => u.searchParams.delete(k));
    u.hash = "";
    location.href = u.toString();
  }
  async function mountSwitcher() {
    const right = document.querySelector(".nav-right");
    if (!right || USER) return; // a demo switch: real visitors get their role from the NJ app that opens the page
    const wrap = document.createElement("div");
    wrap.className = "role-wrap";
    wrap.innerHTML = `<label class="role-sel" title="Who is using WealthGenix (demo switch)"><span>View as</span>
      <select id="roleSelect" aria-label="View as">${ROLES.map(r => `<option value="${r.id}"${r.id === role ? " selected" : ""}>${r.label}</option>`).join("")}</select></label>`;
    right.insertBefore(wrap, right.firstChild);
    wrap.querySelector("select").addEventListener("change", e => switchRole(e.target.value));
    // Demo: pick which E-Wealth client / partner is "logged in".
    const d = role !== "general" && await demoLogins();
    if (!d) return;
    const list = role === "partner" ? d.partners : d.ewealth;
    if (!getToken()) setToken(defaultToken(d));
    const cur = getToken();
    const who = document.createElement("label");
    who.className = "role-sel role-who";
    who.title = "Demo login (mock NJ session)";
    who.innerHTML = `<span>${role === "partner" ? "Partner" : "Logged in"}</span><select id="whoSelect" aria-label="Demo login">${list.map(x => `<option value="${x.token}"${x.token === cur ? " selected" : ""}>${x.name}</option>`).join("")}</select>`;
    wrap.appendChild(who);
    who.querySelector("select").addEventListener("change", e => { setToken(e.target.value); location.reload(); });
  }

  // ---------------------------------------------------------------- E-Wealth chat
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
          const r = await root.NJRoles.ask({ messages, lang, signal: opts.signal });
          await local(r.reply, onToken, opts.signal);
          return r.reply;
        },
      },
    });
  }

  root.NJRoles = { role, ROLES, api, ask, ensureSession, demoLogins, getToken, setToken, switchRole, mountSwitcher, ewealthAI, isUser: USER };
  root.NJHost = NJHost;
})(window);
