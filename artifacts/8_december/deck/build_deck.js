// NJ WealthGenix pitch deck (white theme). Run: NODE_PATH=node_modules node build_deck.js out.pptx
const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const fa = require("react-icons/fa");
const { applyTheme } = require(process.env.APPLY_THEME || "./apply_theme.js");

const OUT = process.argv[2] || "deck.pptx";
const fs = require("fs");
const ASP = (n) => { const b = fs.readFileSync(`crops/${n}.jpg`); let i = 2; while (i < b.length) { const m = b[i + 1], l = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) return b.readUInt16BE(i + 5) / b.readUInt16BE(i + 7); i += 2 + l; } };
const HEX = {
  ink: "FFFFFF", page: "0A1A24", card: "12303F", sub: "A9BDC9", soft: "183C4D",
  teal: "0E9CB8", coral: "F97316", green: "16A34A", red: "DC2626", blue: "2563EB", violet: "7C3AED",
  tealDark: "0B4F63", line: "1E4556", warm: "2E2A22", white: "FFFFFF",
};
const THEME = {
  name: "NJ WealthGenix", headFontFace: "Arial", bodyFontFace: "Calibri",
  colors: { dk1: HEX.page, lt1: HEX.white, dk2: HEX.card, lt2: HEX.sub, accent1: HEX.teal, accent2: HEX.coral,
    accent3: HEX.green, accent4: HEX.red, accent5: HEX.blue, accent6: HEX.violet, hlink: HEX.teal, folHlink: HEX.violet },
};
const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE";
pres.title = "NJ WealthGenix";
pres.author = "jenil";
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
const C = pres.SchemeColor;
const INK = C.background1, PAGE = C.background1, SUB = C.background2, SOFT = HEX.soft, CARDF = C.text2;
const TEAL = C.accent1, CORAL = C.accent2, GREEN = C.accent3, RED = C.accent4, BLUE = C.accent5, VIOLET = C.accent6;
const W = 13.333, M = 0.6;

pres.defineSlideMaster({ title: "COVER", background: { color: HEX.page }, objects: [] });
pres.defineSlideMaster({
  title: "CONTENT", background: { color: HEX.page },
  objects: [
    { placeholder: { options: { name: "kicker", type: "body", x: M, y: 0.4, w: 9, h: 0.35, fontSize: 14, bold: true, color: CORAL, charSpacing: 2, margin: 0, valign: "middle" }, text: "" } },
    { placeholder: { options: { name: "title", type: "title", x: M, y: 0.75, w: W - 2 * M, h: 0.85, fontSize: 38, bold: true, color: INK, fontFace: "Arial", margin: 0, valign: "middle", align: "left" }, text: "" } },
    { text: { text: "NJ WealthGenix", options: { x: M, y: 7.0, w: 6, h: 0.3, fontSize: 10, color: SUB, margin: 0, isTextBox: true } } },
  ],
  slideNumber: { x: W - M - 0.6, y: 7.0, w: 0.6, h: 0.3, fontSize: 10, color: HEX.sub, align: "right" },
});

const iconCache = {};
async function iconData(name, hex) {
  const k = name + hex;
  if (iconCache[k]) return iconCache[k];
  const svg = ReactDOMServer.renderToStaticMarkup(React.createElement(fa[name], { color: "#" + hex, size: 256 }));
  const buf = await sharp(Buffer.from(svg)).resize(256, 256).png().toBuffer();
  return (iconCache[k] = "image/png;base64," + buf.toString("base64"));
}
const shadow = () => ({ type: "outer", blur: 10, offset: 3, angle: 90, color: "000000", opacity: 0.12 });
function card(s, x, y, w, h, fill) {
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.15, fill: { color: fill || CARDF }, line: { color: HEX.line, width: 0.75 }, shadow: shadow(), objectName: "card" });
}
// motif: white icon in a solid colored rounded square
async function badge(s, name, color, x, y, d) {
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: d, h: d, rectRadius: d * 0.25, fill: { color }, line: { type: "none" }, objectName: "icon badge" });
  const p = d * 0.24;
  s.addImage({ data: await iconData(name, HEX.white), x: x + p, y: y + p, w: d - 2 * p, h: d - 2 * p, altText: name });
}

