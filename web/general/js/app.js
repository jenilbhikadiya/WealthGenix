/* ==========================================================================
   NJ WealthGenix — General app (any investor, on the public site)
   Landing page -> mobile OTP login (account.js) -> scan and report
   (shared/js/scan.js) -> saved scans. MF Central is in mfcentral.js.
   Flavor (XRAY_FLAVOR): "nj" adds the For NJ section, "user" leaves it out.
   ========================================================================== */
(function () {
  "use strict";
  const CFG = window.XRAY_CONFIG, M = window.Motion, L = window.I18N, S = window.WGScan, ACC = window.WGAccount;
  const t = s => L.t(s), f = (k, v) => L.f(k, v);
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const fmt = window.XRayEngine.fmt, toast = window.WGPage.toast;
  const NJ = !S.USER; // NJ presentation: the For NJ section and its counters

  // ---------------------------------------------------------- saved scans
  function initSaved() {
    ACC.onOpen = id => { if (!S.running) S.openSaved(id); };
    document.addEventListener("wg:history", () => { if (document.body.classList.contains("report-mode")) S.showReport(false); });
    document.addEventListener("wg:logout", () => S.closeReport());
    document.addEventListener("wg:deleted", () => toast(t("Your account and every saved scan are deleted.")));
  }

  // ---------------------------------------------------------- NJ business view
  const STATS_KEY = "xray_stats";
  function getStats() { try { return JSON.parse(localStorage.getItem(STATS_KEY)) || { runs: 0, leads: 0, aum: 0 }; } catch (_) { return { runs: 0, leads: 0, aum: 0 }; } }
  function bump(k, by = 1) { const st = getStats(); st[k] += by; try { localStorage.setItem(STATS_KEY, JSON.stringify(st)); } catch (_) {} showStats(); }
  function showStats(animate) {
    if (!$("#liveRuns")) return;
    const st = getStats();
    if (animate) {
      M.countUp($("#liveRuns"), st.runs); M.countUp($("#liveLeads"), st.leads);
      M.countUp($("#liveAum"), st.aum, { prefix: "₹", format: v => fmt(v) });
    } else {
      $("#liveRuns").textContent = st.runs; $("#liveLeads").textContent = st.leads; $("#liveAum").textContent = "₹" + fmt(st.aum);
    }
  }
  function initBusiness(textOnly) {
    const b = CFG.business, calls = b.xrays * b.callRate, clients = calls * b.clientRate, aum = clients * b.avgAumMoved;
    const rows = [
      ["Scans completed", b.xrays.toLocaleString("en-IN"), "", 100, "var(--primary)"],
      ["Partner calls booked", Math.round(calls).toLocaleString("en-IN"), f("f.calls", { n: Math.round(b.callRate * 100) }), 78, "var(--v2)"],
      ["New NJ clients", Math.round(clients).toLocaleString("en-IN"), f("f.clients", { n: Math.round(b.clientRate * 100) }), 58, "var(--v3)"],
      ["AUM moved to NJ", "₹" + fmt(aum), f("f.per", { v: fmt(b.avgAumMoved) }), 42, "var(--v4)"],
    ];
    $("#funnel").innerHTML = rows.map((r, i) => `<div class="f-row"><div class="f-bar" data-w="${r[3]}" style="--d:${i * .15}s;background:${r[4]}">${t(r[0])}</div><b>${r[1]}<small>${r[2]}</small></b></div>`).join("");
    $("#funnelNote").textContent = f("f.note", { x: b.xrays.toLocaleString("en-IN"), c: Math.round(b.callRate * 100), k: Math.round(b.clientRate * 100), v: fmt(b.avgAumMoved) });
    if (textOnly) { $$(".f-bar").forEach(el => el.style.width = el.dataset.w + "%"); return; }
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return; io.disconnect();
      $$(".f-bar").forEach(f => f.style.width = f.dataset.w + "%");
      showStats(true);
    }), { threshold: .3 });
    io.observe($("#funnel"));
    showStats();
    $("#liveReset").onclick = () => { try { localStorage.removeItem(STATS_KEY); } catch (_) {} showStats(); };
  }

  document.addEventListener("DOMContentLoaded", () => S.start({
    onScan: a => { if (NJ) { bump("runs"); bump("aum", Math.round(a.totals.value * (1 - a.njShare / 100))); } },
    onLead: () => { if (NJ) bump("leads"); },
    onLang: () => { if (NJ) initBusiness(true); },
    afterStart() {
      window.WGMFCentral.init();
      if (NJ) initBusiness();
      initSaved();
      // The login must work from the first second: it used to wait for the live data,
      // and until then "Scan my portfolio" went past it.
      ACC.boot();
    },
  }));
})();
