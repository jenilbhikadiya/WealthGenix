/* ==========================================================================
   NJ WealthGenix — current market data (browser side)
   Asks the local server for live AMFI NAV-based returns and merges them into
   XRAY_CONFIG. Falls back to the illustrative figures in config.js when the
   server, the network or the feed is unavailable, or with ?demo=1.
   ========================================================================== */
(function (root) {
  "use strict";
  const CFG = root.XRAY_CONFIG;
  const OFFLINE = root.XRayAI && root.XRayAI.FORCE_OFFLINE;
  // The server fetches AMFI/mfapi on our behalf; never let a slow feed hold up the page.
  const get = (url, init, ms) => (root.XRayAI ? root.XRayAI.timedFetch(url, init, ms) : fetch(url, init));

  CFG.dataStatus = { mode: "illustrative", asOf: null, sources: CFG.referenceSources.slice(), live: 0 };

  function fmtDate(iso) {
    if (!iso) return "";
    return new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  }

  async function load() {
    if (OFFLINE) return CFG.dataStatus;
    const wanted = CFG.funds.filter(f => f.live).map(f => ({ id: f.id, query: f.live }));
    try {
      const r = await get("api/market", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ funds: wanted, benchmark: CFG.benchmarkLive }),
      }, 20000);
      if (!r.ok) throw new Error("HTTP " + r.status);
      const m = await r.json();
      let n = 0;
      for (const [id, s] of Object.entries(m.funds || {})) {
        const f = CFG.funds.find(x => x.id === id);
        if (!f || s.cagr3 == null) continue;
        f.illustrativeCagr3 = f.cagr3;
        f.cagr3 = s.cagr3; if (s.cagr5 != null) f.cagr5 = s.cagr5;
        if (s.cagr1 != null) { f.cagr1 = s.cagr1; f.cagr1Live = true; }
        f.asOf = s.navDate; f.liveName = s.name; f.isLive = true; f.stale = s.stale;
        n++;
      }
      if (m.benchmark && m.benchmark.cagr3 != null) {
        CFG.benchmarks.equity = { name: "Nifty 50", cagr3: m.benchmark.cagr3, asOf: m.benchmark.navDate, isLive: true, proxy: m.benchmark.proxy };
        n++;
      }
      if (n) {
        const src = [{ name: "AMFI daily NAV (via mfapi.in)", url: "https://www.amfiindia.com/net-asset-value", asOf: m.asOf }];
        if (m.benchmark) src.push({ ...m.benchmark.source, asOf: m.benchmark.navDate });
        CFG.dataStatus = { mode: "live", asOf: m.asOf, sources: src.concat(CFG.referenceSources), live: n };
      }
    } catch (e) {
      console.info("[X-Ray] live data unavailable, using illustrative figures:", e.message);
    }
    return CFG.dataStatus;
  }

  // Look up any real scheme and register it as a fund the engine can analyse.
  async function search(q) {
    const r = await get("api/funds/search?q=" + encodeURIComponent(q), {}, 15000);
    if (!r.ok) throw new Error("search unavailable");
    return (await r.json()).results || [];
  }
  const EQUITY_SHARE = { "Large Cap": .97, "Flexi Cap": .97, "Mid Cap": .96, "Small Cap": .95, "Value": .95, "ELSS": .97, "Thematic": .97, "Index": 1, "Balanced Advantage": .6, "Arbitrage": 0, "Corporate Bond": 0, "Overnight": 0, "Liquid": 0 };
  const TYPE = c => (["Arbitrage", "Corporate Bond", "Overnight", "Liquid"].includes(c) ? "debt" : c === "Balanced Advantage" ? "hybrid" : "equity");
  async function addScheme(code) {
    const id = "amfi-" + code;
    const have = CFG.funds.find(f => f.id === id);
    if (have) return have;
    const r = await get("api/funds/" + code, {}, 25000);
    if (!r.ok) throw new Error("scheme unavailable");
    const s = await r.json();
    const metal = /\b(gold|silver)\b/i.test(`${s.sebiCategory || ""} ${s.name || ""}`);
    const f = {
      id, name: s.name, amc: s.fundHouse || "", nj: !!s.nj, category: s.category, sebiCategory: s.sebiCategory || "",
      // Gold and silver ETFs / FoFs hold metal, not shares (AMFI files them under "Other Scheme").
      type: metal ? "gold" : TYPE(s.category), equity: metal ? 0 : EQUITY_SHARE[s.category] ?? .9, ter: CFG.categoryTER[s.category] ?? 1, terKnown: false,
      cagr1: s.cagr1, cagr3: s.cagr3 ?? s.cagr1 ?? 0, noRecord: s.cagr3 == null, // too new to compare over 3 years
      cagr5: s.cagr5, risk: "", top: [], isLive: true, asOf: s.navDate, stale: s.stale, amfiCode: code,
    };
    CFG.funds.push(f);
    return f;
  }

  // Switch ideas: the best real scheme by 3-year return in each SEBI category,
  // from any fund house, ranked from AMFI data by the server (/api/funds/top).
  // Stored as CFG.marketPicks[category] = fund id. With no live ranking the
  // engine names no scheme (see engine.js "Switch ideas").
  CFG.marketPicks = {};
  let picksPromise = null;
  function loadPicks() {
    if (OFFLINE) return Promise.resolve(CFG.marketPicks);
    if (picksPromise) return picksPromise;
    // Sector and theme funds are no swap for one another (pharma for IT), so none is named.
    const cats = Object.keys(CFG.categoryTER).filter(c => c !== "Thematic");
    picksPromise = Promise.all(cats.map(async cat => {
      try {
        const r = await get(`api/funds/top?period=3&n=1&category=${encodeURIComponent(cat === "Index" ? "Nifty 50" : cat)}`, {}, 8000);
        if (!r.ok) return;
        const j = await r.json();
        const s = j.state === "ready" && j.list && j.list[0];
        if (!s || s.cagr3 == null || !s.code) return;
        const id = "amfi-" + s.code;
        if (!CFG.funds.some(f => f.id === id)) CFG.funds.push({
          id, name: s.name, amc: s.amc || "", nj: /\bNJ\b/.test(s.amc || ""), category: cat, type: TYPE(cat),
          equity: EQUITY_SHARE[cat] ?? .9, ter: CFG.categoryTER[cat] ?? 1, terKnown: false,
          cagr1: s.cagr1, cagr3: s.cagr3, cagr5: s.cagr5, risk: "", top: [], isLive: true, asOf: s.navDate || j.asOf, amfiCode: s.code, marketPick: true,
        });
        CFG.marketPicks[cat] = id;
      } catch (_) { /* no live ranking for this category */ }
    })).then(() => {
      // A ranking still building (or unreachable) is asked for again next time.
      if (!Object.keys(CFG.marketPicks).length) picksPromise = null;
      return CFG.marketPicks;
    });
    return picksPromise;
  }

  // Growth chart data: index lines (index-fund NAVs) plus the NAV history of
  // each holding we can find on AMFI. Rejects when live data is unavailable;
  // the report then draws clearly labelled illustrative lines instead.
  const growthCache = {};
  function growth(holdings) {
    if (OFFLINE) return Promise.reject(new Error("offline"));
    const funds = [];
    for (const h of holdings) {
      const f = CFG.funds.find(x => x.id === h.id);
      if (!f) continue;
      if (f.amfiCode) funds.push({ id: f.id, code: f.amfiCode });
      else if (f.live) funds.push({ id: f.id, query: f.live });
    }
    const key = funds.map(x => x.id).sort().join(",");
    if (!growthCache[key]) growthCache[key] = get("api/growth", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ funds }),
    }, 30000).then(async r => {
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      if (!j.indices || !j.indices.nifty50) throw new Error("no index data");
      return j;
    }).catch(e => { delete growthCache[key]; throw e; });
    return growthCache[key];
  }

  root.XRayData = { load, loadPicks, search, addScheme, fmtDate, growth };
})(window);