function T(s, text, o) { s.addText(text, Object.assign({ isTextBox: true, margin: 0, color: INK, fontSize: 16, valign: "top" }, o)); }
function arrow(s, x, y, w, color) { s.addShape(pres.shapes.RIGHT_ARROW, { x, y, w, h: 0.34, fill: { color: color || SUB }, line: { type: "none" }, objectName: "arrow" }); }
function content(section, kicker, title) {
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: section });
  s.addText(kicker.toUpperCase(), { placeholder: "kicker" });
  s.addText(title, { placeholder: "title" });
  return s;
}
function ring(s, x, y, d, score, ringBg, numColor, subColor) {
  s.addChart(pres.charts.DOUGHNUT, [{ name: "Score", labels: ["Score", "Gap"], values: [score, 100 - score] }], {
    x, y, w: d, h: d, holeSize: 75, chartColors: [HEX.coral, ringBg], showLegend: false, showValue: false, showPercent: false,
    showLabel: false, dataBorder: { pt: 0, color: HEX.page }, firstSliceAng: 0, altText: `Wealth Health Score ${score} out of 100`,
  });
  T(s, [{ text: String(score), options: { fontSize: d * 17, bold: true, color: numColor, breakLine: true } }, { text: "out of 100", options: { fontSize: 12, color: subColor } }],
    { x: x + d * 0.25, y: y + d * 0.3, w: d * 0.5, h: d * 0.4, align: "center", valign: "middle", fontFace: "Arial" });
}

