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
  const M = () => root.Mascot; // the robot mascot (js/mascot.js), shared with the General and E-Wealth chats
  // Calm chart palette (css: --v1..--v6, "Chart palette"): colour follows the asset class.
  const CLASS_COLOR = { Equity: "var(--v2)", Debt: "var(--v1)", Hybrid: "var(--v4)", Gold: "var(--v3)", equity: "var(--v2)", debt: "var(--v1)", cash: "var(--v-muted)", gold: "var(--v3)" };
  const ALERT = {
    sip_stopped: "SIP stopped", risk_mismatch: "Risk mismatch", idle_cash: "Idle cash", outside_assets: "Money outside NJ",
    goal_at_risk: "Goal at risk", high_cost: "High cost", low_score: "Low score",
  };
  const FILTERS = [["all", "All"], ["sip_stopped", "SIP stopped"], ["risk_mismatch", "Risk mismatch"], ["goal_at_risk", "Goal at risk"], ["outside_assets", "Outside NJ"], ["leads", "Leads"]];

  let me = null, clients = [], selected = null, detail = {}, filter = "all", search = "", toast = () => {};
  // The copilot's chats (shared/js/chats.js): one set per client and one for the
  // whole book. Another client shows another set, and no chat ever moves.
  let C = null, openChat = () => {};
  const front = c => C.active === c; // the chat on screen: only it moves the robot and is read out
  const nameOf = id => (clients.find(x => x.id === id) || {}).name || "";

  function greeting() { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; }

  async function init(opts = {}) {
    toast = opts.toast || toast;
    const desk = $("#partnerDesk");
    desk.hidden = false;
    try { me = await R().ensureSession(); } catch (e) { me = null; }
    if (!me || !me.clients) {
      if (M()) M().setHidden("pd-nodesk", true);
      desk.innerHTML = `<div class="glass pd-empty"><h2>Open WealthGenix from NJ Partner Desk</h2><p class="muted">Sign in to NJ Partner Desk and open WealthGenix there to see your client book.</p></div>`;
      return;
    }
    clients = me.clients;
    const p = me.partner, o = me.overview;
    $("#pdHello").textContent = `${greeting()}, ${p.name.split(" ")[0]}`;
    $("#pdMeta").textContent = [p.firm, p.arn, p.euin && `EUIN ${p.euin}`, p.city].filter(Boolean).join(" · ") || ["NJ partner", ((window.XRAY_CONFIG.partners.find(x => x.name === p.name) || {}).phone || "").replace(/^\+91(\d{5})(\d{5})$/, "+91 $1 $2")].filter(Boolean).join(" · ");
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
    } catch (e) { console.warn("[WealthGenix] client not loaded", e); $("#pdClient").innerHTML = `<p class="muted" style="padding:24px">Could not load this client. Please try again in a moment.</p>`; return; }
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
    $("#pdStop").onclick = () => { if (root.XRayVoice) root.XRayVoice.stop("partner"); stopReply(C.active); };
    C = new root.WGChats.Chats({
      name: "partner", panel: $("#pdChat"), log: $("#pdChatLog"), newBtn: $("#pdChatNew"), historyBtn: $("#pdChatHistory"),
      backend: () => root.WGChats.server("nj", (method, path, body) => R().api("api/nj/chats" + path, { method, ...(body ? { body: JSON.stringify(body) } : {}) })),
      greet: c => addMsg(c, "bot", c.scope ? `Ask me anything about ${nameOf(c.scope).split(" ")[0]}'s portfolio. I answer only from NJ's data for this client, and show which lookups I used.` : "Ask me about your client book: stopped SIPs, risk mismatches, money outside NJ, goals at risk."),
      draw(c, m, before, after) {
        addMsg(c, m.role === "user" ? "me" : "bot", m.content, m.tools, m.mode, m.chart && { ...m.chart, lang: m.lang });
        if (m.role === "user" && (!after || after.re !== m.id)) addMsg(c, "bot err", "This question was not answered.");
      },
      left: () => { if (root.XRayVoice) root.XRayVoice.stop("partner"); },
      stop: stopReply,
      shown(c, changed) { sync(); if (changed) mood(c.run ? "thinking" : "idle"); },
      ready: c => { if (c.scope !== (selected || "")) toast(c.scope ? `New answer in your chat about ${nameOf(c.scope)}` : "New answer in your chat about the whole book"); },
      scopeName: id => (id ? `Chats about ${nameOf(id)}` : "Chats about your whole book"),
    });
    // Voice bot: a mic in the copilot form; spoken questions go through ask().
    if (root.XRayLimit) root.XRayLimit.attach($("#pdChatInput"), $("#pdChatForm"));
    if (root.XRayVoice) root.XRayVoice.attach({ id: "partner", form: $("#pdChatForm"), input: $("#pdChatInput"), before: $("#pdStop"), ask: q => ask(q, { voice: true }), stop: () => stopReply(C.active), mascot: M });
    // The copilot is a side panel. Its one entry point is the floating robot
    // mascot (the same one as the General chat); Close or Esc hides the panel
    // and the robot comes back.
    const mascot = M();
    if (mascot) {
      const b = mascot.button;
      if (b) { b.setAttribute("aria-label", "Open Partner Copilot"); b.title = "Ask Partner Copilot"; b.setAttribute("aria-controls", "pdChat"); b.setAttribute("aria-expanded", "false"); }
      const t = document.getElementById("mascotBubbleText"); if (t) t.textContent = "Ask me about your clients!";
      const av = $("#pdChatBot"); av.appendChild(mascot.create("robot-avatar"));
      av.onclick = () => mascot.poke();
      $("#pdChatInput").addEventListener("input", () => mascot.listen());
    }
    const open = on => {
      const was = document.body.classList.contains("pd-chat-open");
      document.body.classList.toggle("pd-chat-open", on);
      if (mascot) {
        mascot.setHidden("pd-chat", on);
        if (mascot.button) mascot.button.setAttribute("aria-expanded", String(on));
        if (!on && was) mascot.focus();
      }
      if (on) setTimeout(() => $("#pdChatInput").focus({ preventScroll: true }), 300);
    };
    $("#pdChatClose").onclick = () => { if (root.XRayVoice) root.XRayVoice.stop("partner"); open(false); };
    document.addEventListener("keydown", e => { if (e.key === "Escape" && document.body.classList.contains("pd-chat-open") && !C.closeHistory()) open(false); });
    openChat = open;
  }
  function setChat() {
    const c = clients.find(x => x.id === selected);
    $("#pdChatWho").textContent = c ? `About ${c.name}` : "About your whole book";
    $("#pdChatInput").placeholder = c ? `Ask about ${c.name.split(" ")[0]}'s portfolio…` : "Ask about your clients…";
    C.scope(selected || "");
    $("#pdChips").innerHTML = chipsFor(c).map(x => `<button type="button">${esc(x)}</button>`).join("");
  }
  function sync() {
    const run = !!(C.active && C.active.run);
    $("#pdStop").hidden = !run; $("#pdChat").classList.toggle("is-busy", run);
  }
  const TOOL_LABEL = { book_overview: "book overview", list_clients: "client list", get_client_profile: "profile", get_asset_allocation: "asset allocation", get_holdings: "holdings", get_sips: "SIPs", get_transactions: "transactions", get_xray: "scan", get_goal_progress: "goal", get_alerts: "alerts", web_search: "web search", fetch_page: "web page", rank_funds: "fund ranking", fund_returns: "fund returns", sip_calculator: "SIP calculator", get_my_scan: "scan" };
  function addMsg(c, who, text, tools, mode, chart) {
    const d = document.createElement("div");
    d.className = "msg " + who;
    if (who === "bot" && root.XRayMarkdown) root.XRayMarkdown.render(d, text);
    else { d.textContent = text; if (window.XRayLinkify) window.XRayLinkify(d); }
    if (tools && tools.length) {
      const t = document.createElement("div");
      t.className = "pd-trace";
      const names = [...new Set(tools.map(x => TOOL_LABEL[x.name]).filter(Boolean))].join(", ");
      t.textContent = (names ? "Looked up: " + names : "") + (mode ? `${names ? " · " : ""}${mode === "live-tools" ? "AI + tools" : "AI + data"}` : "");
      d.appendChild(t);
    }
    c.log.appendChild(d);
    if (chart && root.XRayCharts) {
      // Charts are drawn once the bubble is in the page (they size to its width).
      root.XRayCharts.render(d, chart, chart.lang || (root.I18N ? root.I18N.lang : "en"));
      if (chart.menu && chart.menu.length) {
        const row = document.createElement("div");
        row.className = "msg-actions cc-menu";
        chart.menu.forEach(x => { const b = document.createElement("button"); b.type = "button"; b.className = "cc-ask"; b.textContent = x; b.onclick = () => ask(x); row.appendChild(b); });
        c.log.appendChild(row);
      }
    }
    c.log.scrollTop = c.log.scrollHeight;
    return d;
  }
  // The copilot's answer for the latest question: grounded NJ data first; a
  // question that is not about the data (e.g. "top 10 funds", "what is an
  // ELSS", another country) gets the general WealthGenix answer.
  // chat: the copilot's chat. The server reads its earlier turns from the saved
  // chat (chatId) and refuses to mix in another client's.
  async function answer(messages, clientId, signal, chat = {}) {
    const lang = chat.lang || (root.I18N ? root.I18N.lang : "en");
    const q = messages[messages.length - 1].content;
    const AI0 = root.XRayAI;
    // "Show X's portfolio as a chart", "pie of money outside NJ for my book"...:
    // the app draws the chart from the same NJ data the desk shows
    // (js/chatcharts.js), and the AI model writes the answer from its figures.
    const CC = root.XRayCharts;
    // A chart of one client asked from the book view ("Riya's funds as a bar graph"): draw it for
    // that client, not the book (the book has no fund-level data, so no chart was drawn).
    const named = !clientId && clients.find(c => new RegExp("\\b" + c.name.split(" ")[0] + "\\b", "i").test(q));
    const chartClient = clientId || (named && CC && CC.detect(q, { book: false }) ? named.id : null);
    const cname = chartClient ? (detail[chartClient] ? detail[chartClient].profile.name : (clients.find(c => c.id === chartClient) || {}).name) : null;
    const who = cname ? cname.split(" ")[0].replace(/[^\w]/g, "") : null;
    const creq = CC && CC.detect(q, { last: chat.lastChart, book: !chartClient, who });
    let chart = null, send = messages;
    if (creq) {
      try {
        const res = await CC.answer(creq, {
          lang, mode: "partner", client: chartClient ? (detail[chartClient] = detail[chartClient] || await R().api("api/nj/clients/" + chartClient)) : null,
          book: chartClient ? null : { clients, overview: me && me.overview },
          fetchJSON: url => AI0.timedFetch(url, {}, 20000).then(r => (r.ok ? r.json() : null)),
          growth: root.XRayData && root.XRayData.growth ? h => root.XRayData.growth(h || []) : null,
        });
        chat.lastChart = { ...creq, metric: res.metric && res.metric !== "overview" ? res.metric : creq.metric };
        if (res.charts.length) { chart = { ...res, menu: [] }; send = [...messages.slice(0, -1), { role: "user", content: q + CC.modelNote(res) }]; }
      } catch (e) { console.warn("[WealthGenix] chart data failed", e); }
    }
    const withChart = (content, out) => ({ ...out, content, ...(chart ? { chart, modelText: content + "\n" + CC.figures(chart) } : {}) });
    // Another country's market: the general model chat (the NJ data is about India).
    if (AI0.marketOf(q) !== "India") return withChart(await AI0.chat(null, send, lang, { signal }), { tools: [], mode: "general" });
    // Everything else: the AI model with the NJ data, AMFI ranking and web
    // search tools. No built-in answer: a failure throws and shows an error.
    const r = await R().ask({ messages: send, clientId, chatId: chat.id, lang, signal });
    return withChart(r.reply, { tools: r.tools, mode: r.mode });
  }

  // Thinking card, same look as the General chat (css .think-*): the robot in
  // its orbit, steps that fit the question and tick off, and a shimmer where
  // the answer will appear. Steps are paced by time and never claim lookups
  // that this question does not make.
  function thinkingSteps(q, clientId, lastChart) {
    const c = clients.find(x => x.id === clientId), n = c ? c.name.split(" ")[0] + "'s" : "your clients'";
    const CC = root.XRayCharts;
    if (CC && CC.detect(q, { last: lastChart, book: !clientId })) return ["Understanding your question…", c ? `Reading ${n} holdings…` : "Reading your client book…", "Drawing your chart…"];
    const steps = ["Understanding your question…", c ? `Opening ${n} NJ records…` : "Opening your client book…"];
    if (/\bsips?\b/i.test(q)) steps.push("Checking SIPs…");
    else if (/risk/i.test(q)) steps.push("Comparing with risk profiles…");
    else if (/outside|consolidat/i.test(q)) steps.push("Finding money outside NJ…");
    else if (/goal/i.test(q)) steps.push("Projecting goals…");
    else if (/talking points|call/i.test(q)) steps.push("Picking talking points…");
    else steps.push(c ? "Reading holdings…" : "Checking alerts…");
    steps.push("Writing your answer…");
    return steps;
  }
  const STEP_AT = [0, 600, 1600, 3000, 5000];
  function thinking(chat, q) {
    const d = document.createElement("div");
    d.className = "msg bot wait think";
    d.setAttribute("role", "status");
    d.setAttribute("aria-label", "Partner Copilot is thinking…");
    const orb = M() ? `<span class="think-orb"></span>` : "";
    d.innerHTML = `<div class="think-head">${orb}<b class="think-title">Partner Copilot is thinking…</b></div><ol class="think-steps"></ol><div class="think-skel" aria-hidden="true"><i></i><i></i><i></i></div><small class="think-hint" hidden>Taking a little longer than usual. Hang on…</small>`;
    if (M()) $(".think-orb", d).appendChild(M().create("robot-mini"));
    const list = $(".think-steps", d), log = chat.log, timers = [];
    const keep = () => (root.ChatUI && root.ChatUI.keepInView ? root.ChatUI.keepInView(log, d) : (log.scrollTop = log.scrollHeight));
    const tick = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle class="ring" cx="8" cy="8" r="6.5"/><path class="chk" d="M4.6 8.3l2.2 2.2 4.6-4.8"/></svg>';
    thinkingSteps(q, chat.scope, chat.lastChart).forEach((s, i) => timers.push(setTimeout(() => {
      if (!d.isConnected) return;
      const prev = list.lastElementChild; if (prev) { prev.classList.remove("on"); prev.classList.add("done"); }
      const li = document.createElement("li"); li.className = "on"; li.innerHTML = tick + `<span class="lbl">${esc(s)}</span>`;
      list.appendChild(li); keep();
    }, STEP_AT[Math.min(i, STEP_AT.length - 1)] + Math.max(0, i - STEP_AT.length + 1) * 2500)));
    timers.push(setTimeout(() => { if (d.isConnected) { $(".think-hint", d).hidden = false; keep(); } }, 12000));
    // Stay at the card while it or the panel changes size; if the log is
    // shorter than the card, its top stays visible (16 Dec fix).
    const ro = root.ResizeObserver ? new ResizeObserver(() => { if (!d.classList.contains("leaving")) keep(); }) : null;
    if (ro) { ro.observe(d); ro.observe(log); }
    d.remove = function () {
      timers.forEach(clearTimeout);
      if (ro) ro.disconnect();
      if (!this.isConnected) return;
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return Element.prototype.remove.call(this);
      this.classList.add("leaving");
      setTimeout(() => Element.prototype.remove.call(this), 180);
    };
    log.appendChild(d); keep(); requestAnimationFrame(keep);
    return d;
  }
  const mood = s => { if (M()) M().setState(s); };

  function setRun(c, run) { c.run = run; C.state(c); sync(); }
  function stopReply(c) {
    const run = c && c.run;
    if (!run) return;
    setRun(c, null); run.ctrl.abort();
    if (run.wait) run.wait.remove();
    const n = document.createElement("div"); n.className = "chat-note"; n.textContent = "Stopped"; c.log.appendChild(n);
    if (front(c)) mood("idle");
  }
  async function ask(q, o = {}) {
    if (root.XRayLimit) q = root.XRayLimit.clip(q).trim();
    if (!q) return;
    openChat(true); C.closeHistory();
    const c = C.active, clientId = c.scope || null; // the chat's own client, also when another one is opened meanwhile
    if (c.run) stopReply(c);
    c.log.querySelectorAll(".msg.err").forEach(x => x.remove());
    const messages = [...C.context(c), { role: "user", content: q }].slice(-10);
    const msg = C.add(c, { role: "user", content: q });
    addMsg(c, "me", q);
    const run = { ctrl: new AbortController(), wait: null };
    setRun(c, run);
    if (front(c)) mood("thinking");
    const mine = () => c.run === run;
    c.lang = (root.XRayVoice && root.XRayVoice.askLang()) || (root.I18N ? root.I18N.lang : "en");
    let release = null, queued = null, out = null;
    try {
      release = await root.WGChats.slot(run.ctrl.signal, () => { queued = document.createElement("div"); queued.className = "chat-note"; queued.textContent = "Waiting for your other chats. This one starts next."; c.log.appendChild(queued); });
      if (queued) queued.remove();
      if (!mine()) return;
      run.wait = thinking(c, q);
      await Promise.race([c.saving, new Promise(r => setTimeout(r, 3000))]); // the server reads the earlier turns from the saved chat
      if (!mine()) return;
      out = await answer(messages, clientId, run.ctrl.signal, c);
    } catch (e) {
      if (!mine() || e.name === "AbortError") return;
      out = { content: e && e.timeout ? "The AI server is taking too long to answer. Please try again in a moment."
        : "The AI server is not responding right now, so I can't answer. Please try again in a moment.", failed: true };
    } finally {
      if (release) release();
      if (queued) queued.remove();
      if (run.wait) run.wait.remove();
    }
    if (!mine()) return;
    const text = out.content;
    if (out.failed) addMsg(c, "bot err", text); // not an answer: the question stays out of the context
    else {
      const { chart, tools, mode, modelText } = out;
      C.add(c, { role: "assistant", content: text, re: msg.id, tools: (tools || []).map(x => ({ name: x.name })), mode, ...(modelText ? { model: modelText } : {}), ...(chart ? { chart: { charts: chart.charts, notes: chart.notes }, lang: c.lang } : {}) });
      addMsg(c, "bot", text, tools, mode, chart);
    }
    if (front(c)) mood(out.failed ? "error" : "happy");
    setRun(c, null);
    if (root.XRayVoice && o.voice && front(c)) root.XRayVoice.answered("partner", text, !!out.failed); // asked by voice: read it out
  }

  root.PartnerDesk = { init, select, ask, answer, openCopilot: on => openChat(on !== false) };
})(window);
