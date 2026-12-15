/* ==========================================================================
   NJ WealthGenix — Partner desk (role = partner)
   The NJ partner sees their client book (MOCK NJ data API), a portfolio
   summary for each client, and the Partner Copilot: a chat that answers
   questions like "Which asset classes does this client invest in?" by
   calling data tools on the server (njdata.py), never from memory.
   ========================================================================== */
(function (root) {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = n => root.XRayEngine.fmt(n);
  const R = () => root.NJRoles;
  // Calm chart palette (css: --v1..--v6, "Chart palette"): colour follows the asset class.
  const CLASS_COLOR = { Equity: "var(--v2)", Debt: "var(--v1)", Hybrid: "var(--v4)", Gold: "var(--v3)", equity: "var(--v2)", debt: "var(--v1)", cash: "var(--v-muted)", gold: "var(--v3)" };
  const ALERT = {
    sip_stopped: "SIP stopped", risk_mismatch: "Risk mismatch", idle_cash: "Idle cash", outside_assets: "Money outside NJ",
    goal_at_risk: "Goal at risk", high_cost: "High cost", low_score: "Low score",
  };
  const FILTERS = [["all", "All"], ["sip_stopped", "SIP stopped"], ["risk_mismatch", "Risk mismatch"], ["goal_at_risk", "Goal at risk"], ["outside_assets", "Outside NJ"], ["leads", "Leads"]];

  let me = null, clients = [], selected = null, detail = {}, filter = "all", search = "", toast = () => {};
  const chats = {}; // client id (or "book") -> [{role, content}]
  let pending = null, openChat = () => {};

  function greeting() { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; }

  async function init(opts = {}) {
    toast = opts.toast || toast;
    const desk = $("#partnerDesk");
    desk.hidden = false;
    try { me = await R().ensureSession(); } catch (e) { me = null; }
    if (!me || !me.clients) {
      desk.innerHTML = `<div class="glass pd-empty"><h2>Open WealthGenix from NJ Partner Desk</h2><p class="muted">Sign in to NJ Partner Desk and open WealthGenix there to see your client book.</p></div>`;
      return;
    }
    clients = me.clients;
    const p = me.partner, o = me.overview;
    $("#pdHello").textContent = `${greeting()}, ${p.name.split(" ")[0]}`;
    $("#pdMeta").textContent = `${p.firm} · ${p.arn} · EUIN ${p.euin} · ${p.city}`;
    $("#pdAsOf").textContent = `Mock NJ data · as of ${o.asOf}`;
    $("#pdKpis").innerHTML = [
      ["AUM with NJ", "₹" + fmt(o.aumWithNJ)], ["Client money outside NJ", "₹" + fmt(o.outsideNJ)], ["Monthly SIP book", "₹" + fmt(o.sipBookMonthly)],
      ["Clients · leads", `${o.clients} · ${o.leads}`], ["Avg health score", o.avgScore + "/100"],
      ["Need attention", String(clients.filter(c => c.alerts.some(a => ["sip_stopped", "risk_mismatch", "goal_at_risk", "low_score"].includes(a))).length)],
    ].map(([l, v]) => `<div class="kpi"><small>${l}</small><b>${v}</b></div>`).join("");
    $("#pdFilters").innerHTML = FILTERS.map(([k, l]) => `<button type="button" data-f="${k}" class="${k === filter ? "on" : ""}">${l}<i>${count(k)}</i></button>`).join("");
    $("#pdFilters").onclick = e => { const b = e.target.closest("[data-f]"); if (!b) return; filter = b.dataset.f; $("#pdFilters").querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b)); renderList(); };
    $("#pdSearch").oninput = e => { search = e.target.value.toLowerCase(); renderList(); };
    $("#pdList").onclick = e => { const b = e.target.closest("[data-id]"); if (b) select(b.dataset.id); };
    $("#pdBook").onclick = () => select(null);
    initChat();
    renderList();
    const want = new URLSearchParams(location.search).get("client");
    select(want && clients.some(c => c.id === want) ? want : null);
  }
  function count(k) { return k === "all" ? clients.length : k === "leads" ? clients.filter(c => c.relationship === "lead").length : clients.filter(c => c.alerts.includes(k)).length; }

  function renderList() {
    const rows = clients.filter(c => (filter === "all" || (filter === "leads" ? c.relationship === "lead" : c.alerts.includes(filter)))
      && (!search || c.name.toLowerCase().includes(search) || c.city.toLowerCase().includes(search)));
    $("#pdList").innerHTML = rows.map(c => `<button type="button" class="pd-row${c.id === selected ? " on" : ""}" data-id="${c.id}">
        <span class="avatar">${esc(c.avatar)}</span>
        <span class="pd-row-main"><b>${esc(c.name)}</b><small>${esc(c.city)} · ₹${fmt(c.totalValue)}${c.relationship === "lead" ? " · Lead" : ""}</small>
          ${c.alerts.length ? `<span class="pd-tags">${c.alerts.slice(0, 2).map(a => `<em class="t-${a}">${ALERT[a] || a}</em>`).join("")}${c.alerts.length > 2 ? `<em>+${c.alerts.length - 2}</em>` : ""}</span>` : ""}</span>
        <span class="pd-score s-${c.score >= 80 ? "ok" : c.score >= 65 ? "warn" : "bad"}">${c.score}</span>
      </button>`).join("") || `<p class="muted small" style="padding:12px">No clients match.</p>`;
  }

  async function select(id) {
    selected = id;
    renderList();
    $("#pdBook").classList.toggle("on", !id);
    if (!id) { renderBook(); setChat(); return; }
    $("#pdClient").innerHTML = `<p class="muted" style="padding:24px">Loading…</p>`;
    try {
      detail[id] = detail[id] || await R().api("api/nj/clients/" + id);
    } catch (e) { $("#pdClient").innerHTML = `<p class="muted" style="padding:24px">Could not load this client: ${esc(e.message)}</p>`; return; }
    if (selected !== id) return;
    renderClient(detail[id]);
    setChat();
  }

  function renderBook() {
    const o = me.overview;
    const need = clients.filter(c => c.alerts.length).sort((a, b) => b.alerts.length - a.alerts.length).slice(0, 5);
    $("#pdClient").innerHTML = `
      <section class="pd-sec pd-hero-card glass"><div class="pd-c-head"><div><small class="muted">Whole book</small><h3>${clients.length} people · ₹${fmt(o.aumWithNJ + o.outsideNJ)} tracked</h3>
        <p class="muted small">Pick a client on the left to see their portfolio, or ask the copilot about the whole book.</p></div></div></section>
      <section class="pd-sec glass"><h4>Who needs a call this week</h4>
      <ul class="pd-calls">${need.map(c => `<li><button type="button" data-open="${c.id}"><span class="avatar">${esc(c.avatar)}</span><span class="pd-call-main"><b>${esc(c.name)}</b><span class="pd-tags">${c.alerts.map(a => `<em class="t-${a}">${ALERT[a] || a}</em>`).join("")}</span></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button></li>`).join("")}</ul></section>`;
    $("#pdClient").onclick = e => { const b = e.target.closest("[data-open]"); if (b) select(b.dataset.open); };
  }

  function bar(items, key) {
    return `<div class="pd-bar">${items.filter(x => x.share > 0).map(x => `<i style="width:${x.share}%;background:${CLASS_COLOR[x[key]] || "#888"}" title="${esc(x[key])} ${x.share}%"></i>`).join("")}</div>`;
  }
  function renderClient(c) {
    const p = c.profile, s = c.summary, x = c.xray, g = x.goal || {};
    const look = Object.entries(s.underlying).map(([k, v]) => ({ k, ...v })).filter(v => v.share > 0);
    const sev = { high: "bad", medium: "warn", low: "", good: "ok" };
    $("#pdClient").onclick = null;
    $("#pdClient").innerHTML = `
      <section class="pd-sec pd-hero-card glass">
        <div class="pd-c-head">
          <span class="avatar lg">${esc(p.avatar)}</span>
          <div class="pd-c-id"><h3>${esc(p.name)}, ${p.age}</h3><small class="muted">${esc(p.city)} · ${c.relationship === "lead" ? "Lead: " + esc(c.leadSource) : "Client since " + esc(p.clientSince)} · PAN ${esc(p.panMasked)}</small>
            <div class="pd-chips"><span>Risk profile: ${esc(p.riskProfile)}</span><span>${esc(p.goal.name)}: ₹${fmt(p.goal.amount)} in ${p.goal.years} yrs</span>${p.swpMonthly ? `<span>SWP ₹${fmt(p.swpMonthly)}/mo</span>` : ""}</div></div>
          <div class="pd-ring s-${x.score >= 80 ? "ok" : x.score >= 65 ? "warn" : "bad"}"><b>${x.score}</b><small>${esc(x.grade)}</small></div>
        </div>
        <div class="pd-mini">
          <div><small>Portfolio</small><b>₹${fmt(s.totalValue)}</b></div>
          <div><small>Gain</small><b class="${s.totalValue >= s.invested ? "pos" : "neg"}">₹${fmt(s.totalValue - s.invested)}</b></div>
          <div><small>With NJ</small><b>₹${fmt(s.njValue)}</b></div>
          <div><small>Outside NJ</small><b>₹${fmt(s.outsideValue)}</b></div>
          <div><small>Active SIPs</small><b>₹${fmt(s.sipMonthly)}/mo</b></div>
        </div>
      </section>
      <section class="pd-sec glass"><h4>Needs attention</h4>
        ${c.alerts.length ? `<ul class="pd-alerts">${c.alerts.map(a => `<li class="${sev[a.severity] || ""}"><b>${esc(a.title)}</b><span>${esc(a.detail)}</span></li>`).join("")}</ul>` : `<p class="pd-ok">No alerts. Portfolio in line with the profile.</p>`}
      </section>
      <div class="pd-two">
        <section class="pd-sec glass"><h4>Asset classes</h4>
          ${bar(s.assetClasses, "assetClass")}
          <ul class="pd-legend">${s.assetClasses.map(a => `<li><i style="background:${CLASS_COLOR[a.assetClass]}"></i><b>${esc(a.assetClass)} ${a.share}%</b> ₹${fmt(a.value)} <small>${esc(a.products.join(", "))}</small></li>`).join("")}</ul>
          <p class="muted small">Look-through: ${look.map(v => `${v.k} ${v.share}%`).join(" · ")}</p></section>
        <section class="pd-sec glass"><h4>Goal</h4><div class="goal-bar"><i style="width:${Math.min(100, g.progress || 0)}%"></i><span>${g.progress ?? "–"}%</span></div>
          <p class="muted small">${g.shortfall ? `Short by ₹${fmt(g.shortfall)}; about ₹${fmt(g.extraSipNeeded)}/month more SIP closes it.` : "On track at current SIPs."}</p></section>
      </div>
      <section class="pd-sec glass"><h4>Holdings</h4>
        <div class="pd-table-wrap"><table class="pd-table"><thead><tr><th>Holding</th><th>Category</th><th>Value</th><th>Gain</th><th>Held</th></tr></thead><tbody>
          ${c.holdings.map(h => `<tr><td>${esc(h.name)}${h.sip ? `<small>SIP ₹${fmt(h.sip.amount)} · ${esc(h.sip.status)}</small>` : ""}</td><td>${esc(h.category)}${h.risk ? `<small>${esc(h.risk)} risk</small>` : ""}</td><td>₹${fmt(h.value)}</td><td class="${h.gain >= 0 ? "pos" : "neg"}">${h.gain >= 0 ? "+" : ""}${h.gainPct}%</td><td>${h.source === "nj" ? `<em class="in">NJ</em>` : `<em class="out">Outside</em>`}</td></tr>`).join("")}
        </tbody></table></div></section>
      <section class="pd-sec glass"><h4>Top actions from the scan</h4><ol class="pd-actions">${x.actions.slice(0, 3).map(a => `<li><b>${esc(a.title)}</b><span>${esc(a.detail)}</span></li>`).join("")}</ol></section>`;
  }

  // ---------------------------------------------------------------- copilot
  function chipsFor(c) {
    if (!c) return ["How is my book doing?", "Show my book as a chart", "Which clients have stopped SIPs?", "Who has money outside NJ?", "Whose portfolio is riskier than their risk profile?"];
    const n = c.name.split(" ")[0];
    return [`Which asset classes does ${n} invest in?`, `Show ${n}'s portfolio as a chart`, "Give me talking points for my call", `Is ${n}'s portfolio within the risk profile?`, "Show the SIPs", "Is the goal on track?"];
  }
  function initChat() {
    $("#pdChatForm").addEventListener("submit", e => { e.preventDefault(); const v = $("#pdChatInput").value.trim(); if (v) { $("#pdChatInput").value = ""; ask(v); } });
    $("#pdChips").onclick = e => { const b = e.target.closest("button"); if (b) ask(b.textContent); };
    $("#pdChatClear").onclick = () => { if (pending) pending.abort(); chats[selected || "book"] = []; setChat(); };
    $("#pdStop").onclick = () => { if (pending) pending.abort(); };
    // The copilot is a side panel: one floating button opens it, Close or Esc hides it.
    const open = on => {
      document.body.classList.toggle("pd-chat-open", on);
      $("#pdCopilotBtn").setAttribute("aria-expanded", String(on));
      if (on) setTimeout(() => $("#pdChatInput").focus({ preventScroll: true }), 300);
    };
    $("#pdCopilotBtn").onclick = () => open(!document.body.classList.contains("pd-chat-open"));
    $("#pdChatClose").onclick = () => open(false);
    document.addEventListener("keydown", e => { if (e.key === "Escape" && document.body.classList.contains("pd-chat-open")) open(false); });
    openChat = open;
  }
  function setChat() {
    const c = clients.find(x => x.id === selected);
    $("#pdChatWho").textContent = c ? `About ${c.name}` : "About your whole book";
    $("#pdChatInput").placeholder = c ? `Ask about ${c.name.split(" ")[0]}'s portfolio…` : "Ask about your clients…";
    const log = $("#pdChatLog");
    log.innerHTML = "";
    const hist = chats[selected || "book"] || [];
    if (!hist.length) addMsg("bot", c ? `Ask me anything about ${c.name.split(" ")[0]}'s portfolio. I answer only from NJ's data for this client, and show which lookups I used.` : "Ask me about your client book: stopped SIPs, risk mismatches, money outside NJ, goals at risk.");
    hist.forEach(m => addMsg(m.role === "user" ? "me" : "bot", m.content, m.tools, m.mode, m.html));
    $("#pdChips").innerHTML = chipsFor(c).map(x => `<button type="button">${esc(x)}</button>`).join("");
  }
  const TOOL_LABEL = { book_overview: "book overview", list_clients: "client list", get_client_profile: "profile", get_asset_allocation: "asset allocation", get_holdings: "holdings", get_sips: "SIPs", get_transactions: "transactions", get_xray: "scan", get_goal_progress: "goal", get_alerts: "alerts", web_search: "web search", fetch_page: "web page" };
  function addMsg(who, text, tools, mode, html) {
    const d = document.createElement("div");
    d.className = "msg " + who;
    if (who === "bot" && root.XRayMarkdown) root.XRayMarkdown.render(d, text);
    else { d.textContent = text; if (window.XRayLinkify) window.XRayLinkify(d); }
    if (html) { d.classList.add("has-chart"); d.insertAdjacentHTML("beforeend", html); } // built here from NJ data, values escaped
    if (tools && tools.length) {
      const t = document.createElement("div");
      t.className = "pd-trace";
      t.textContent = "Looked up: " + [...new Set(tools.map(x => TOOL_LABEL[x.name] || x.name))].join(", ") + (mode ? ` · ${mode === "offline" ? "rules engine" : mode === "live-tools" ? "AI + tools" : "AI + data"}` : "");
      d.appendChild(t);
    }
    $("#pdChatLog").appendChild(d);
    $("#pdChatLog").scrollTop = $("#pdChatLog").scrollHeight;
    return d;
  }
  // The copilot's answer for the latest question: grounded NJ data first; a
  // question that is not about the data (e.g. "top 10 funds", "what is an
  // ELSS", another country) gets the general WealthGenix answer.
  async function answer(messages, clientId, signal) {
    const lang = root.I18N ? root.I18N.lang : "en";
    const q = messages[messages.length - 1].content;
    const AI0 = root.XRayAI;
    // "Top funds" rankings come from live AMFI data, and another country's
    // market from the general chat, with or without a model (same routing as
    // the E-Wealth chat). Questions about a client's own funds stay on NJ data.
    if ((AI0.rankIntent(messages) && !/\b(his|her|their|client'?s?|my clients?)\b/i.test(q)) || AI0.marketOf(q) !== "India"
      || (AI0.isAum(q) && !/\b(his|her|their|client'?s?|my clients?|book)\b/i.test(q)))
      return { content: await AI0.chat(null, messages, lang), tools: [], mode: "general" };
    if (CHART_RX.test(q)) { const ch = chartReply(clientId); if (ch) return ch; }
    const r = await R().ask({ messages, clientId, lang, signal });
    if (r.reply) return { content: r.reply, tools: r.tools, mode: r.mode };
    const AI = root.XRayAI;
    // A partner never gets the investor's "run a free scan" fallback: without a
    // live model, a question with no general topic gets the copilot's own help.
    const topic = AI.generalTopic(q);
    const general = (AI.rankIntent(messages) || AI.marketOf(q) !== "India" || /\b(what|how|why|explain|which|when|should|can|is|are|does)\b/i.test(q))
      && (AI.status.live || !["default", "review", "hi"].includes(topic));
    return { content: general ? await AI.chat(null, messages, lang) : r.help, tools: [], mode: general ? "general" : null };
  }

  // "Show me a chart / graph of ..." draws charts from the same NJ data the
  // desk shows (no model needed, nothing leaves the server).
  const CHART_RX = /\b(chart|charts|graph|graphs|plot|visual|visuali[sz]e|image|picture|diagram|pie)\b|ग्राफ|चार्ट|ગ્રાફ|ચાર્ટ/i;
  function hbars(rows, max, color) {
    return `<div class="mc-bars">${rows.map(r => `<div class="mc-row" title="${esc(r.label)}: ${esc(r.value)}"><span class="mc-nm">${esc(r.label)}</span><span class="mc-track"><i style="width:${Math.max(1, r.n / max * 100)}%;background:${r.color || color}"></i></span><b>${esc(r.value)}</b></div>`).join("")}</div>`;
  }
  function chartReply(clientId) {
    if (clientId) {
      const c = detail[clientId];
      if (!c) return null;
      const s = c.summary, g = c.xray.goal || {}, n = c.profile.name.split(" ")[0];
      const hs = c.holdings.slice().sort((a, b) => b.value - a.value);
      const hmax = Math.max(1, ...hs.map(h => h.value));
      const html = `<div class="msg-chart"><h5>Asset classes</h5>${bar(s.assetClasses, "assetClass")}
          <ul class="mc-legend">${s.assetClasses.filter(a => a.share > 0).map(a => `<li><i style="background:${CLASS_COLOR[a.assetClass] || "var(--v-muted)"}"></i>${esc(a.assetClass)} <b>${a.share}%</b></li>`).join("")}</ul></div>
        <div class="msg-chart"><h5>Holdings by value</h5>${hbars(hs.map(h => ({ label: h.name, n: h.value, value: "₹" + fmt(h.value), color: h.source === "nj" ? "var(--v1)" : "var(--v-muted)" })), hmax)}
          <ul class="mc-legend"><li><i style="background:var(--v1)"></i>With NJ</li><li><i style="background:var(--v-muted)"></i>Outside NJ</li></ul></div>
        ${g.progress != null ? `<div class="msg-chart"><h5>Goal: ${esc(c.profile.goal.name)}</h5>${hbars([{ label: "Reached", n: Math.min(100, g.progress), value: g.progress + "%" }], 100, "var(--v1)")}</div>` : ""}`;
      return { content: `Here are ${n}'s charts from NJ's records: asset classes, holdings by value and goal progress.`, html, tools: [{ name: "get_asset_allocation" }, { name: "get_holdings" }, { name: "get_goal_progress" }], mode: "offline" };
    }
    if (!clients.length) return null;
    const cs = clients.slice().sort((a, b) => b.totalValue - a.totalValue);
    const vmax = Math.max(1, ...cs.map(c => c.totalValue));
    const html = `<div class="msg-chart"><h5>Clients by portfolio value</h5>${hbars(cs.map(c => ({ label: c.name, n: c.totalValue, value: "₹" + fmt(c.totalValue) })), vmax, "var(--v2)")}</div>
      <div class="msg-chart"><h5>Wealth Health Score</h5>${hbars(cs.slice().sort((a, b) => a.score - b.score).map(c => ({ label: c.name, n: c.score, value: String(c.score), color: c.score >= 80 ? "var(--v1)" : c.score >= 65 ? "var(--v3)" : "var(--c-bad)" })), 100)}
        <ul class="mc-legend"><li><i style="background:var(--v1)"></i>80+</li><li><i style="background:var(--v3)"></i>65 to 79</li><li><i style="background:var(--c-bad)"></i>Below 65</li></ul></div>`;
    return { content: "Here is your book in charts, from NJ's records: clients by portfolio value, and their Wealth Health Scores.", html, tools: [{ name: "book_overview" }], mode: "offline" };
  }

  async function ask(q) {
    openChat(true);
    if (pending) pending.abort();
    const key = selected || "book";
    const hist = chats[key] = chats[key] || [];
    if (!hist.length) $("#pdChatLog").innerHTML = "";
    hist.push({ role: "user", content: q });
    addMsg("me", q);
    const wait = addMsg("bot wait", "Looking it up…");
    const ctrl = pending = new AbortController();
    $("#pdStop").hidden = false;
    const messages = hist.map(m => ({ role: m.role, content: m.content })).slice(-10);
    let out = null;
    try {
      out = await answer(messages, selected, ctrl.signal);
    } catch (e) {
      if (e.name === "AbortError") { wait.remove(); hist.pop(); pending = null; $("#pdStop").hidden = true; return; }
      out = { content: "Sorry, I couldn't reach the NJ data service. Try again in a moment.", tools: [] };
    }
    if (pending !== ctrl) return;
    pending = null; $("#pdStop").hidden = true;
    wait.remove();
    hist.push({ role: "assistant", ...out });
    if (selected === key || (key === "book" && !selected)) addMsg("bot", out.content, out.tools, out.mode, out.html);
  }

  root.PartnerDesk = { init, select, ask, answer };
})(window);
