const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const fa = require("react-icons/fa");
const { applyTheme } = require(process.env.APPLY_THEME || "./apply_theme.js");

const OUT = process.argv[2] || "deck.pptx";

const HEX = {
  bg: "FFFFFF", card: "F1F5F9", card2: "CBD5E1", white: "0F172A", muted: "475569", tint: "E6F6FA", line: "E2E8F0",
  cyan: "0891B2", amber: "D97706", green: "059669", red: "DC2626", blue: "2563EB", violet: "7C3AED",
};
const THEME = {
  name: "NJ Wealth X-Ray",
  headFontFace: "Arial",
  bodyFontFace: "Calibri",
  colors: {
    dk1: HEX.white, lt1: HEX.bg, dk2: HEX.muted, lt2: HEX.card,
    accent1: HEX.cyan, accent2: HEX.amber, accent3: HEX.green, accent4: HEX.red,
    accent5: HEX.blue, accent6: HEX.violet, hlink: HEX.cyan, folHlink: HEX.violet,
  },
};

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5
pres.title = "NJ Wealth X-Ray";
pres.subject = "Hackathon pitch deck";
pres.author = "jenil";
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
const C = pres.SchemeColor;
const W = 13.333, M = 0.6;
const BG = C.background1, CARD = C.background2, WHITE = C.text1, MUTED = C.text2;
const CYAN = C.accent1, AMBER = C.accent2, GREEN = C.accent3, RED = C.accent4, BLUE = C.accent5, VIOLET = C.accent6;

pres.defineSlideMaster({
  title: "COVER",
  background: { color: HEX.bg },
  objects: [],
});
pres.defineSlideMaster({
  title: "CONTENT",
  background: { color: HEX.bg },
  objects: [
    { placeholder: { options: { name: "kicker", type: "body", x: M, y: 0.35, w: 9, h: 0.35, fontSize: 13, bold: true, color: CYAN, charSpacing: 2, margin: 0, valign: "middle" }, text: "" } },
    { placeholder: { options: { name: "title", type: "title", x: M, y: 0.7, w: W - 2 * M, h: 0.85, fontSize: 36, bold: true, color: WHITE, fontFace: "Arial", margin: 0, valign: "middle", align: "left" }, text: "" } },
    { text: { text: "NJ Wealth X-Ray  ·  Pitch to NJ leadership", options: { x: M, y: 7.0, w: 6, h: 0.3, fontSize: 10, color: MUTED, margin: 0, isTextBox: true } } },
  ],
  slideNumber: { x: W - M - 0.6, y: 7.0, w: 0.6, h: 0.3, fontSize: 10, color: HEX.muted, align: "right" },
});

// ---------- helpers ----------
const iconCache = {};
async function icon(name, color) {
  const key = name + color;
  if (iconCache[key]) return iconCache[key];
  const svg = ReactDOMServer.renderToStaticMarkup(React.createElement(fa[name], { color: "#" + color, size: 256 }));
  const buf = await sharp(Buffer.from(svg)).resize(256, 256).png().toBuffer();
  return (iconCache[key] = "image/png;base64," + buf.toString("base64"));
}
function card(s, x, y, w, h, fill, name) {
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.12, fill: { color: fill || CARD }, line: { color: HEX.line, width: 0.75 }, objectName: name || "card" });
}
async function iconBubble(s, name, color, x, y, d) {
  s.addShape(pres.shapes.OVAL, { x, y, w: d, h: d, fill: { color, transparency: 80 }, line: { color, width: 1.25 }, objectName: "icon circle" });
  const p = d * 0.27;
  s.addImage({ data: await icon(name, THEME.colors[{ [CYAN]: "accent1", [AMBER]: "accent2", [GREEN]: "accent3", [RED]: "accent4", [BLUE]: "accent5", [VIOLET]: "accent6", [WHITE]: "dk1" }[color]]), x: x + p, y: y + p, w: d - 2 * p, h: d - 2 * p, altText: name });
}
function T(s, text, o) { s.addText(text, Object.assign({ isTextBox: true, margin: 0, color: WHITE, fontSize: 15, valign: "top" }, o)); }
function arrow(s, x, y, w, color) {
  s.addShape(pres.shapes.RIGHT_ARROW, { x, y, w, h: 0.32, fill: { color: color || MUTED }, line: { type: "none" }, objectName: "arrow" });
}
function content(section, kicker, title) {
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: section });
  s.addText(kicker.toUpperCase(), { placeholder: "kicker" });
  s.addText(title, { placeholder: "title" });
  return s;
}
function scoreRing(s, x, y, d, score) {
  s.addChart(pres.charts.DOUGHNUT, [{ name: "Score", labels: ["Score", "Gap"], values: [score, 100 - score] }], {
    x, y, w: d, h: d, holeSize: 78, chartColors: [HEX.amber, HEX.card2], showLegend: false, showValue: false,
    showPercent: false, showLabel: false, dataBorder: { pt: 0, color: HEX.bg }, firstSliceAng: 0,
    altText: `Wealth Health Score ${score} out of 100`,
  });
  T(s, [
    { text: String(score), options: { fontSize: d * 17, bold: true, color: WHITE, breakLine: true } },
    { text: "out of 100", options: { fontSize: 11, color: MUTED } },
  ], { x: x + d * 0.25, y: y + d * 0.3, w: d * 0.5, h: d * 0.4, align: "center", valign: "middle", fontFace: "Arial" });
}

