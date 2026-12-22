/* ==========================================================================
   NJ WealthGenix — configuration
   Everything a non-developer may want to change lives in this file.
   All fund figures below are ILLUSTRATIVE DEMO DATA for the hackathon.
   Replace them with live NAV / TER / return data before any real use.
   ========================================================================== */

window.XRAY_CONFIG = {
  brand: {
    name: "NJ WealthGenix",
    tagline: "Clear the path to your goals.",
  },

  // Where every "Invest" / "Get the app" button goes, by device:
  //   Android browser -> android, iPhone/iPad -> ios, desktop/laptop -> web.
  // TODO: replace with the exact NJ E-Wealth Play Store / App Store listings
  // and the NJ E-Wealth web login URL.
  appLinks: {
    android: "https://play.google.com/store/search?q=NJ%20E-Wealth&c=apps",
    ios: "https://apps.apple.com/in/search?term=NJ%20E-Wealth",
    web: "https://www.njwealth.in/",
  },

  // Benchmarks the rules engine compares each fund against (3-year CAGR, %).
  // Illustrative values. Update them from your data source before the demo.
  benchmarks: {
    equity: { name: "Nifty 50 TRI", cagr3: 12.0 },
    hybrid: { name: "CRISIL Hybrid 50+50 Moderate", cagr3: 10.0 },
    debt:   { name: "CRISIL Composite Bond", cagr3: 6.8 },
  },

  // Live data: the server looks these names up in AMFI's NAV data (via
  // mfapi.in) and replaces the illustrative returns with current ones.
  benchmarkLive: "UTI Nifty 50 Index Fund",

  // Reference sources shown on every report and passed to the AI.
  referenceSources: [
    { name: "SEBI: mutual fund regulations and scheme categorisation", url: "https://www.sebi.gov.in/" },
    { name: "AMFI: NAVs, scheme data and investor education", url: "https://www.amfiindia.com/" },
    { name: "NSE Indices: Nifty 50 methodology and factsheet", url: "https://www.niftyindices.com/" },
    { name: "Scheme SID/KIM and monthly factsheets (expense ratios, holdings)", url: "https://www.amfiindia.com/" },
    { name: "RBI: policy rates, G-sec yields and inflation (CPI)", url: "https://www.rbi.org.in/" },
    { name: "DICGC: deposit insurance up to ₹5 lakh per bank", url: "https://www.dicgc.org.in/" },
    { name: "NSE / BSE: stock prices, IPO issue details", url: "https://www.nseindia.com/" },
    { name: "SEBI-registered credit rating agencies (CRISIL, ICRA, CARE)", url: "https://www.sebi.gov.in/" },
    { name: "Income Tax Department: capital gains rates and Section 80C", url: "https://www.incometax.gov.in/" },
  ],

  // Reference rates for FDs and bonds. Illustrative: update from RBI before a demo.
  referenceRates: {
    asOf: "2026-12-01",
    inflation: 4.5,        // CPI inflation, % a year (RBI / MoSPI)
    taxSlab: 30,           // default income-tax slab for interest, % (investor can change it)
    dicgcLimit: 500000,    // DICGC deposit insurance per depositor per bank (Rs)
    gsec10y: 6.4,          // 10-year G-sec yield, % (RBI)
  },

  // Indian tax rules used by the Tax scan (Finance (No. 2) Act 2024, still in
  // force for FY 2026-27 as far as we know). Verify before each Budget.
  tax: {
    asOf: "2026-12-01",
    source: "Income Tax Department: capital gains on listed equity and equity mutual funds",
    url: "https://www.incometax.gov.in/",
    ltcgRate: 12.5,        // % on listed equity / equity MF gains held 12+ months
    stcgRate: 20,          // % on gains held under 12 months
    ltcgExemption: 125000, // tax-free long-term equity gains per year (Rs)
    equityLongYears: 1,
    goldLongYears: 2,
    sec80C: 150000,        // Section 80C limit, old regime only (Rs)
  },

  // NJ IndiaInvest's AMFI registration number. Holdings in a CAS with this
  // ARN as the advisor are treated as "held through NJ". Verify the number.
  njArn: "ARN-0155",

  // What NJ offers beyond mutual funds (shown as NJ alternatives).
  // Illustrative descriptions: confirm the exact products available on NJ E-Wealth.
  njProducts: {
    aaaBond: { name: "AAA-rated / government bonds via an NJ advisor", rating: "AAA", note: "Pick bonds that mature before your goal, with your NJ partner." },
    corpFD:  { name: "AAA-rated corporate FDs via an NJ advisor", rating: "AAA", note: "Spread deposits so each stays within insurance limits or is AAA-rated." },
    ipo:     { name: "Apply for IPOs through an NJ advisor", note: "Apply to IPOs with UPI through your NJ advisor, who sees your funds, bonds and FDs in one picture." },
  },

  // Expected long-run returns used for goal projections (% per year).
  expectedReturn: { equity: 12.0, debt: 7.0 },

  // Past falls of the Nifty 50, highest to lowest close (NSE Indices), used by
  // the report's crash test. fall = %.
  crashes: [
    { name: "2008 global financial crisis", fall: 60 },   // Jan to Oct 2008
    { name: "2020 Covid crash", fall: 38 },               // Jan to Mar 2020
    { name: "2024-25 correction", fall: 16 },             // Sep 2024 to Mar 2025
  ],

  // Free NJ advisor line shown on every "Contact an NJ advisor for free"
  // section and under chat replies when no named partner is assigned yet.
  // TODO: replace with NJ's real advisor helpline number. While it is a row of
  // zeros the site shows no "Call now" button.
  advisorLine: { name: "NJ advisor desk", phone: "+910000000000" },

  // The NJ partner shown on the report (demo persona, replace with a real
  // partner lookup by city / PIN code).
  partners: [
    { name: "Priya Shah", firm: "Shah Wealth Advisors", city: "Surat",
      arn: "ARN-000000", rating: 4.9, clients: 640, years: 11,
      phone: "+910000000000", whatsapp: "910000000000" },
    { name: "Rahul Mehta", firm: "Mehta Financial Services", city: "Mumbai",
      arn: "ARN-000001", rating: 4.8, clients: 520, years: 9,
      phone: "+910000000001", whatsapp: "910000000001" },
    { name: "Ananya Iyer", firm: "Iyer Investments", city: "Bengaluru",
      arn: "ARN-000002", rating: 4.9, clients: 410, years: 8,
      phone: "+910000000002", whatsapp: "910000000002" },
  ],

  // Category median expense ratios (%), used by the cost check.
  categoryTER: {
    "Large Cap": 0.95, "Flexi Cap": 0.95, "Mid Cap": 1.05, "Small Cap": 1.1,
    "Value": 1.0, "ELSS": 1.0, "Thematic": 1.2, "Index": 0.25,
    "Balanced Advantage": 1.0, "Arbitrage": 0.45, "Corporate Bond": 0.45,
    "Overnight": 0.12, "Liquid": 0.2,
  },

  // ------------------------------------------------------------------------
  // Fund universe. `nj: true` marks NJ Mutual Fund schemes.
  // equity = share of the fund in equities (0..1).
  // top = top-10 stock holdings, used for the overlap check.
  // ------------------------------------------------------------------------
  funds: [
    // ---------------------------- NJ schemes -------------------------------
    { id: "nj-flexi", live: "NJ Flexi Cap Fund", name: "NJ Flexi Cap Fund", amc: "NJ Mutual Fund", nj: true,
      category: "Flexi Cap", type: "equity", equity: 0.98, ter: 0.62, cagr1: 14.8, cagr3: 17.6, cagr5: 16.1, risk: "Very High",
      top: ["HDFC Bank","Infosys","TCS","HUL","ITC","Nestle","Bajaj Auto","Asian Paints","Pidilite","Coal India"] },
    { id: "nj-baf", live: "NJ Balanced Advantage Fund", name: "NJ Balanced Advantage Fund", amc: "NJ Mutual Fund", nj: true,
      category: "Balanced Advantage", type: "hybrid", equity: 0.6, ter: 0.58, cagr1: 10.9, cagr3: 13.4, cagr5: 12.0, risk: "Moderately High",
      top: ["Infosys","TCS","HUL","ITC","Nestle","Britannia","Colgate","Bajaj Auto","Hero Moto","Maruti"] },
    { id: "nj-elss", live: "NJ ELSS Tax Saver", name: "NJ ELSS Tax Saver Scheme", amc: "NJ Mutual Fund", nj: true,
      category: "ELSS", type: "equity", equity: 0.98, ter: 0.75, cagr1: 16.2, cagr3: 18.3, cagr5: 16.8, risk: "Very High",
      top: ["HDFC Bank","Infosys","TCS","Coal India","ITC","HCL Tech","Bajaj Auto","Nestle","Pidilite","Marico"] },
    { id: "nj-arb", live: "NJ Arbitrage Fund", name: "NJ Arbitrage Fund", amc: "NJ Mutual Fund", nj: true,
      category: "Arbitrage", type: "debt", equity: 0.0, ter: 0.26, cagr1: 7.1, cagr3: 7.2, cagr5: 6.4, risk: "Low",
      top: [] },
    { id: "nj-overnight", live: "NJ Overnight Fund", name: "NJ Overnight Fund", amc: "NJ Mutual Fund", nj: true,
      category: "Overnight", type: "debt", equity: 0.0, ter: 0.08, cagr1: 6.3, cagr3: 6.5, cagr5: 5.4, risk: "Low",
      top: [] },

    // ------------------------ Other AMCs (fictional) -----------------------
    { id: "apex-blue", name: "Apex Bluechip Fund", amc: "Apex MF", nj: false,
      category: "Large Cap", type: "equity", equity: 0.97, ter: 1.72, cagr1: 9.4, cagr3: 10.9, cagr5: 12.4, risk: "Very High",
      top: ["HDFC Bank","ICICI Bank","Reliance","Infosys","L&T","TCS","Axis Bank","Bharti Airtel","SBI","ITC"] },
    { id: "horizon-lc", name: "Horizon Large Cap Fund", amc: "Horizon MF", nj: false,
      category: "Large Cap", type: "equity", equity: 0.96, ter: 1.85, cagr1: 8.7, cagr3: 10.2, cagr5: 11.8, risk: "Very High",
      top: ["HDFC Bank","ICICI Bank","Reliance","Infosys","TCS","L&T","Bharti Airtel","Kotak Bank","SBI","Axis Bank"] },
    { id: "summit-100", name: "Summit Top 100 Fund", amc: "Summit MF", nj: false,
      category: "Large Cap", type: "equity", equity: 0.97, ter: 1.94, cagr1: 8.1, cagr3: 9.8, cagr5: 11.1, risk: "Very High",
      top: ["ICICI Bank","HDFC Bank","Reliance","Infosys","L&T","Axis Bank","Bharti Airtel","SBI","Kotak Bank","M&M"] },
    { id: "zenith-value", name: "Zenith Value Fund", amc: "Zenith MF", nj: false,
      category: "Value", type: "equity", equity: 0.95, ter: 2.21, cagr1: -3.2, cagr3: 2.1, cagr5: 5.6, risk: "Very High",
      top: ["Vodafone Idea","Yes Bank","IDFC First","PNB","Suzlon","GAIL","ONGC","NTPC","Coal India","Tata Steel"] },
    { id: "vertex-mid", name: "Vertex Midcap Opportunities", amc: "Vertex MF", nj: false,
      category: "Mid Cap", type: "equity", equity: 0.96, ter: 1.78, cagr1: 22.6, cagr3: 19.2, cagr5: 18.0, risk: "Very High",
      top: ["Persistent","Max Health","Cummins","Federal Bank","Indian Hotels","Coforge","Tube Inv","Voltas","AU Bank","Supreme Ind"] },
    { id: "pinnacle-small", name: "Pinnacle Small Cap Fund", amc: "Pinnacle MF", nj: false,
      category: "Small Cap", type: "equity", equity: 0.95, ter: 1.88, cagr1: 26.3, cagr3: 21.4, cagr5: 22.0, risk: "Very High",
      top: ["KPIT","Cyient","Radico","Kaynes","CDSL","Brigade","Sonata","KEI","Apar","Ratnamani"] },
    { id: "atlas-infra", name: "Atlas Infrastructure Fund", amc: "Atlas MF", nj: false,
      category: "Thematic", type: "equity", equity: 0.97, ter: 2.3, cagr1: 4.9, cagr3: 4.6, cagr5: 8.2, risk: "Very High",
      top: ["L&T","NTPC","Power Grid","Reliance","Bharti Airtel","Adani Ports","UltraTech","GAIL","ONGC","Tata Power"] },
    { id: "orbit-n50", name: "Orbit Nifty 50 Index Fund", amc: "Orbit MF", nj: false,
      category: "Index", type: "equity", equity: 1.0, ter: 0.2, cagr1: 10.6, cagr3: 11.8, cagr5: 13.6, risk: "Very High",
      top: ["HDFC Bank","ICICI Bank","Reliance","Infosys","ITC","TCS","L&T","Bharti Airtel","Axis Bank","SBI"] },
    { id: "crest-elss", name: "Crest Tax Saver Fund", amc: "Crest MF", nj: false,
      category: "ELSS", type: "equity", equity: 0.97, ter: 1.95, cagr1: 7.5, cagr3: 8.4, cagr5: 10.2, risk: "Very High",
      top: ["HDFC Bank","ICICI Bank","Reliance","Infosys","Axis Bank","L&T","SBI","TCS","M&M","Kotak Bank"] },
    { id: "meridian-cb", name: "Meridian Corporate Bond Fund", amc: "Meridian MF", nj: false,
      category: "Corporate Bond", type: "debt", equity: 0.0, ter: 0.72, cagr1: 7.4, cagr3: 6.1, cagr5: 6.6, risk: "Moderate",
      top: [] },
    { id: "harbor-bal", name: "Harbor Balanced Advantage Fund", amc: "Harbor MF", nj: false,
      category: "Balanced Advantage", type: "hybrid", equity: 0.65, ter: 1.9, cagr1: 8.2, cagr3: 8.9, cagr5: 9.4, risk: "Moderately High",
      top: ["HDFC Bank","ICICI Bank","Reliance","Infosys","TCS","L&T","SBI","ITC","Axis Bank","NTPC"] },
  ],

  // Business funnel shown in the "For NJ" section. Illustrative planning
  // assumptions, not results. Change them to match NJ's own numbers.
  business: {
    xrays: 10000,          // scans completed
    callRate: 0.15,        // share that book a partner call
    clientRate: 0.20,      // share of calls that become NJ clients
    avgAumMoved: 800000,   // average AUM moved to NJ per new client (Rs)
  },

  // Switch ideas come from live AMFI data (js/data.js loadPicks -> marketPicks),
  // from any fund house. No NJ scheme is hard-wired as the answer.

  // ------------------------------------------------------------------------
  // Mock MF Central response (hackathon demo of the MF Central consent flow;
  // the key is still called aaMock, from when this was an Account Aggregator).
  // MF Central returns mutual funds only (CAMS + KFintech folios). A real
  // integration replaces this with the user's own MF data.
  // ------------------------------------------------------------------------
  aaMock: {
    age: 34, city: "", goal: { name: "Home down payment", amount: 5000000, years: 3 }, sip: 25000,
    holdings: [
      { fund: "apex-blue",      invested: 350000, value: 432000, years: 3 },
      { fund: "horizon-lc",     invested: 300000, value: 362000, years: 3 },
      { fund: "summit-100",     invested: 250000, value: 296000, years: 3 },
      { fund: "pinnacle-small", invested: 150000, value: 228000, years: 3 },
      { fund: "meridian-cb",    invested: 300000, value: 318000, years: 1 },
      { fund: "vertex-mid",     invested: 200000, value: 236000, years: 2 },
    ],
  },

  // ------------------------------------------------------------------------
  // Test fixtures: rules-engine docs, backend parity cases and role tests.
  // Not shown anywhere in the UI.
  // ------------------------------------------------------------------------
  samples: [
    {
      id: "riya", name: "Riya Kapoor", age: 32, city: "Surat", avatar: "RK",
      tagline: "Not an NJ client. 5 funds across 3 apps.",
      goal: { name: "Home down payment", amount: 5000000, years: 3 },
      sip: 25000,
      holdings: [
        { fund: "apex-blue",      invested: 350000, value: 432000, years: 3 },
        { fund: "horizon-lc",     invested: 300000, value: 362000, years: 3 },
        { fund: "summit-100",     invested: 250000, value: 296000, years: 3 },
        { fund: "zenith-value",   invested: 200000, value: 211000, years: 3 },
        { fund: "pinnacle-small", invested: 150000, value: 228000, years: 3 },
      ],
    },
    {
      id: "arjun", name: "Arjun Desai", age: 45, city: "Mumbai", avatar: "AD",
      tagline: "Existing NJ client. Retirement in 15 years.",
      goal: { name: "Retirement corpus", amount: 30000000, years: 15 },
      sip: 60000,
      holdings: [
        { fund: "nj-flexi",  invested: 1200000, value: 1780000, years: 3 },
        { fund: "nj-elss",   invested: 450000,  value: 690000,  years: 3 },
        { fund: "nj-baf",    invested: 800000,  value: 1030000, years: 3 },
        { fund: "nj-arb",    invested: 400000,  value: 455000,  years: 2 },
      ],
    },
    {
      id: "meera", name: "Meera Nair", age: 38, city: "Bengaluru", avatar: "MN",
      tagline: "Mixed: one NJ fund plus 4 others.",
      goal: { name: "Child's education", amount: 12000000, years: 8 },
      sip: 30000,
      holdings: [
        { fund: "nj-flexi",     invested: 400000, value: 560000, years: 3 },
        { fund: "vertex-mid",   invested: 300000, value: 470000, years: 3 },
        { fund: "atlas-infra",  invested: 250000, value: 268000, years: 3 },
        { fund: "crest-elss",   invested: 150000, value: 186000, years: 3 },
        { fund: "meridian-cb",  invested: 300000, value: 352000, years: 3 },
      ],
    },
    {
      id: "vikram", name: "Vikram Shah", age: 51, city: "Surat", avatar: "VS",
      tagline: "Not with NJ. FDs, bonds, IPOs, shares and gold.",
      goal: { name: "Retirement corpus", amount: 15000000, years: 6 },
      sip: 40000, taxSlab: 30,
      holdings: [
        { kind: "fd", name: "Big Bank FD", issuer: "Big Bank", rating: "Bank", rate: 6.25, maturity: 3, invested: 900000, value: 956000, years: 1 },
        { kind: "fd", name: "Sunrise Finance FD", issuer: "Sunrise Finance", rating: "A", rate: 9.1, maturity: 3, invested: 400000, value: 436000, years: 1 },
        { kind: "bond", name: "Coastal Infra 10.5% bond", issuer: "Coastal Infra", rating: "BBB", rate: 10.5, maturity: 9, invested: 500000, value: 505000, years: 1 },
        { kind: "stock", name: "HDFC Bank", invested: 600000, value: 820000, years: 3 },
        { kind: "ipo", name: "Zentra Foods IPO", invested: 150000, value: 118000, years: 1 },
        { kind: "ipo", name: "Novalink Tech IPO", invested: 150000, value: 196000, years: 1 },
        { fund: "apex-blue", invested: 500000, value: 610000, years: 3 },
        { kind: "gold", name: "Physical gold", invested: 300000, value: 420000, years: 3 },
      ],
    },
  ],
};
