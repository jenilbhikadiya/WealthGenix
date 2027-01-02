/* ==========================================================================
   NJ WealthGenix — several chats at once, and their history
   Used by Ask WealthGenix (chat.js) and by the Partner Copilot (desk.js).

   Chats        the chats of one panel: + button, tabs, history list, and what
                is saved. Each chat has its own message log in the page, its own
                context and its own running answer, so an answer keeps coming
                while the visitor is in another chat.
   scope(x)     the Partner app has one set of chats per client ("" = the whole
                book). Another client shows another set; they never mix.
   slot()       how many answers may run at once in this browser
                (config.js chatParallel); the next ones wait their turn.

   Where chats are kept (backend):
     server     logged in (General), NJ E-Wealth and Partner sessions: chatstore.py
     device     General without a login: this browser only, 30 days
   ========================================================================== */
(function (root) {
  "use strict";
  const t = s => (root.I18N ? root.I18N.t(s) : s), f = (k, v) => (root.I18N ? root.I18N.f(k, v) : k);
  const el = (tag, cls, text) => { const d = document.createElement(tag); if (cls) d.className = cls; if (text != null) d.textContent = text; return d; };
  const newId = () => (root.crypto && crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join(""));
  const titleOf = text => String(text || "").replace(/\s+/g, " ").trim().slice(0, 60);
  const wire = m => { const { saved, ...x } = m; return x; }; // what is stored of a message

  // ---------------------------------------------------------- kept on this device
  const KEY = "wg_chat_", DAYS = 30, MAX = 30;
  const device = {
    key: "device",
    all() {
      const out = [];
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (!k.startsWith(KEY)) continue;
        let c = null; try { c = JSON.parse(localStorage.getItem(k)); } catch (_) {}
        if (!c || !c.id || Date.parse(c.updatedAt) < Date.now() - DAYS * 864e5) localStorage.removeItem(k); else out.push(c);
      }
      return out.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
    },
    async list() { return this.all(); },
    async load(id) { const c = this.all().find(x => x.id === id); if (!c) throw Object.assign(new Error("Chat not found"), { status: 404 }); return c; },
    async add(id, scope, messages) {
      const now = new Date().toISOString(), all = this.all();
      const c = all.find(x => x.id === id) || { id, createdAt: now, title: titleOf((messages.find(m => m.role === "user") || messages[0]).content), messages: [] };
      messages.forEach(m => { const i = c.messages.findIndex(x => x.id === m.id), x = { at: now, ...wire(m) }; if (i < 0) c.messages.push(x); else c.messages[i] = x; });
      c.updatedAt = now;
      const old = all.filter(x => x.id !== id);
      while (old.length >= MAX) localStorage.removeItem(KEY + old.pop().id);
      for (;;) { // storage full: the oldest chats make room
        try { localStorage.setItem(KEY + id, JSON.stringify(c)); return; } catch (e) { if (!old.length) throw e; localStorage.removeItem(KEY + old.pop().id); }
      }
    },
    async remove(id) { localStorage.removeItem(KEY + id); },
    async clear() { this.all().forEach(c => localStorage.removeItem(KEY + c.id)); },
  };
  // ---------------------------------------------------------- kept on NJ's server
  // req(method, path, body) -> JSON; path starts after .../chats
  function server(key, req) {
    const at = (id, scope) => (id ? "/" + encodeURIComponent(id) : "") + (scope ? "?client=" + encodeURIComponent(scope) : "");
    return {
      key,
      list: async scope => (await req("GET", at("", scope))).chats || [],
      load: (id, scope) => req("GET", at(id, scope)),
      add: (id, scope, messages) => req("POST", at(id, scope), { messages: messages.map(wire) }),
      remove: (id, scope) => req("DELETE", at(id, scope)),
      clear: scope => req("DELETE", at("", scope)),
    };
  }

  // ---------------------------------------------------------- answers at once
  let running = 0; const queue = [];
  const limit = () => Math.max(1, +(root.XRAY_CONFIG || {}).chatParallel || 3);
  /** Resolves to a release function when an answer may start; onWait() is called if it has to wait. */
  function slot(signal, onWait) {
    return new Promise((res, rej) => {
      const gone = () => { const i = queue.indexOf(start); if (i >= 0) queue.splice(i, 1); rej(Object.assign(new Error("Stopped"), { name: "AbortError" })); };
      const start = () => {
        if (signal) signal.removeEventListener("abort", gone);
        running++; let done = false;
        res(() => { if (done) return; done = true; running--; if (queue.length && running < limit()) queue.shift()(); });
      };
      if (signal && signal.aborted) return gone();
      if (running < limit()) return start();
      if (signal) signal.addEventListener("abort", gone, { once: true });
      queue.push(start); if (onWait) onWait();
    });
  }

  const ICON = {
    del: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  };

  // ---------------------------------------------------------- the chats of one panel
  // o: { name, panel, log, newBtn, historyBtn, backend(), draw(chat, message, previous), greet(chat),
  //      shown(chat), ready(chat), stop(chat), scopeName(scope) }
  class Chats {
    constructor(o) {
      this.o = o; this.backend = o.backend(); this.groups = new Map(); this.at = null; this.logId = o.log.id;
      this.spare = o.log; // the log element in the page becomes the first chat's
      this.proto = o.log.cloneNode(false);
      const head = o.panel.querySelector(".chat-head");
      this.tabs = el("div", "chat-tabs"); this.tabs.hidden = true; this.tabs.setAttribute("role", "group"); this.tabs.setAttribute("aria-label", t("Open chats"));
      this.hist = el("div", "chat-history"); this.hist.hidden = true; this.hist.id = this.logId + "History"; this.hist.tabIndex = -1;
      head.after(this.tabs, this.hist);
      o.historyBtn.setAttribute("aria-expanded", "false"); o.historyBtn.setAttribute("aria-controls", this.hist.id);
      o.newBtn.addEventListener("click", () => this.create());
      o.historyBtn.addEventListener("click", () => (this.hist.hidden ? this.openHistory() : this.closeHistory()));
      this.tabs.addEventListener("click", e => {
        const x = e.target.closest("[data-close]"), b = e.target.closest("[data-chat]");
        if (x) this.close(this.find(x.dataset.close)); else if (b) this.show(this.find(b.dataset.chat));
      });
      this.hist.addEventListener("click", e => this.histClick(e));
      addEventListener("xray:lang", () => { this.drawTabs(); if (!this.hist.hidden) this.openHistory(); });
    }
    get group() { return this.groups.get(this.at); }
    get active() { return this.group && this.group.active; }
    find(id) { for (const g of this.groups.values()) { const c = g.chats.find(x => x.id === id); if (c) return c; } return null; }
    all() { return [...this.groups.values()].flatMap(g => g.chats); }

    /** Show the chats of this scope (Partner app: a client, or "" for the whole book). */
    scope(scope = "") {
      if (this.at === scope && this.group) return this.show(this.active);
      this.closeHistory(); this.at = scope;
      if (!this.group) {
        this.groups.set(scope, { scope, chats: [], open: [], active: null });
        const was = this.remembered(scope); // before the new, empty chat is remembered
        this.create();
        this.restore(this.group, was);
      } else this.show(this.active);
    }
    make(scope, id) {
      const log = this.spare || this.proto.cloneNode(false); this.spare = null;
      log.removeAttribute("id"); log.hidden = true;
      if (!log.isConnected) this.o.panel.querySelector(".chat-log").after(log);
      return { id: id || newId(), scope, title: "", items: [], log, run: null, unread: false, saving: Promise.resolve(), lastChart: null };
    }
    /** + : a new, empty chat. An empty one that is already open is used again. */
    create(keepHistory) {
      const g = this.group;
      let c = g.chats.find(x => !x.items.length && !x.run && g.open.includes(x));
      if (!c) { c = this.make(g.scope); g.chats.push(c); g.open.push(c); this.o.greet(c); }
      this.show(c, keepHistory);
      return c;
    }
    show(c, keepHistory) {
      if (!c) return;
      const g = this.groups.get(c.scope);
      const changed = !this.shown || this.shown !== c;
      if (changed && this.shown && this.o.left) this.o.left(this.shown);
      if (!g.open.includes(c)) g.open.push(c);
      g.active = c; c.unread = false; this.shown = c;
      this.o.panel.querySelectorAll(".chat-log").forEach(x => { x.hidden = x !== c.log; x.removeAttribute("id"); });
      c.log.id = this.logId;
      if (!keepHistory) this.closeHistory();
      this.drawTabs(); this.remember(g);
      this.o.shown(c, changed);
      if (changed) c.log.scrollTop = c.log.scrollHeight;
    }
    /** × on a tab: the chat leaves the tabs and stays in the history. Its answer still finishes. */
    close(c) {
      const g = this.groups.get(c.scope), i = g.open.indexOf(c);
      g.open.splice(i, 1);
      if (!c.items.length) this.drop(c);
      if (g.active === c) { g.active = null; const next = g.open[i] || g.open[i - 1]; next ? this.show(next) : this.create(); }
      this.drawTabs(); this.remember(g);
    }
    drop(c) {
      const g = this.groups.get(c.scope);
      g.chats = g.chats.filter(x => x !== c); g.open = g.open.filter(x => x !== c);
      if (this.shown === c) this.shown = null;
      if (this.o.panel.querySelectorAll(".chat-log").length > 1) c.log.remove(); else { c.log.innerHTML = ""; this.spare = c.log; }
    }

    // ------------------------------------------------ messages
    /** Adds a message to a chat and saves it. Messages not saved before go along. */
    add(c, m) {
      const x = { id: newId(), ...m };
      c.items.push(x);
      if (!c.title && x.role === "user") { c.title = titleOf(x.content); this.drawTabs(); this.remember(this.groups.get(c.scope)); }
      this.save(c);
      return x;
    }
    save(c) {
      const to = this.backend;
      c.saving = c.saving.then(async () => {
        const left = c.items.filter(m => !m.saved);
        if (!left.length || c.deleted || to !== this.backend) return;
        try { await to.add(c.id, c.scope, left); left.forEach(m => { m.saved = true; }); this.failed = false; }
        catch (e) { console.warn("[WealthGenix] chat not saved", e); this.failed = true; } // tried again with the next message
      });
      return c.saving;
    }
    /** The answered questions so far, in order, as the model gets them. */
    context(c) {
      const by = new Map(c.items.filter(m => m.role === "assistant").map(m => [m.re, m]));
      return c.items.filter(m => m.role === "user" && by.has(m.id)).flatMap(q => [q, by.get(q.id)]).map(m => ({ role: m.role, content: m.model || m.content }));
    }
    /** A chat started or finished its answer. */
    state(c) {
      if (!c.run && c !== this.shown && !c.deleted) { c.unread = true; if (this.o.ready) this.o.ready(c); }
      this.drawTabs(); if (!this.hist.hidden) this.drawHistory();
    }

    // ------------------------------------------------ open tabs after a reload
    get tabsKey() { return "wg_tabs_" + this.o.name + "_" + this.backend.key; }
    remember(g) {
      try {
        const all = JSON.parse(sessionStorage.getItem(this.tabsKey) || "{}");
        all[g.scope] = { open: g.open.filter(c => c.items.length).map(c => c.id), active: g.active && g.active.items.length ? g.active.id : null };
        sessionStorage.setItem(this.tabsKey, JSON.stringify(all));
      } catch (_) {}
    }
    remembered(scope) { try { return JSON.parse(sessionStorage.getItem(this.tabsKey) || "{}")[scope] || null; } catch (_) { return null; } }
    async restore(g, was) {
      if (!was || !was.open.length) return;
      const from = this.backend;
      const got = await Promise.all(was.open.slice(0, 12).map(id => from.load(id, g.scope).catch(() => null)));
      if (this.groups.get(g.scope) !== g || from !== this.backend) return;
      const back = got.filter(x => x && !g.chats.some(c => c.id === x.id)).map(x => this.fill(g, x));
      const empty = g.active && !g.active.items.length && !g.active.run ? g.active : null, want = back.find(c => c.id === was.active);
      g.open = [...back, ...g.open.filter(c => c !== empty || !want)];
      if (empty && want) { g.active = want; this.drop(empty); }
      if (this.at === g.scope) this.show(g.active, true); // the visitor may have the history open by now
      if (!this.hist.hidden) this.drawHistory();
      back.forEach(c => { if (c !== this.shown) c.unread = false; });
    }
    fill(g, saved) {
      const c = this.make(g.scope, saved.id);
      g.chats.push(c); c.title = saved.title;
      c.items = saved.messages.map(m => ({ ...m, saved: true }));
      // An answer goes right below its question, also when two tabs wrote at the same time.
      const answers = c.items.filter(m => m.role === "assistant");
      const order = c.items.filter(m => m.role === "user").flatMap(q => [q, ...answers.filter(a => a.re === q.id)]);
      this.o.greet(c);
      c.log.hidden = false; // charts take their width from the page
      order.forEach((m, i) => this.o.draw(c, m, order[i - 1], order[i + 1]));
      c.log.hidden = this.shown !== c;
      return c;
    }

    // ------------------------------------------------ login, logout
    /** Another person, or none: nothing of the one before stays on the page. keep: a visitor
        who logs in takes the chats of this visit along into the account. */
    switchUser(keep) {
      const before = this.backend, next = this.o.backend();
      if (next.key === before.key) return;
      const mine = keep ? this.all().filter(c => c.items.length) : [];
      if (!keep) {
        try { sessionStorage.removeItem(this.tabsKey); } catch (_) {}
        this.all().forEach(c => { c.deleted = true; if (c.run) this.o.stop(c); });
      }
      this.backend = next;
      if (keep) {
        mine.forEach(c => { c.items.forEach(m => { m.saved = false; }); this.save(c).then(() => { if (c.items.every(m => m.saved)) before.remove(c.id, c.scope); }); });
        this.groups.forEach(g => this.remember(g));
        return this.closeHistory();
      }
      this.shown = null;
      const at = this.at; this.at = null; this.groups.clear();
      const logs = [...this.o.panel.querySelectorAll(".chat-log")];
      logs.slice(1).forEach(x => x.remove()); logs[0].innerHTML = ""; this.spare = logs[0];
      this.scope(at);
    }

    // ------------------------------------------------ tabs and history
    drawTabs() {
      const g = this.group; if (!g) return;
      this.tabs.hidden = g.open.length < 2;
      this.tabs.innerHTML = "";
      g.open.forEach(c => {
        const name = c.title || t("New chat"), tab = el("div", "ct" + (c === g.active ? " on" : "") + (c.run ? " busy" : c.unread ? " unread" : ""));
        const b = el("button", "ct-name"); b.type = "button"; b.dataset.chat = c.id; b.title = name;
        if (c === g.active) b.setAttribute("aria-current", "true");
        b.appendChild(el("i", "ct-dot")); b.appendChild(el("span", "", name));
        if (c.run || c.unread) b.setAttribute("aria-label", `${name}, ${t(c.run ? "Answering…" : "New answer")}`);
        const x = el("button", "ct-x"); x.type = "button"; x.dataset.close = c.id; x.innerHTML = ICON.x; x.title = t("Close tab"); x.setAttribute("aria-label", `${t("Close tab")}: ${name}`);
        tab.append(b, x); this.tabs.appendChild(tab);
      });
      const on = this.tabs.querySelector(".on");
      if (on && !this.tabs.hidden) this.tabs.scrollLeft = on.offsetLeft - this.tabs.clientWidth / 2 + on.offsetWidth / 2;
      const others = g.open.some(c => c.unread) || g.chats.some(c => c.unread);
      this.o.historyBtn.classList.toggle("has-new", others && this.hist.hidden);
    }
    async openHistory() {
      this.hist.hidden = false; this.o.panel.classList.add("show-history"); this.o.historyBtn.setAttribute("aria-expanded", "true");
      this.list = null; this.listError = false; this.drawHistory(); this.drawTabs(); this.hist.focus({ preventScroll: true });
      const g = this.group, from = this.backend;
      const still = () => !this.hist.hidden && this.group === g && this.backend === from;
      await Promise.all(g.chats.map(c => c.saving));
      try { const l = await from.list(g.scope); if (still()) this.list = l; } catch (_) { if (still()) { this.list = []; this.listError = true; } }
      if (still()) this.drawHistory();
    }
    closeHistory() {
      if (this.hist.hidden) return false;
      const inside = this.hist.contains(document.activeElement);
      this.hist.hidden = true; this.o.panel.classList.remove("show-history"); this.o.historyBtn.setAttribute("aria-expanded", "false");
      if (inside) this.o.historyBtn.focus({ preventScroll: true });
      return true;
    }
    drawHistory() {
      const g = this.group, here = this.hist; here.innerHTML = "";
      const top = el("div", "ch-top"); top.appendChild(el("b", "", this.o.scopeName ? this.o.scopeName(g.scope) : t("Your chats"))); here.appendChild(top);
      if (!this.list) return here.appendChild(el("p", "ch-empty", t("Loading your chats…")));
      const ids = new Set(this.list.map(x => x.id)), now = new Date().toISOString();
      const rows = [...g.chats.filter(c => c.items.length && !ids.has(c.id)).map(c => ({ id: c.id, title: c.title, updatedAt: now })), ...this.list];
      if (this.listError) here.appendChild(el("p", "ch-empty", t("Your saved chats can't be reached right now.")));
      else if (!rows.length) here.appendChild(el("p", "ch-empty", t("No chats yet. Ask a question and it will be saved here.")));
      const ul = el("ul", "ch-list");
      rows.forEach(r => {
        const c = g.chats.find(x => x.id === r.id), li = el("li", c && c === g.active ? "on" : "");
        const b = el("button", "ch-open"); b.type = "button"; b.dataset.open = r.id;
        b.appendChild(el("span", "ch-title", r.title || t("New chat")));
        const when = new Date(r.updatedAt).toLocaleString(root.I18N ? root.I18N.locale() : "en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
        b.appendChild(el("small", c && c.run ? "busy" : "", c && c.run ? t("Answering…") : c && c.unread ? t("New answer") + " · " + when : when));
        const d = el("button", "ch-del"); d.type = "button"; d.dataset.del = r.id; d.innerHTML = ICON.del; d.title = t("Delete this chat"); d.setAttribute("aria-label", `${t("Delete this chat")}: ${r.title || ""}`);
        li.append(b, d); ul.appendChild(li);
      });
      here.appendChild(ul);
      const foot = el("div", "ch-foot");
      foot.appendChild(el("small", "", this.failed ? t("The latest messages could not be saved yet.") : t(this.backend.key === "device" ? "Saved only in this browser for 30 days. Delete them on a shared computer." : "Saved in your account for 30 days.")));
      if (rows.length) { const a = el("button", "ch-all", t("Delete all")); a.type = "button"; foot.appendChild(a); }
      here.appendChild(foot);
    }
    /** Two taps to delete, as for a saved scan. */
    sure(b, label) {
      if (b.classList.contains("confirm")) return true;
      const was = b.innerHTML; b.classList.add("confirm"); b.textContent = t(label);
      setTimeout(() => { if (b.isConnected) { b.classList.remove("confirm"); b.innerHTML = was; } }, 3000);
      return false;
    }
    async histClick(e) {
      const open = e.target.closest("[data-open]"), del = e.target.closest("[data-del]"), all = e.target.closest(".ch-all"), g = this.group;
      if (open) return this.openSaved(open.dataset.open);
      if (del && this.sure(del, "Delete?")) return this.remove(g, [del.dataset.del], id => this.backend.remove(id, g.scope));
      if (all && this.sure(all, "Delete all?")) return this.remove(g, [...new Set([...this.list.map(x => x.id), ...g.chats.map(c => c.id)])], null);
    }
    async remove(g, ids, one) {
      const gone = ids.map(id => g.chats.find(c => c.id === id)).filter(Boolean);
      gone.forEach(c => { c.deleted = true; if (c.run) this.o.stop(c); });
      await Promise.all(gone.map(c => c.saving)); // a save on its way would bring it back
      try { if (one) await Promise.all(ids.map(one)); else await this.backend.clear(g.scope); }
      catch (err) {
        if (err.status !== 404) { gone.forEach(c => { c.deleted = false; }); this.listError = true; return this.drawHistory(); }
      }
      this.list = (this.list || []).filter(x => !ids.includes(x.id));
      const wasActive = gone.includes(g.active);
      gone.forEach(c => this.drop(c));
      if (wasActive) { g.active = null; g.open.length ? this.show(g.open[g.open.length - 1], true) : this.create(true); }
      this.drawTabs(); this.remember(g); this.drawHistory();
    }
    async openSaved(id) {
      const g = this.group, c = g.chats.find(x => x.id === id);
      if (c) return this.show(c);
      const from = this.backend;
      let saved; try { saved = await from.load(id, g.scope); } catch (_) { this.listError = true; return this.drawHistory(); }
      if (this.group !== g || this.backend !== from) return;
      const again = g.chats.find(x => x.id === id); // tapped twice
      this.show(again || this.fill(g, saved));
    }
  }

  root.WGChats = { Chats, device, server, slot };
})(window);
