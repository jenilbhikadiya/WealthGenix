/* ==========================================================================
   NJ WealthGenix — General app: Connect MF Central
   ========================================================================== */
(function () {
  "use strict";
  const CFG = window.XRAY_CONFIG, AI = window.XRayAI, L = window.I18N, S = window.WGScan, ACC = window.WGAccount;
  const t = s => L.t(s);
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const params = new URLSearchParams(location.search);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const toast = window.WGPage.toast;

  // Consent with PAN and mobile -> the investor approves on MF Central's own page (a new
  // tab) and gets a QR code -> uploaded here, or in the tab MF Central sends back to
  // (/?mfc=id) -> the server fetches the holdings (mfcentral.py) -> the usual scan. The popup is only in the page when the
  // server has MF Central set up. Saved scans keep the old source id "aa".
  function initMFC() {
    const box = $("#mfc");
    if (!box) return;
    let id = null, busy = false, turn = 0, timers = [];
    const error = m => { const e = $("#mfcError"); e.textContent = m ? t(m) : ""; e.hidden = !m; if (m) setTimeout(() => e.scrollIntoView({ block: "nearest" }), 100); };
    const step = s => { error(""); $$(".mfc-step", box).forEach(el => { el.hidden = el.dataset.step !== s; }); };
    const isOpen = () => !box.hidden;
    const focus = s => setTimeout(() => $(s).focus({ preventScroll: true }), 80);
    function open() {
      if (isOpen()) return;
      box.classList.remove("fetching", "done");
      if (L.lang !== "en") L.apply(box);
      step("intro");
      box.hidden = false;
      document.body.classList.add("mfc-open");
      focus("#mfcGo");
    }
    function close(skipped) {
      turn++; busy = false; id = null;
      timers.forEach(clearTimeout); timers = [];
      $("#mfcPan").value = ""; $("#mfcOpen").removeAttribute("href"); pick(null); // never kept in the page
      box.hidden = true;
      document.body.classList.remove("mfc-open");
      if (skipped) toast(t("You can connect MF Central any time from Scan your portfolio."));
    }
    const skip = () => { if (!box.classList.contains("fetching") && !box.classList.contains("done")) close(true); };
    async function post(path, body, ms) {
      let r;
      try { r = await AI.timedFetch("api/mfc/" + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, ms); }
      catch (_) { throw new Error("Can't reach the WealthGenix server right now."); }
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(j.error || "MF Central is not available right now. Please try again later."), { status: r.status });
      return j;
    }
    document.addEventListener("wg:login", e => { if (e.detail && e.detail.fresh) setTimeout(() => { if (!S.current) open(); }, 400); });
    document.addEventListener("wg:logout", () => { if (isOpen()) close(false); });
    $("#aaBtn").onclick = open;
    $("#mfcSkip").onclick = skip;
    $("#mfcX").onclick = skip;
    box.addEventListener("click", e => { if (e.target === box && $("#mfcQrForm").hidden) skip(); }); // not by a stray click while they are on MF Central
    document.addEventListener("keydown", e => { if (e.key === "Escape" && isOpen()) skip(); });
    const pick = f => {
      if (!f) $("#mfcQr").value = "";
      $("#mfcFile").classList.toggle("has", !!f);
      $("#mfcQrName").textContent = f ? f.name : t("Choose the QR code");
    };
    $("#mfcQr").onchange = () => { error(""); pick($("#mfcQr").files[0]); };
    function qrStep(url) { // without url: back from MF Central, already approved
      const a = $("#mfcOpen");
      if (url) a.href = url; else a.removeAttribute("href");
      a.closest("li").hidden = !url;
      pick(null); step("qr"); focus(url ? "#mfcOpen" : "#mfcQr");
    }
    const details = () => { step("consent"); if (!$("#mfcPhone").value) $("#mfcPhone").value = (ACC && ACC.user && ACC.user.mobile) || ""; focus("#mfcPan"); };
    $("#mfcGo").onclick = details;
    $("#mfcBack").onclick = () => { step("intro"); focus("#mfcGo"); };
    $("#mfcAgain").onclick = details;
    $("#mfcForm").onsubmit = async e => {
      e.preventDefault();
      if (busy) return;
      const pan = $("#mfcPan").value.replace(/\s/g, "").toUpperCase(), mobile = $("#mfcPhone").value.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
      if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(pan)) { error("Enter a valid PAN, like ABCDE1234F"); return $("#mfcPan").focus(); }
      if (!/^[6-9]\d{9}$/.test(mobile)) { error("Enter a valid 10-digit mobile number"); return $("#mfcPhone").focus(); }
      const my = turn;
      busy = true; $("#mfcYes").disabled = true; error("");
      try {
        const r = await post("start", { pan, mobile, consent: true }, 90000);
        if (my !== turn) return;
        id = r.id; $("#mfcPan").value = "";
        qrStep(r.url);
      } catch (err) { if (my === turn) error(err.message); }
      finally { if (my === turn) busy = false; $("#mfcYes").disabled = false; }
    };
    const readQr = file => new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result).split(",")[1] || ""); fr.onerror = () => rej(new Error("Something went wrong. Please try again."));
      fr.readAsDataURL(file);
    });
    $("#mfcQrForm").onsubmit = async e => {
      e.preventDefault();
      if (busy) return;
      const file = $("#mfcQr").files[0];
      if (!file) { error("Upload the QR code you got from MF Central."); return $("#mfcQr").focus(); }
      if (file.size > 4 * 1024 * 1024) return error("This file is too large. Upload the QR code you got from MF Central.");
      const my = turn, items = $$("#mfcProgress li", box);
      const at = n => items.forEach((li, i) => { li.className = i < n ? "ok" : i === n ? "on" : ""; });
      busy = true; step("fetch"); box.classList.add("fetching"); at(0);
      try {
        const res = await post("verify", { id, qr: await readQr(file) }, 300000);
        if (my !== turn) return;
        at(1);
        await Promise.race([S.ready, wait(6000)]);
        const rows = await window.XRayCAS.resolve(res, { live: CFG.dataStatus.mode === "live" });
        if (my !== turn) return;
        at(2);
        const input = () => S.formInput(rows.map(({ fund, invested, value, years, viaNJ }) => ({ fund, invested, value, years, viaNJ })),
          $("#manualForm [name=name]").value.trim() || (ACC && ACC.user && ACC.user.name) || t("Your portfolio"));
        S.refreshFundSelects();
        timers.push(setTimeout(() => {
          at(3); box.classList.remove("fetching"); box.classList.add("done");
          timers.push(setTimeout(() => { close(false); S.About.ask({ sip: res.sip }, () => S.run({ ...input(), id: "aa", avatar: "MF" }, { source: "aa" })); }, S.FAST ? 200 : 900));
        }, S.FAST ? 50 : 400));
      } catch (err) {
        if (my !== turn) return;
        console.warn("[WealthGenix] MF Central", err.status || err.name);
        box.classList.remove("fetching"); busy = false;
        step("qr"); error(err.status || /server/.test(err.message) ? err.message : "Something went wrong. Please try again.");
        focus("#mfcQr");
      }
    };
    const back = (params.get("mfc") || "").match(/^[\w-]{20,}/); // MF Central may add its own values after it
    if (back) {
      const u = new URL(location.href); u.search = "";
      for (const k of ["lang", "theme", "api"]) if (params.has(k)) u.searchParams.set(k, params.get(k));
      history.replaceState(history.state, "", u); // the id works once; not kept in the address
      open(); id = back[0]; qrStep();
    }
  }

  window.WGMFCentral = { init: initMFC };
})();