(async () => {
  // 1 Cover
  pres.addSection({ title: "Story" });
  let s = pres.addSlide({ masterName: "COVER", sectionTitle: "Story" });
  s.addShape(pres.shapes.RECTANGLE, { x: 8.2, y: 0, w: W - 8.2, h: 7.5, fill: { color: CARDF }, line: { type: "none" }, objectName: "hero panel" });
  T(s, "PITCH TO NJ LEADERSHIP", { x: M + 0.1, y: 1.5, w: 7, h: 0.35, fontSize: 14, bold: true, color: CORAL, charSpacing: 2 });
  T(s, "NJ WealthGenix", { x: M + 0.1, y: 2.0, w: 7.4, h: 1.2, fontSize: 58, bold: true, fontFace: "Arial", valign: "middle" });
  T(s, "A free AI check-up of the whole portfolio that brings new clients to NJ", { x: M + 0.1, y: 3.35, w: 6.8, h: 0.95, fontSize: 24, color: SUB });
  T(s, "See what your portfolio is hiding.", { x: M + 0.1, y: 4.6, w: 7, h: 0.5, fontSize: 22, italic: true, bold: true, color: TEAL });
  T(s, "WEALTH HEALTH SCORE", { x: 8.2, y: 1.0, w: W - 8.2, h: 0.3, fontSize: 13, bold: true, color: PAGE, align: "center", charSpacing: 2 });
  ring(s, 9.3, 1.5, 2.9, 54, HEX.soft, PAGE, PAGE);
  const leaks = ["Rs 13,845 a year in extra fees", "3 of 5 funds trail Nifty 50", "Funds owning the same stocks"];
  for (let i = 0; i < 3; i++) {
    const y = 4.75 + i * 0.6;
    s.addShape(pres.shapes.OVAL, { x: 9.0, y: y + 0.15, w: 0.2, h: 0.2, fill: { color: CORAL }, line: { type: "none" }, objectName: "dot" });
    T(s, leaks[i], { x: 9.35, y, w: 3.6, h: 0.5, fontSize: 17, color: PAGE, valign: "middle" });
  }
  s.addNotes("NJ WealthGenix gives any investor a free AI check-up of everything they own: mutual funds, stocks, IPOs, bonds, FDs and gold. For NJ, it is a way to win new clients. On the right is what our demo investor Riya sees: a score of 54 and her three biggest money leaks.");

  // 2 Problem
  s = content("Story", "The problem", "Investors' money is leaking, outside NJ");
  const probs = [
    ["FaLayerGroup", BLUE, "Scattered", "Money is spread across apps, banks and brokers."],
    ["FaEyeSlash", CORAL, "Hidden costs", "Investors can't see fees, overlap or weak returns."],
    ["FaPhoneSlash", VIOLET, "No way in", "NJ partners have no good reason to call them."],
  ];
  const cw = (W - 2 * M - 2 * 0.45) / 3;
  for (let i = 0; i < 3; i++) {
    const x = M + i * (cw + 0.45);
    card(s, x, 2.0, cw, 3.3);
    await badge(s, probs[i][0], probs[i][1], x + 0.45, 2.4, 1.0);
    T(s, probs[i][2], { x: x + 0.45, y: 3.65, w: cw - 0.9, h: 0.55, fontSize: 26, bold: true, fontFace: "Arial" });
    T(s, probs[i][3], { x: x + 0.45, y: 4.25, w: cw - 0.9, h: 0.9, fontSize: 18, color: SUB });
  }
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: M, y: 5.75, w: W - 2 * M, h: 0.85, rectRadius: 0.15, fill: { color: TEAL }, line: { type: "none" }, objectName: "answer band" });
  T(s, [{ text: "Our answer: ", options: { bold: true } }, { text: "a free WealthGenix check-up. Every problem it finds is a reason to choose NJ." }],
    { x: M + 0.4, y: 5.75, w: W - 2 * M - 0.8, h: 0.85, fontSize: 19, color: PAGE, valign: "middle" });
  s.addNotes("Most investors hold funds across several apps and never see what they are losing. NJ partners have no natural way to start that conversation. WealthGenix gives them one.");

  // 3 How it works
  s = content("Story", "How it works", "Four simple steps");
  const steps = [
    ["FaFileUpload", TEAL, "Connect", "Upload a CAS or zip, link with consent, or type it in"],
    ["FaSearch", TEAL, "Scan", "AI checks funds, stocks, IPOs, bonds, FDs and gold"],
    ["FaClipboardCheck", TEAL, "Score", "Health score and top 3 fixes"],
    ["FaHandshake", CORAL, "Fix with NJ", "Call an NJ partner or invest in NJ E-Wealth"],
  ];
  const sw = 2.6, sg = (W - 2 * M - 4 * sw) / 3;
  for (let i = 0; i < 4; i++) {
    const x = M + i * (sw + sg);
    card(s, x, 2.0, sw, 3.3, i === 3 ? HEX.warm : CARDF);
    T(s, String(i + 1), { x: x + 0.35, y: 2.25, w: 0.8, h: 0.6, fontSize: 30, bold: true, color: steps[i][1], fontFace: "Arial" });
    await badge(s, steps[i][0], steps[i][1], x + sw - 1.15, 2.3, 0.8);
    T(s, steps[i][2], { x: x + 0.35, y: 3.4, w: sw - 0.6, h: 0.55, fontSize: 24, bold: true, fontFace: "Arial" });
    T(s, steps[i][3], { x: x + 0.35, y: 4.0, w: sw - 0.6, h: 1.1, fontSize: 17, color: SUB });
    if (i < 3) arrow(s, x + sw + (sg - 0.4) / 2, 3.45, 0.4, i === 2 ? CORAL : TEAL);
  }
  T(s, [{ text: "Steps 1 to 3 are free and automatic. ", options: { color: TEAL, bold: true } }, { text: "Step 4 is where NJ wins the client.", options: { color: CORAL, bold: true } }],
    { x: M, y: 5.8, w: W - 2 * M, h: 0.6, fontSize: 20, valign: "middle" });
  s.addNotes("The investor uploads their CAS statement or a zip of statements, which we check before reading, or links accounts with consent, or types holdings in. The AI scans the whole portfolio, the AI scans them, and they get a health score with the top three fixes. Only then do we offer the fix: an NJ partner call or an investment through NJ E-Wealth.");

  // 4 Whole portfolio
  pres.addSection({ title: "Product" });
  s = content("Product", "What it checks", "The whole portfolio, not just funds");
  const assets = [["FaChartPie", TEAL, "Mutual funds"], ["FaChartLine", BLUE, "Stocks"], ["FaRocket", VIOLET, "IPOs"], ["FaFileContract", CORAL, "Bonds"], ["FaUniversity", GREEN, "FDs"], ["FaCoins", "D97706", "Gold"]];
  const aw6 = (W - 2 * M - 5 * 0.3) / 6;
  for (let i = 0; i < 6; i++) {
    const x = M + i * (aw6 + 0.3);
    card(s, x, 1.95, aw6, 1.75);
    await badge(s, assets[i][0], assets[i][1], x + aw6 / 2 - 0.4, 2.2, 0.8);
    T(s, assets[i][2], { x: x + 0.1, y: 3.1, w: aw6 - 0.2, h: 0.45, fontSize: 18, bold: true, align: "center" });
  }
  const checks6 = [
    ["FaRupeeSign", RED, "Cost", "Extra fees each year"],
    ["FaClone", CORAL, "Overlap", "Funds owning the same stocks"],
    ["FaArrowDown", BLUE, "Returns", "Holdings behind Nifty 50"],
    ["FaBalanceScale", VIOLET, "Risk", "Too much equity for the goal"],
    ["FaBullseye", GREEN, "Goal", "How much of the goal is on track"],
    ["FaPercent", TEAL, "Tax", "Tax to save and switch cost"],
  ];
  const cw6 = (W - 2 * M - 2 * 0.3) / 3;
  for (let i = 0; i < 6; i++) {
    const x = M + (i % 3) * (cw6 + 0.3), y = 4.1 + Math.floor(i / 3) * 1.25;
    card(s, x, y, cw6, 1.05);
    await badge(s, checks6[i][0], checks6[i][1], x + 0.25, y + 0.22, 0.6);
    T(s, [{ text: checks6[i][2], options: { fontSize: 19, bold: true, breakLine: true } }, { text: checks6[i][3], options: { fontSize: 15, color: SUB } }], { x: x + 1.05, y: y + 0.1, w: cw6 - 1.25, h: 0.85, valign: "middle" });
  }
  s.addNotes("WealthGenix reads everything the investor owns: mutual funds, stocks, IPOs, bonds, fixed deposits and gold. It then runs six checks: cost, overlap, returns against Nifty 50, risk against the goal, goal progress, and tax.");

  // 5 Riya report screenshot
  s = content("Product", "What the investor sees", "One score and the money leaks, in 30 seconds");
  card(s, M, 1.95, 7.2, 7.0 * ASP("report") + 0.2);
  s.addImage({ path: "crops/report.jpg", x: M + 0.1, y: 2.05, w: 7.0, h: 7.0 * ASP("report"), altText: "Riya's report: score 54 out of 100 and 3 money leaks" });
  const rx5 = M + 7.6, rw5 = W - M - rx5;
  const leaks5 = [["FaRupeeSign", RED, "Rs 13,845 a year", "more in fees than needed"], ["FaClone", CORAL, "Same stocks", "in several of her funds"], ["FaArrowDown", BLUE, "3 of 5 funds", "trail the Nifty 50"]];
  for (let i = 0; i < 3; i++) {
    const y = 1.95 + i * 1.3;
    card(s, rx5, y, rw5, 1.1);
    await badge(s, leaks5[i][0], leaks5[i][1], rx5 + 0.25, y + 0.25, 0.6);
    T(s, [{ text: leaks5[i][2], options: { fontSize: 19, bold: true, breakLine: true } }, { text: leaks5[i][3], options: { fontSize: 15, color: SUB } }], { x: rx5 + 1.05, y: y + 0.1, w: rw5 - 1.25, h: 0.9, valign: "middle" });
  }
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: M, y: 6.05, w: W - 2 * M, h: 0.7, rectRadius: 0.15, fill: { color: TEAL }, line: { type: "none" }, objectName: "answer band" });
  T(s, [{ text: "Every leak ends in one button: ", options: { bold: true } }, { text: "Get the NJ E-Wealth app, or call an NJ partner." }], { x: M + 0.4, y: 6.05, w: W - 2 * M - 0.8, h: 0.7, fontSize: 18, color: PAGE, valign: "middle" });
  s.addNotes("This is the live website. Riya, 32, is not an NJ client. She scores 54 out of 100: she pays about Rs 13,845 a year more in fees than she needs to, several funds hold the same stocks, and three of her five funds trail the Nifty 50. Each leak ends with the NJ E-Wealth app or an NJ partner. Figures are demo data.");

  // 5 Two replies
  s = content("Product", "Built to win clients", "One scan, two different replies");
  const hw = (W - 2 * M - 0.45) / 2;
  // NJ side
  card(s, M, 1.95, hw, 3.85);
  await badge(s, "FaCheckCircle", GREEN, M + 0.4, 2.25, 0.8);
  T(s, "Money already with NJ", { x: M + 1.4, y: 2.25, w: hw - 1.7, h: 0.45, fontSize: 22, bold: true, fontFace: "Arial" });
  T(s, "Positive reply: keep and grow", { x: M + 1.4, y: 2.7, w: hw - 1.7, h: 0.4, fontSize: 16, bold: true, color: GREEN });
  T(s, [
    { text: "“Your NJ funds are doing well.”", options: { bullet: { indent: 18 }, breakLine: true } },
    { text: "Shows progress toward the goal", options: { bullet: { indent: 18 }, breakLine: true } },
    { text: "Suggests a top-up SIP with NJ", options: { bullet: { indent: 18 } } },
  ], { x: M + 0.4, y: 3.45, w: hw - 0.8, h: 2.2, fontSize: 18, paraSpaceAfter: 12 });
  // Non-NJ side
  const rx = M + hw + 0.45;
  card(s, rx, 1.95, hw, 3.85, HEX.warm);
  await badge(s, "FaExclamationTriangle", CORAL, rx + 0.4, 2.25, 0.8);
  T(s, "Money outside NJ", { x: rx + 1.4, y: 2.25, w: hw - 1.7, h: 0.45, fontSize: 22, bold: true, fontFace: "Arial" });
  T(s, "Honest reply: show the gap, offer NJ", { x: rx + 1.4, y: 2.7, w: hw - 1.7, h: 0.4, fontSize: 16, bold: true, color: CORAL });
  T(s, [
    { text: "“Fund A gave 2% a year. Nifty 50 gave ~7%.”", options: { bullet: { indent: 18 }, breakLine: true } },
    { text: "“Talk to an NJ partner to fix this.”", options: { bullet: { indent: 18 } } },
  ], { x: rx + 0.4, y: 3.45, w: hw - 0.8, h: 1.3, fontSize: 18, paraSpaceAfter: 12 });
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: rx + 0.4, y: 4.85, w: 3.2, h: 0.65, rectRadius: 0.32, fill: { color: CORAL }, line: { type: "none" }, objectName: "Invest button" });
  T(s, "Invest in better funds", { x: rx + 0.4, y: 4.85, w: 3.2, h: 0.65, fontSize: 17, bold: true, color: PAGE, align: "center", valign: "middle" });
  T(s, "Opens the NJ E-Wealth app", { x: rx + 3.8, y: 4.85, w: hw - 4.1, h: 0.65, fontSize: 14, color: SUB, valign: "middle" });
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: M, y: 6.0, w: W - 2 * M, h: 0.7, rectRadius: 0.15, fill: { color: SOFT }, line: { type: "none" }, objectName: "fairness band" });
  T(s, [{ text: "Fair by design: ", options: { bold: true, color: TEAL } }, { text: "every fund is scored by the same rules. NJ wins with a better offer, not changed numbers." }],
    { x: M + 0.4, y: 6.0, w: W - 2 * M - 0.8, h: 0.7, fontSize: 17, valign: "middle" });
  s.addNotes("This is how WealthGenix converts. Funds already with NJ get a positive reply. Funds held elsewhere are compared honestly with Nifty 50, and the investor gets an NJ partner to call and an Invest button that opens NJ E-Wealth. The numbers are never tilted.");

  // Features
  s = content("Product", "Reasons to come back", "More than a one-time check-up");
  const feats = [
    ["crops/tax.jpg", ASP("tax"), "Tax X-Ray", "Tax to save this year, and the tax cost of moving to NJ"],
    ["crops/whatif.jpg", ASP("whatif"), "What-if simulator", "Move the SIP or years and watch the score and goal change"],
    ["crops/family.jpg", ASP("family"), "Family X-Ray", "One score for the whole household, member by member"],
  ];
  // left: tax (tall)
  card(s, M, 1.95, 3.3, 4.3);
  s.addImage({ path: feats[0][0], x: M + 0.15, y: 2.05, w: 3.0, h: 3.0 * feats[0][1], altText: feats[0][2] });
  T(s, [{ text: feats[0][2], options: { fontSize: 18, bold: true, breakLine: true } }, { text: feats[0][3], options: { fontSize: 14, color: SUB } }], { x: M + 0.2, y: 5.3, w: 2.9, h: 1.3 });
  const fx2 = M + 3.6, fw2 = W - M - fx2;
  card(s, fx2, 1.95, fw2, 2.0);
  s.addImage({ path: feats[1][0], x: fx2 + 0.15, y: 2.05, w: 5.4, h: 5.4 * feats[1][1], altText: feats[1][2] });
  T(s, [{ text: feats[1][2], options: { fontSize: 18, bold: true, breakLine: true } }, { text: feats[1][3], options: { fontSize: 14, color: SUB } }], { x: fx2 + 5.75, y: 2.15, w: fw2 - 5.95, h: 1.7 });
  card(s, fx2, 4.25, fw2, 2.0);
  s.addImage({ path: feats[2][0], x: fx2 + 0.15, y: 4.45, w: 5.2, h: 5.2 * feats[2][1], altText: feats[2][2] });
  T(s, [{ text: feats[2][2], options: { fontSize: 18, bold: true, breakLine: true } }, { text: feats[2][3], options: { fontSize: 14, color: SUB } }], { x: fx2 + 5.75, y: 4.45, w: fw2 - 5.95, h: 1.7 });
  s.addNotes("Three features give investors a reason to return and give partners more to talk about. Tax X-Ray shows tax they can save and the tax cost of switching to NJ. The what-if simulator re-scores the portfolio as they change their SIP or timeline, including switching to NJ options. Family X-Ray gives one household score, which brings whole families to NJ.");

  // Languages + CAS
  s = content("Product", "Easy for every investor", "Their language, their statement");
  card(s, M, 1.95, 6.0, 3.4);
  s.addImage({ path: "crops/hindi.jpg", x: M + 3.0 - 2.15 / ASP("hindi") / 2, y: 2.1, w: 2.15 / ASP("hindi"), h: 2.15, altText: "Report written in Hindi" });
  T(s, [{ text: "English, Hindi and Gujarati", options: { fontSize: 19, bold: true, breakLine: true } }, { text: "The whole site and the AI report switch language.", options: { fontSize: 15, color: SUB } }], { x: M + 0.25, y: 4.35, w: 5.5, h: 1.4 });
  const cx2 = M + 6.4, cw2 = W - M - cx2;
  card(s, cx2, 1.95, cw2, 3.4);
  s.addImage({ path: "crops/cas.jpg", x: cx2 + cw2 / 2 - 2.15 / ASP("cas") / 2, y: 2.1, w: 2.15 / ASP("cas"), h: 2.15, altText: "CAS statement upload" });
  T(s, [{ text: "Upload a CAS or a zip", options: { fontSize: 19, bold: true, breakLine: true } }, { text: "The file is checked first, read in the browser and never uploaded. Or link with consent, or type it in.", options: { fontSize: 15, color: SUB } }], { x: cx2 + 0.25, y: 4.35, w: cw2 - 0.5, h: 1.4 });
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: M, y: 5.7, w: W - 2 * M, h: 0.7, rectRadius: 0.15, fill: { color: SOFT }, line: { type: "none" }, objectName: "band" });
  T(s, [{ text: "Why it matters: ", options: { bold: true, color: TEAL } }, { text: "it reaches investors beyond metros, in the language they think about money in." }], { x: M + 0.4, y: 5.7, w: W - 2 * M - 0.8, h: 0.7, fontSize: 17, valign: "middle" });
  s.addNotes("Getting started takes seconds. Investors can upload a CAS statement or a zip of statements, which is checked before it is read, link accounts through the Account Aggregator, or type holdings in. The whole site, including the AI report, works in English, Hindi and Gujarati.");

  // 6 Trust
  s = content("Product", "Safe by design", "Built on trust");
  const trust = [
    ["FaUserCheck", GREEN, "Consent first", "Data comes only with the investor's OK, via Account Aggregator or typed in."],
    ["FaServer", TEAL, "Stays inside NJ", "The AI runs on NJ's own Qwen server. Data never leaves NJ."],
    ["FaCalculator", BLUE, "No made-up numbers", "Fixed rules calculate. The AI only explains in plain words."],
    ["FaBalanceScale", CORAL, "Insights, not advice", "SEBI/AMFI disclaimers on every report. Advice comes from NJ partners."],
  ];
  const tw = (W - 2 * M - 0.45) / 2, th = 2.05;
  for (let i = 0; i < 4; i++) {
    const x = M + (i % 2) * (tw + 0.45), y = 1.95 + Math.floor(i / 2) * (th + 0.4);
    card(s, x, y, tw, th);
    await badge(s, trust[i][0], trust[i][1], x + 0.4, y + 0.4, 0.95);
    T(s, trust[i][2], { x: x + 1.65, y: y + 0.35, w: tw - 1.95, h: 0.5, fontSize: 22, bold: true, fontFace: "Arial" });
    T(s, trust[i][3], { x: x + 1.65, y: y + 0.9, w: tw - 1.95, h: 1.0, fontSize: 17, color: SUB });
  }
  s.addNotes("Four trust rules: consent first, data stays on NJ's own AI server, rules compute every number so the AI cannot invent one, and every report is labelled as insight, not advice.");

  // 7 Impact
  pres.addSection({ title: "Business" });
  s = content("Business", "What NJ gets", "Every check-up is a warm lead");
  const fun = [["10,000", "free check-ups", 6.6, TEAL], ["1,500", "partner calls", 6.0, BLUE], ["300", "new NJ clients", 5.4, VIOLET], ["Rs 24 crore", "new AUM", 4.8, CORAL]];
  const fcx = M + 3.4;
  for (let i = 0; i < 4; i++) {
    const y = 1.95 + i * 1.18, w = fun[i][2];
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: fcx - w / 2, y, w, h: 1.0, rectRadius: 0.15, fill: { color: fun[i][3] }, line: { type: "none" }, shadow: shadow(), objectName: "funnel stage" });
    T(s, [{ text: fun[i][0] + "  ", options: { fontSize: 26, bold: true, fontFace: "Arial" } }, { text: fun[i][1], options: { fontSize: 17 } }],
      { x: fcx - w / 2, y, w, h: 1.0, color: PAGE, align: "center", valign: "middle" });
  }
  const ax = M + 7.3, aw = W - M - ax;
  card(s, ax, 1.95, aw, 4.55);
  T(s, "HOW WE GOT THESE NUMBERS", { x: ax + 0.4, y: 2.25, w: aw - 0.8, h: 0.3, fontSize: 13, bold: true, color: TEAL, charSpacing: 2 });
  const asm = [["15%", "book a call"], ["20%", "of calls join NJ"], ["Rs 8 lakh", "average moved"]];
  for (let i = 0; i < 3; i++) {
    const y = 2.75 + i * 0.85;
    T(s, asm[i][0], { x: ax + 0.4, y, w: 1.9, h: 0.65, fontSize: 26, bold: true, color: CORAL, fontFace: "Arial", valign: "middle" });
    T(s, asm[i][1], { x: ax + 2.35, y, w: aw - 2.7, h: 0.65, fontSize: 18, valign: "middle" });
  }
  T(s, "These are planning estimates, not results. The pilot will give us real numbers.", { x: ax + 0.4, y: 5.45, w: aw - 0.8, h: 0.85, fontSize: 15, italic: true, color: SUB });
  s.addNotes("To be transparent, these are planning estimates. If 15% of users book a call and 20% of those calls join NJ, 10,000 check-ups bring about 300 new clients. At an average of Rs 8 lakh each, that is about Rs 24 crore of new AUM, with zero cold calls.");

  // 8 Demo
  s = content("Business", "3-minute demo", "Meet Riya, 32, not an NJ client");
  const beats = [
    ["FaLink", TEAL, "Connects her funds", "In under a minute"],
    ["FaTachometerAlt", TEAL, "Scores 54/100", "Her portfolio needs work"],
    ["FaSearchDollar", CORAL, "Sees 3 money leaks", "Fees, overlap, weak funds"],
    ["FaBell", GREEN, "Taps “Fix with NJ”", "The lead reaches an NJ partner"],
  ];
  const bw = (W - 2 * M - 3 * 0.45) / 4;
  s.addShape(pres.shapes.LINE, { x: M + bw / 2, y: 2.55, w: W - 2 * M - bw, h: 0, line: { color: HEX.line, width: 3 }, objectName: "timeline" });
  for (let i = 0; i < 4; i++) {
    const x = M + i * (bw + 0.45);
    await badge(s, beats[i][0], beats[i][1], x + bw / 2 - 0.55, 2.0, 1.1);
    card(s, x, 3.45, bw, 2.2);
    T(s, beats[i][2], { x: x + 0.3, y: 3.75, w: bw - 0.6, h: 0.9, fontSize: 21, bold: true, fontFace: "Arial", align: "center" });
    T(s, beats[i][3], { x: x + 0.3, y: 4.7, w: bw - 0.6, h: 0.8, fontSize: 16, color: SUB, align: "center" });
  }
  T(s, "She sees her own losses first. NJ is the fix.", { x: M, y: 6.0, w: W - 2 * M, h: 0.55, fontSize: 21, bold: true, color: TEAL, align: "center", valign: "middle" });
  s.addNotes("Live demo: Riya connects her funds, scores 54 out of 100, sees her three biggest money leaks, taps Fix with NJ, and the lead arrives in the NJ partner app.");

  // 9 Ask
  pres.addSection({ title: "Close" });
  s = pres.addSlide({ masterName: "COVER", sectionTitle: "Close" });
  s.addShape(pres.shapes.RECTANGLE, { x: 8.2, y: 0, w: W - 8.2, h: 7.5, fill: { color: CARDF }, line: { type: "none" }, objectName: "hero panel" });
  T(s, "OUR ASK", { x: M + 0.1, y: 1.3, w: 7, h: 0.35, fontSize: 14, bold: true, color: CORAL, charSpacing: 2 });
  T(s, "Approve a 90-day pilot", { x: M + 0.1, y: 1.75, w: 7.4, h: 0.9, fontSize: 44, bold: true, fontFace: "Arial", valign: "middle" });
  const ask = [["FaUsers", TEAL, "20 NJ partners in one city"], ["FaChartLine", GREEN, "Track check-ups, calls, clients and AUM"], ["FaRocket", CORAL, "Scale it if the numbers work"]];
  for (let i = 0; i < 3; i++) {
    const y = 3.1 + i * 1.05;
    await badge(s, ask[i][0], ask[i][1], M + 0.1, y, 0.75);
    T(s, ask[i][2], { x: M + 1.15, y, w: 6.3, h: 0.75, fontSize: 21, valign: "middle" });
  }
  T(s, "See what your portfolio is hiding.", { x: 8.7, y: 2.3, w: W - 8.7 - 0.5, h: 1.9, fontSize: 32, bold: true, color: PAGE, fontFace: "Arial", valign: "middle" });
  T(s, "Thank you", { x: 8.7, y: 4.7, w: W - 8.7 - 0.5, h: 0.6, fontSize: 26, bold: true, color: PAGE });
  s.addNotes("Our ask is a 90-day pilot with about 20 NJ partners in one city. We track check-ups, calls, new clients and AUM, and scale if the numbers work. Thank you.");

  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log("wrote", OUT);
})().catch((e) => { console.error(e); process.exit(1); });