(async () => {
  // ===== 1. Cover =====
  pres.addSection({ title: "Opening" });
  let s = pres.addSlide({ masterName: "COVER", sectionTitle: "Opening" });
  T(s, "PITCH TO NJ LEADERSHIP  ·  DEC 2026", { x: M + 0.1, y: 1.3, w: 7, h: 0.35, fontSize: 13, bold: true, color: CYAN, charSpacing: 2 });
  T(s, "NJ Wealth X-Ray", { x: M + 0.1, y: 1.8, w: 7.4, h: 1.2, fontSize: 60, bold: true, fontFace: "Arial", valign: "middle" });
  T(s, "A free AI portfolio check-up that turns non-NJ investors into NJ clients", { x: M + 0.1, y: 3.1, w: 7.2, h: 0.9, fontSize: 24, color: MUTED });
  T(s, "See what your portfolio is hiding.", { x: M + 0.1, y: 4.25, w: 7, h: 0.5, fontSize: 22, italic: true, color: AMBER });
  T(s, "Free scan  ·  Account Aggregator or manual entry  ·  Self-hosted Qwen", { x: M + 0.1, y: 5.9, w: 7.5, h: 0.4, fontSize: 14, color: MUTED });
  card(s, 8.4, 0.95, 4.3, 5.6, CARD, "score preview card");
  T(s, "WEALTH HEALTH SCORE", { x: 8.4, y: 1.25, w: 4.3, h: 0.3, fontSize: 12, bold: true, color: MUTED, align: "center", charSpacing: 2 });
  scoreRing(s, 9.25, 1.7, 2.6, 54);
  const leaks = [["Rs 18,000 a year in extra cost", RED], ["3 funds overlap heavily", AMBER], ["Goal only 62% funded", AMBER]];
  for (let i = 0; i < leaks.length; i++) {
    const y = 4.55 + i * 0.6;
    s.addShape(pres.shapes.OVAL, { x: 8.8, y: y + 0.14, w: 0.18, h: 0.18, fill: { color: leaks[i][1] }, line: { type: "none" }, objectName: "status dot" });
    T(s, leaks[i][0], { x: 9.15, y, w: 3.4, h: 0.45, fontSize: 15, valign: "middle" });
  }
  s.addNotes("NJ Wealth X-Ray is a client acquisition engine for NJ. Any investor gets a free AI health check of the mutual funds they hold elsewhere, and every finding leads to an NJ partner or an NJ E-Wealth investment. The card on the right is what Riya, our demo investor, sees: a score of 54 and her three biggest money leaks.");

  // ===== Plain answer =====
  s = content("Opening", "In one line", "X-Ray is a client acquisition engine for NJ");
  const aci = [
    ["FaMagnet", CYAN, "1  Attract", "A free X-Ray draws in investors whose money sits outside NJ: direct plans, other apps, other distributors."],
    ["FaStethoscope", AMBER, "2  Diagnose", "Their own numbers show what NJ can fix: high cost, overlapping funds, laggards and goal gaps."],
    ["FaHandshake", GREEN, "3  Convert", "Every finding routes to an NJ partner call or an Invest button that opens the NJ E-Wealth app."],
  ];
  const aw3 = (W - 2 * M - 2 * 0.6) / 3;
  for (let i = 0; i < 3; i++) {
    const x = M + i * (aw3 + 0.6);
    card(s, x, 1.9, aw3, 3.5);
    await iconBubble(s, aci[i][0], aci[i][1], x + 0.4, 2.25, 0.9);
    T(s, aci[i][2], { x: x + 0.4, y: 3.35, w: aw3 - 0.8, h: 0.55, fontSize: 24, bold: true, fontFace: "Arial", color: aci[i][1] });
    T(s, aci[i][3], { x: x + 0.4, y: 3.95, w: aw3 - 0.8, h: 1.3, fontSize: 15, color: MUTED });
    if (i < 2) arrow(s, x + aw3 + 0.12, 3.5, 0.36, MUTED);
  }
  card(s, M, 5.75, W - 2 * M, 0.85, HEX.tint);
  T(s, [
    { text: "What NJ gets: ", options: { bold: true, color: AMBER } },
    { text: "new clients, AUM moved from other platforms, and partners who never make a cold call." },
  ], { x: M + 0.4, y: 5.75, w: W - 2 * M - 0.8, h: 0.85, fontSize: 18, valign: "middle" });
  s.addNotes("Let us be direct about the purpose. The investor sees a free health check. For NJ, it is a funnel: attract investors who are not NJ clients, diagnose their portfolio with their own numbers, and convert each finding into an NJ partner conversation or an investment through NJ E-Wealth.");

  // ===== 2. Problem =====
  pres.addSection({ title: "Problem and idea" });
  s = content("Problem and idea", "The problem", "Investors can't see their leaks; NJ can't reach them");
  const probs = [
    ["FaLayerGroup", BLUE, "Scattered", "Funds sit across several apps and direct plans, so nobody sees the whole picture."],
    ["FaEyeSlash", AMBER, "Invisible", "Real returns, total costs and goal progress are unknown to most investors."],
    ["FaUserTie", VIOLET, "Cold outreach", "NJ partners lack a personal, data-backed reason to start a conversation."],
  ];
  const pw = (W - 2 * M - 2 * 0.4) / 3;
  for (let i = 0; i < 3; i++) {
    const x = M + i * (pw + 0.4);
    card(s, x, 1.9, pw, 3.4);
    await iconBubble(s, probs[i][0], probs[i][1], x + 0.4, 2.25, 0.9);
    T(s, probs[i][2], { x: x + 0.4, y: 3.35, w: pw - 0.8, h: 0.5, fontSize: 22, bold: true, fontFace: "Arial" });
    T(s, probs[i][3], { x: x + 0.4, y: 3.9, w: pw - 0.8, h: 1.2, fontSize: 16, color: MUTED });
  }
  card(s, M, 5.65, W - 2 * M, 0.95, HEX.tint);
  T(s, [
    { text: "The X-Ray fixes both sides: ", options: { bold: true, color: CYAN } },
    { text: "the investor gets value first, and the partner gets a warm, informed lead." },
  ], { x: M + 0.4, y: 5.65, w: W - 2 * M - 0.8, h: 0.95, fontSize: 18, valign: "middle" });
  s.addNotes("Most investors hold funds outside NJ and we have no way to start a conversation with them. Investors spread across apps and direct plans rarely know their real returns, costs or goal progress. At the same time, NJ partners need a personal reason to start a conversation. The X-Ray solves both.");

  // ===== 3. Idea =====
  s = content("Problem and idea", "The idea", "Free for the investor, a new client for NJ");
  card(s, M, 1.9, 5.2, 4.7);
  await iconBubble(s, "FaXRay", CYAN, M + 0.4, 2.25, 0.9);
  T(s, "The investor gets a free scan. NJ gets a qualified lead.", { x: M + 0.4, y: 3.4, w: 4.4, h: 1.4, fontSize: 19, bold: true });
  T(s, "We do not hide the goal from ourselves: every finding is designed to end in an NJ partner conversation or an NJ E-Wealth investment.", { x: M + 0.4, y: 4.85, w: 4.4, h: 1.5, fontSize: 15, color: MUTED });
  const why = [
    ["FaSearch", CYAN, "Instant metaphor", "Everyone knows an X-ray reveals what is hidden: costs, overlap and risk."],
    ["FaHeartbeat", GREEN, "Why it converts", "People ignore “Switch to NJ” but act on their own losses."],
    ["FaUserMd", AMBER, "Diagnosis leads to a doctor", "The report naturally ends with an NJ partner."],
    ["FaTag", VIOLET, "Short and brandable", "Sits beside NJ E-Wealth and grows into Insurance or Loan X-Ray."],
  ];
  const gx = M + 5.6, gw = (W - M - gx - 0.3) / 2, gh = 2.2;
  for (let i = 0; i < 4; i++) {
    const x = gx + (i % 2) * (gw + 0.3), y = 1.9 + Math.floor(i / 2) * (gh + 0.3);
    card(s, x, y, gw, gh);
    await iconBubble(s, why[i][0], why[i][1], x + 0.3, y + 0.3, 0.6);
    T(s, why[i][2], { x: x + 1.05, y: y + 0.3, w: gw - 1.3, h: 0.6, fontSize: 17, bold: true, valign: "middle" });
    T(s, why[i][3], { x: x + 0.3, y: y + 1.05, w: gw - 0.6, h: 1.0, fontSize: 15, color: MUTED });
  }
  s.addNotes("The product is about conversion, but the investor-facing title sells their benefit, seeing clearly. People ignore a sales pitch but act when they see their own money leaking. That is why this converts better than an ad.");

  // ===== 4. How it works =====
  pres.addSection({ title: "Product" });
  s = content("Product", "How it works", "From free scan to NJ client in eight steps");
  const rows = [
    { label: "SELF-SERVICE  ·  FULLY AUTOMATED", color: CYAN, steps: [
      ["FaLink", "Connect", "Account Aggregator with consent, or manual entry"],
      ["FaCogs", "Scan", "Rules engine checks cost, overlap, returns, allocation, goals"],
      ["FaRobot", "Explain", "Self-hosted Qwen writes plain-language insights"],
      ["FaClipboardCheck", "Report", "Wealth Health Score and top 3 actions"],
    ] },
    { label: "NJ PARTNER TAKES OVER  ·  WARM LEAD", color: AMBER, steps: [
      ["FaHandPointer", "Tap", "“Fix with an NJ partner” or “Invest”"],
      ["FaBell", "Lead arrives", "Partner app gets the report and talking points"],
      ["FaComments", "Conversation", "Partner calls with a data-backed reason"],
      ["FaMobileAlt", "Invest", "Investor transacts in the NJ E-Wealth app"],
    ] },
  ];
  const sw = 2.55, sg = (W - 2 * M - 4 * sw) / 3;
  for (let r = 0; r < 2; r++) {
    const y0 = 1.85 + r * 2.55;
    T(s, rows[r].label, { x: M, y: y0, w: 8, h: 0.3, fontSize: 12, bold: true, color: rows[r].color, charSpacing: 2 });
    for (let i = 0; i < 4; i++) {
      const x = M + i * (sw + sg), y = y0 + 0.4;
      card(s, x, y, sw, 1.85);
      await iconBubble(s, rows[r].steps[i][0], rows[r].color, x + 0.25, y + 0.25, 0.6);
      T(s, rows[r].steps[i][1], { x: x + 1.0, y: y + 0.25, w: sw - 1.15, h: 0.6, fontSize: 18, bold: true, valign: "middle" });
      T(s, rows[r].steps[i][2], { x: x + 0.25, y: y + 0.95, w: sw - 0.45, h: 0.85, fontSize: 14, color: MUTED });
      if (i < 3) arrow(s, x + sw + (sg - 0.4) / 2, y + 0.77, 0.4, rows[r].color);
    }
  }
  s.addNotes("The top row is self-service and fully automated. The bottom row is where the NJ partner takes over with a warm, informed lead. The investor only meets NJ after they have seen what's wrong.");

  // ===== 5. Five checks =====
  s = content("Product", "What the X-Ray checks", "Five checks find the money leaks");
  const checks = [
    ["FaRupeeSign", RED, "Cost", "“Your funds cost about Rs 18,000 a year more than cheaper options.”"],
    ["FaClone", AMBER, "Overlap", "“3 of your 5 large-cap funds hold mostly the same stocks.”"],
    ["FaChartLine", BLUE, "Performance", "“2 funds have trailed their benchmark for 3 years.”"],
    ["FaBalanceScale", VIOLET, "Allocation", "“You are 90% equity, but your goal is 2 years away.”"],
    ["FaBullseye", GREEN, "Goal gap", "“At current SIPs you reach 62% of your child's education goal.”"],
  ];
  for (let i = 0; i < 5; i++) {
    const y = 1.8 + i * 0.95;
    card(s, M, y, W - 2 * M, 0.8);
    await iconBubble(s, checks[i][0], checks[i][1], M + 0.25, y + 0.12, 0.56);
    T(s, checks[i][2], { x: M + 1.05, y, w: 2.4, h: 0.8, fontSize: 19, bold: true, valign: "middle" });
    T(s, checks[i][3], { x: M + 3.5, y, w: W - 2 * M - 3.8, h: 0.8, fontSize: 17, color: MUTED, valign: "middle", italic: true });
  }
  T(s, "Numbers come from the rules engine; Qwen explains them in plain language. Rs figures are demo examples.", { x: M, y: 6.6, w: W - 2 * M, h: 0.3, fontSize: 12, color: MUTED });
  s.addNotes("Each check is a deterministic rule in Python. The AI never invents a number; it only explains the numbers the rules produce.");

  // ===== 6. Score =====
  s = content("Product", "The output", "One score, three actions");
  card(s, M, 1.85, 4.6, 4.85);
  T(s, "WEALTH HEALTH SCORE", { x: M, y: 2.1, w: 4.6, h: 0.3, fontSize: 12, bold: true, color: MUTED, align: "center", charSpacing: 2 });
  scoreRing(s, M + 0.8, 2.55, 3.0, 54);
  T(s, "Riya's portfolio needs attention", { x: M, y: 5.8, w: 4.6, h: 0.5, fontSize: 16, color: AMBER, align: "center", bold: true });
  const acts = [
    ["Replace 2 funds that trailed their benchmark for 3 years", "Performance"],
    ["Consolidate 3 overlapping large-cap funds to cut cost", "Overlap and cost"],
    ["Shift toward debt and raise the SIP for the 2-year goal", "Allocation and goal gap"],
  ];
  const ax = M + 5.0, aw = W - M - ax;
  for (let i = 0; i < 3; i++) {
    const y = 1.85 + i * 1.05;
    card(s, ax, y, aw, 0.9);
    s.addShape(pres.shapes.OVAL, { x: ax + 0.25, y: y + 0.17, w: 0.56, h: 0.56, fill: { color: CYAN }, line: { type: "none" }, objectName: "number" });
    T(s, String(i + 1), { x: ax + 0.25, y: y + 0.17, w: 0.56, h: 0.56, fontSize: 18, bold: true, color: BG, align: "center", valign: "middle" });
    T(s, [{ text: acts[i][0], options: { fontSize: 17, bold: true, breakLine: true } }, { text: acts[i][1], options: { fontSize: 13, color: MUTED } }], { x: ax + 1.05, y: y + 0.08, w: aw - 1.3, h: 0.75, valign: "middle" });
  }
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: ax, y: 5.2, w: 4.3, h: 0.75, rectRadius: 0.37, fill: { color: AMBER }, line: { type: "none" }, objectName: "CTA button" });
  T(s, "Fix this with an NJ partner", { x: ax, y: 5.2, w: 4.3, h: 0.75, fontSize: 18, bold: true, color: BG, align: "center", valign: "middle" });
  T(s, "One-tap call booking. The partner sees the same report.", { x: ax + 4.6, y: 5.2, w: aw - 4.6, h: 0.75, fontSize: 14, color: MUTED, valign: "middle" });
  T(s, "Every report carries SEBI/AMFI disclaimers: these are insights, not advice.", { x: ax, y: 6.2, w: aw, h: 0.35, fontSize: 12, color: MUTED });
  s.addNotes("The output is a single Wealth Health Score from 0 to 100 and the top three actions, ending with one call to action: fix this with an NJ partner.");

  // ===== 7. NJ vs non-NJ =====
  s = content("Product", "Personalised replies", "Built to convert: the reply follows the money");
  const cw = (W - 2 * M - 0.4) / 2;
  const cols = [
    { x: M, color: GREEN, icon: "FaCheckCircle", head: "Funds held with NJ", tone: "Positive reply: reinforce and grow", items: [
      "Confirms what is working: “Your NJ funds beat Nifty 50 over 3 years”",
      "Shows goal progress the NJ funds are driving",
      "Suggests a top-up SIP through the same NJ partner",
    ] },
    { x: M + cw + 0.4, color: AMBER, icon: "FaExclamationTriangle", head: "Funds held elsewhere", tone: "Honest reply: show the gap, offer the fix", items: [
      "Compares each fund with Nifty 50: “2% a year vs Nifty 50's ~7%”",
      "Names an NJ partner to contact for a portfolio review",
      "Lists better-performing schemes, each with an Invest button",
      "Invest opens the NJ E-Wealth app in the App Store or Play Store",
    ] },
  ];
  for (const c of cols) {
    card(s, c.x, 1.85, cw, 4.85);
    await iconBubble(s, c.icon, c.color, c.x + 0.35, 2.15, 0.7);
    T(s, c.head, { x: c.x + 1.25, y: 2.1, w: cw - 1.5, h: 0.45, fontSize: 22, bold: true, fontFace: "Arial" });
    T(s, c.tone, { x: c.x + 1.25, y: 2.55, w: cw - 1.5, h: 0.4, fontSize: 15, color: c.color, bold: true });
    T(s, c.items.map((t, i) => ({ text: t, options: { bullet: { indent: 18 }, breakLine: i < c.items.length - 1 } })), { x: c.x + 0.35, y: 3.3, w: cw - 0.7, h: 3.2, fontSize: 18, color: WHITE, paraSpaceAfter: 16 });
  }
  s.addNotes("This is the conversion engine. The same scan speaks differently depending on where each fund is held. NJ holdings get a positive, reinforcing reply. Non-NJ holdings are compared honestly against Nifty 50, and the investor gets a partner to call and better schemes with an Invest button that deep-links to the NJ E-Wealth app.");

  // ===== 8. Benchmark chart =====
  s = content("Product", "Example finding", "One fund trails Nifty 50 by 5 points a year");
  card(s, M, 1.85, 7.6, 4.85);
  const labels = ["Large-cap fund A", "Flexi-cap fund B", "Large-cap fund C", "Mid-cap fund D", "Nifty 50"];
  const vals = [2.0, 4.6, 7.4, 8.1, 7.0];
  s.addChart(pres.charts.BAR, [{ name: "3-year annualised return (%)", labels, values: vals }], {
    x: M + 0.2, y: 1.95, w: 7.2, h: 4.6, barDir: "bar", chartColors: [HEX.red, HEX.amber, HEX.cyan, HEX.cyan, "94A3B8"],
    showTitle: true, title: "3-year annualised return (%), illustrative", titleColor: HEX.white, titleFontSize: 14, titleFontFace: "+mn-lt",
    showValue: true, dataLabelPosition: "outEnd", dataLabelColor: HEX.white, dataLabelFontSize: 13, dataLabelFontFace: "+mn-lt", dataLabelFormatCode: "0.0\"%\"",
    catAxisLabelColor: HEX.muted, catAxisLabelFontSize: 13, catAxisLabelFontFace: "+mn-lt", catAxisOrientation: "maxMin",
    valAxisHidden: true, valGridLine: { style: "none" }, catGridLine: { style: "none" }, valAxisMinVal: 0, valAxisMaxVal: 10,
    showLegend: false, barGapWidthPct: 60, catAxisLineShow: false, altText: "Fund A 2%, Fund B 4.6%, Fund C 7.4%, Fund D 8.1%, Nifty 50 7%",
  });
  const rx = M + 8.0, rw = W - M - rx;
  card(s, rx, 1.85, rw, 4.85);
  T(s, "WHAT THE INVESTOR READS", { x: rx + 0.35, y: 2.1, w: rw - 0.7, h: 0.3, fontSize: 12, bold: true, color: CYAN, charSpacing: 2 });
  T(s, "“Fund A returned about 2% a year while Nifty 50 averaged about 7%. That gap costs you roughly Rs 5,000 a year on every Rs 1 lakh.”", { x: rx + 0.35, y: 2.55, w: rw - 0.7, h: 1.9, fontSize: 16, italic: true });
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: rx + 0.35, y: 4.6, w: rw - 0.7, h: 0.6, rectRadius: 0.3, fill: { color: CYAN }, line: { type: "none" }, objectName: "Invest button" });
  T(s, "Invest in a better scheme", { x: rx + 0.35, y: 4.6, w: rw - 0.7, h: 0.6, fontSize: 16, bold: true, color: BG, align: "center", valign: "middle" });
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: rx + 0.35, y: 5.35, w: rw - 0.7, h: 0.6, rectRadius: 0.3, fill: { color: CARD }, line: { color: AMBER, width: 1.5 }, objectName: "Partner button" });
  T(s, "Talk to an NJ partner", { x: rx + 0.35, y: 5.35, w: rw - 0.7, h: 0.6, fontSize: 16, bold: true, color: AMBER, align: "center", valign: "middle" });
  T(s, "Opens NJ E-Wealth in the app store", { x: rx + 0.35, y: 6.1, w: rw - 0.7, h: 0.35, fontSize: 12, color: MUTED, align: "center" });
  s.addNotes("Illustrative demo data. The rules engine compares each fund's 3-year annualised return with its benchmark. Fund A trails Nifty 50 by about 5 percentage points a year, so the reply shows the gap in rupees and offers two buttons.");

  // ===== Who we attract =====
  pres.addSection({ title: "Conversion" });
  s = content("Conversion", "Who we attract", "Built to pull in high-value investors");
  const seg = [
    ["FaUserGraduate", CYAN, "Direct-plan DIY investors", "Large portfolios with no advisor, often with goal gaps they don't see."],
    ["FaLayerGroup", BLUE, "Multi-app investors", "Funds across 3+ apps, heavy overlap and hidden cost."],
    ["FaArrowDown", RED, "Holders of laggards", "Funds that trailed their benchmark for 3 years."],
    ["FaHome", GREEN, "Goal-driven families", "Child education or retirement goals that are off track."],
  ];
  const sgw = (7.3 - 0.3) / 2, sgh = 2.2;
  for (let i = 0; i < 4; i++) {
    const x = M + (i % 2) * (sgw + 0.3), y = 1.9 + Math.floor(i / 2) * (sgh + 0.3);
    card(s, x, y, sgw, sgh);
    await iconBubble(s, seg[i][0], seg[i][1], x + 0.3, y + 0.3, 0.65);
    T(s, seg[i][2], { x: x + 0.3, y: y + 1.05, w: sgw - 0.6, h: 0.45, fontSize: 17, bold: true });
    T(s, seg[i][3], { x: x + 0.3, y: y + 1.5, w: sgw - 0.6, h: 0.65, fontSize: 14, color: MUTED });
  }
  const lx = M + 7.6, lw = W - M - lx;
  card(s, lx, 1.9, lw, 4.7);
  T(s, "LEAD PRIORITY (PROPOSED)", { x: lx + 0.35, y: 2.15, w: lw - 0.7, h: 0.3, fontSize: 12, bold: true, color: CYAN, charSpacing: 2 });
  T(s, "Partners call the most valuable leads first", { x: lx + 0.35, y: 2.5, w: lw - 0.7, h: 0.8, fontSize: 18, bold: true });
  const pri = [["Hot", RED, "Big portfolio, big fixable leak, near goal"], ["Warm", AMBER, "Mid portfolio or one clear leak"], ["Nurture", BLUE, "Small or healthy: send tips, re-scan later"]];
  for (let i = 0; i < 3; i++) {
    const y = 3.5 + i * 0.95;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: lx + 0.35, y, w: 1.3, h: 0.5, rectRadius: 0.25, fill: { color: pri[i][1] }, line: { type: "none" }, objectName: "priority tag" });
    T(s, pri[i][0], { x: lx + 0.35, y, w: 1.3, h: 0.5, fontSize: 15, bold: true, color: BG, align: "center", valign: "middle" });
    T(s, pri[i][2], { x: lx + 1.85, y: y - 0.1, w: lw - 2.2, h: 0.7, fontSize: 14, color: MUTED, valign: "middle" });
  }
  s.addNotes("We are deliberately attracting the investors NJ wants most: large direct-plan portfolios, scattered multi-app investors, holders of underperforming funds and goal-driven families. The lead card ranks every lead by portfolio size, how much we can fix and goal urgency, so partners spend their time on the most valuable conversations first. The priority rule is a proposal for the pilot.");

  // ===== 9. AI layer =====
  pres.addSection({ title: "Technology and trust" });
  s = content("Technology and trust", "AI layer", "Rules compute, Qwen explains");
  const pipe = [
    ["FaDatabase", BLUE, "Portfolio data", "Account Aggregator (mocked) or manual form"],
    ["FaCogs", CYAN, "Rules engine", "Python: returns, cost, overlap, allocation, goal gap"],
    ["FaCode", VIOLET, "Findings", "Structured JSON with every number and NJ / non-NJ flag"],
    ["FaRobot", GREEN, "Qwen on NJ servers", "X-Ray agent instructions set tone, rules and disclaimers"],
    ["FaFileAlt", AMBER, "Report + lead", "Score, top 3 actions, PDF and partner lead card"],
  ];
  const pw2 = 2.05, pg = (W - 2 * M - 5 * pw2) / 4;
  for (let i = 0; i < 5; i++) {
    const x = M + i * (pw2 + pg);
    card(s, x, 1.9, pw2, 2.9);
    await iconBubble(s, pipe[i][0], pipe[i][1], x + (pw2 - 0.8) / 2, 2.15, 0.8);
    T(s, pipe[i][2], { x: x + 0.15, y: 3.1, w: pw2 - 0.3, h: 0.55, fontSize: 16, bold: true, align: "center", valign: "middle" });
    T(s, pipe[i][3], { x: x + 0.2, y: 3.65, w: pw2 - 0.4, h: 1.05, fontSize: 13, color: MUTED, align: "center" });
    if (i < 4) arrow(s, x + pw2 + (pg - 0.3) / 2, 3.2, 0.3, MUTED);
  }
  const pills = [
    ["FaCalculator", "No invented numbers", "The model only explains figures the rules engine produced."],
    ["FaServer", "Data stays inside NJ", "Self-hosted Qwen; portfolio data never leaves NJ."],
    ["FaRedo", "Repeatable", "Same portfolio in, same score out, every time."],
  ];
  const plw = (W - 2 * M - 2 * 0.3) / 3;
  for (let i = 0; i < 3; i++) {
    const x = M + i * (plw + 0.3);
    card(s, x, 5.15, plw, 1.45, HEX.tint);
    await iconBubble(s, pills[i][0], CYAN, x + 0.25, 5.4, 0.55);
    T(s, pills[i][1], { x: x + 0.95, y: 5.35, w: plw - 1.15, h: 0.45, fontSize: 16, bold: true, valign: "middle" });
    T(s, pills[i][2], { x: x + 0.95, y: 5.8, w: plw - 1.15, h: 0.7, fontSize: 13, color: MUTED });
  }
  s.addNotes("The split matters: deterministic rules compute every number, and Qwen, running on NJ's own servers, turns those findings into plain language. An X-Ray agent instruction file tells Qwen how to speak to NJ and non-NJ holdings and which disclaimers to include.");

  // ===== 10. Compliance =====
  s = content("Technology and trust", "Compliance and trust", "Converting without crossing lines");
  const comp = [
    ["FaUserCheck", GREEN, "Consent first", "Data comes through a licensed Account Aggregator only with the investor's consent. Manual entry is always the alternative."],
    ["FaLock", CYAN, "On-prem AI", "Analysis runs on NJ's self-hosted Qwen, so portfolio data never leaves NJ's infrastructure."],
    ["FaBalanceScale", AMBER, "Insights, not advice", "Every report carries SEBI/AMFI disclaimers. Specific recommendations come only from a registered NJ partner."],
  ];
  for (let i = 0; i < 3; i++) {
    const x = M + i * (pw + 0.4);
    card(s, x, 1.9, pw, 3.95);
    await iconBubble(s, comp[i][0], comp[i][1], x + 0.4, 2.2, 0.9);
    T(s, comp[i][2], { x: x + 0.4, y: 3.3, w: pw - 0.8, h: 0.55, fontSize: 22, bold: true, fontFace: "Arial" });
    T(s, comp[i][3], { x: x + 0.4, y: 3.9, w: pw - 0.8, h: 1.8, fontSize: 16, color: MUTED });
  }
  card(s, M, 6.05, W - 2 * M, 0.7, HEX.tint);
  T(s, [
    { text: "Fair by design: ", options: { bold: true, color: GREEN } },
    { text: "the same rules score every fund, NJ or not. NJ's edge is the call to action, never altered numbers." },
  ], { x: M + 0.4, y: 6.05, w: W - 2 * M - 0.8, h: 0.7, fontSize: 16, valign: "middle" });
  s.addNotes("The tool converts, but it never bends the numbers. Three trust principles: consent first through a licensed Account Aggregator, on-prem AI so data never leaves NJ, and insights rather than advice, with recommendations only from registered partners.");

  // ===== Business impact (conversion math) =====
  pres.addSection({ title: "Impact and plan" });
  s = content("Impact and plan", "Business impact", "The conversion math, assumptions shown");
  const fun = [["10,000", "X-Rays completed", 6.4, CYAN], ["1,500", "partner calls booked", 5.5, BLUE], ["300", "new NJ clients", 4.6, VIOLET], ["Rs 24 crore", "AUM moved to NJ", 3.7, AMBER]];
  const fcx = M + 3.3;
  for (let i = 0; i < 4; i++) {
    const y = 1.9 + i * 1.18, w = fun[i][2];
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: fcx - w / 2, y, w, h: 1.0, rectRadius: 0.12, fill: { color: fun[i][3] }, line: { type: "none" }, objectName: "funnel stage" });
    T(s, [{ text: fun[i][0], options: { fontSize: 24, bold: true, breakLine: true, fontFace: "Arial" } }, { text: fun[i][1], options: { fontSize: 14, bold: true } }], { x: fcx - w / 2, y, w, h: 1.0, color: BG, align: "center", valign: "middle" });
  }
  const bx = M + 7.1, bw = W - M - bx;
  card(s, bx, 1.9, bw, 4.55);
  T(s, "OUR ASSUMPTIONS PER 10,000 X-RAYS", { x: bx + 0.35, y: 2.15, w: bw - 0.7, h: 0.3, fontSize: 12, bold: true, color: CYAN, charSpacing: 2 });
  const asm = [
    ["15%", "of X-Ray users book a partner call"],
    ["20%", "of those calls become NJ clients"],
    ["Rs 8 lakh", "average portfolio moved per client"],
    ["0", "cold calls: every lead comes with a report"],
  ];
  for (let i = 0; i < 4; i++) {
    const y = 2.65 + i * 0.78;
    T(s, asm[i][0], { x: bx + 0.35, y, w: 1.75, h: 0.6, fontSize: 22, bold: true, color: AMBER, valign: "middle", fontFace: "Arial" });
    T(s, asm[i][1], { x: bx + 2.15, y, w: bw - 2.5, h: 0.6, fontSize: 15, valign: "middle" });
  }
  T(s, "Planning numbers for discussion, not results. A pilot replaces them with real conversion rates.", { x: bx + 0.35, y: 5.75, w: bw - 0.7, h: 0.6, fontSize: 13, color: MUTED, italic: true });
  s.addNotes("To be transparent: these are planning assumptions, not measured results. If 15% of X-Ray users book a call and 20% of those calls convert, 10,000 X-Rays give about 300 new NJ clients. At an average of Rs 8 lakh moved per client, that is about Rs 24 crore of AUM. The pilot exists to replace these assumptions with real numbers.");

  // ===== 12. Build plan =====
  s = content("Impact and plan", "Prototype build plan", "Four layers, one working demo");
  const plan = [
    ["FaDatabase", "Data", "Manual form and a mocked Account Aggregator response for 3 sample investors"],
    ["FaCogs", "Rules engine", "Returns, cost, overlap, allocation and goal gap in Python"],
    ["FaRobot", "AI layer", "Qwen turns findings into insights and the top 3 actions"],
    ["FaFileExport", "Output", "Animated web report with the score, PDF export and partner lead card"],
  ];
  const tw = (W - 2 * M - 3 * 0.35) / 4;
  s.addShape(pres.shapes.LINE, { x: M + tw / 2, y: 2.55, w: W - 2 * M - tw, h: 0, line: { color: CYAN, width: 2, dashType: "dash" }, objectName: "timeline" });
  for (let i = 0; i < 4; i++) {
    const x = M + i * (tw + 0.35), cx = x + tw / 2;
    s.addShape(pres.shapes.OVAL, { x: cx - 0.45, y: 2.1, w: 0.9, h: 0.9, fill: { color: CYAN }, line: { color: BG, width: 4 }, objectName: "step number" });
    T(s, String(i + 1), { x: cx - 0.45, y: 2.1, w: 0.9, h: 0.9, fontSize: 26, bold: true, color: BG, align: "center", valign: "middle" });
    card(s, x, 3.35, tw, 3.2);
    s.addImage({ data: await icon(plan[i][0], HEX.cyan), x: x + 0.35, y: 3.65, w: 0.5, h: 0.5, altText: plan[i][1] });
    T(s, plan[i][1], { x: x + 0.35, y: 4.3, w: tw - 0.7, h: 0.5, fontSize: 20, bold: true, fontFace: "Arial" });
    T(s, plan[i][2], { x: x + 0.35, y: 4.85, w: tw - 0.7, h: 1.6, fontSize: 15, color: MUTED });
  }
  s.addNotes("For the hackathon we build four layers: mocked data for three sample investors, a Python rules engine, the Qwen AI layer, and an animated web report with PDF export and a partner lead card.");

  // ===== 13. Demo =====
  s = content("Impact and plan", "3-minute demo", "Riya, 32, is not an NJ client");
  const beats = [
    ["0:00", "FaLink", "Connects her funds", "Consent through a mocked Account Aggregator"],
    ["0:40", "FaTachometerAlt", "Sees her score", "Wealth Health Score: 54 out of 100"],
    ["1:20", "FaSearchDollar", "Finds 3 money leaks", "Cost, overlap and a fund trailing Nifty 50"],
    ["2:10", "FaHandPointer", "Taps the fix", "“Fix with an NJ partner” or Invest"],
    ["2:40", "FaBell", "Lead arrives", "Partner app shows Riya's report"],
  ];
  const bw2 = (W - 2 * M - 4 * 0.25) / 5;
  for (let i = 0; i < 5; i++) {
    const x = M + i * (bw2 + 0.25);
    card(s, x, 1.9, bw2, 4.0);
    T(s, beats[i][0], { x: x + 0.3, y: 2.15, w: bw2 - 0.6, h: 0.45, fontSize: 20, bold: true, color: AMBER, fontFace: "Arial" });
    s.addImage({ data: await icon(beats[i][1], HEX.cyan), x: x + 0.3, y: 2.85, w: 0.6, h: 0.6, altText: beats[i][2] });
    T(s, beats[i][2], { x: x + 0.3, y: 3.7, w: bw2 - 0.5, h: 0.8, fontSize: 17, bold: true });
    T(s, beats[i][3], { x: x + 0.3, y: 4.55, w: bw2 - 0.5, h: 1.2, fontSize: 14, color: MUTED });
  }
  T(s, [
    { text: "The moment that sells it: ", options: { bold: true, color: CYAN } },
    { text: "the investor sees her own leaks before NJ is ever mentioned." },
  ], { x: M, y: 6.15, w: W - 2 * M, h: 0.5, fontSize: 17, valign: "middle" });
  s.addNotes("Demo script: Riya, 32, not an NJ client, connects her funds, sees a score of 54 out of 100 and her three biggest money leaks, taps Fix with an NJ partner, and the lead arrives in the partner app.");

  // ===== Close =====
  pres.addSection({ title: "Close" });
  s = pres.addSlide({ masterName: "COVER", sectionTitle: "Close" });
  T(s, "NJ WEALTH X-RAY", { x: M + 0.1, y: 1.4, w: 8, h: 0.35, fontSize: 13, bold: true, color: CYAN, charSpacing: 2 });
  T(s, "See what your portfolio is hiding.", { x: M + 0.1, y: 1.9, w: 7.6, h: 1.9, fontSize: 46, bold: true, fontFace: "Arial", valign: "top" });
  T(s, "A free check-up for the investor. New clients and AUM for NJ.", { x: M + 0.1, y: 4.0, w: 7.4, h: 0.9, fontSize: 20, color: MUTED });
  T(s, "Thank you", { x: M + 0.1, y: 5.7, w: 5, h: 0.6, fontSize: 26, bold: true, color: AMBER });
  card(s, 8.6, 1.4, 4.1, 4.9);
  T(s, "OUR ASK", { x: 8.95, y: 1.7, w: 3.5, h: 0.3, fontSize: 12, bold: true, color: AMBER, charSpacing: 2 });
  T(s, "Approve a 90-day pilot", { x: 8.95, y: 2.05, w: 3.5, h: 0.5, fontSize: 22, bold: true, fontFace: "Arial" });
  const ask = [["FaUsers", CYAN, "20 NJ partners", "in one city, with lead cards"], ["FaChartLine", GREEN, "Track the funnel", "X-Rays, calls, clients, AUM"], ["FaXRay", AMBER, "Then scale", "and add Insurance and Loan X-Ray"]];
  for (let i = 0; i < 3; i++) {
    const y = 2.85 + i * 1.1;
    await iconBubble(s, ask[i][0], ask[i][1], 8.95, y, 0.7);
    T(s, [{ text: ask[i][2], options: { fontSize: 17, bold: true, breakLine: true } }, { text: ask[i][3], options: { fontSize: 13, color: MUTED } }], { x: 9.85, y: y - 0.05, w: 2.7, h: 0.8, valign: "middle" });
  }
  s.addNotes("Our ask: approve a 90-day pilot with about 20 NJ partners in one city. We track X-Rays, partner calls, new clients and AUM moved, then scale and extend the same pattern to Insurance and Loan X-Ray. Thank you.");

  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log("wrote", OUT);
})().catch((e) => { console.error(e); process.exit(1); });
