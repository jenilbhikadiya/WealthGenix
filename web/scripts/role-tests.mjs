// Runs the 300 role test prompts (web/tests/role-cases.mjs) through the SAME
// browser code the site uses (js/ai.js, js/roles.js, js/partner.js) against a
// running server.py, and writes one document per role with every prompt and
// the answer it got:
//   docs/role-tests/general.md, ewealth.md, partner.md (+ README.md summary)
//
//   cd web && python3 server.py --port 8099 &      # with or without a model in .env
//   node scripts/role-tests.mjs http://localhost:8099
//
// With XRAY_LLM_BASE_URL set in web/.env the answers come from your model
// (Qwen) using agent/agent.md, agent/ewealth.md and agent/partner.md; without
// it they come from the built-in offline writer and the rules-based data router.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { general, ewealth, partner } from "../tests/role-cases.mjs";

const BASE = (process.argv[2] || "http://localhost:8099").replace(/\/$/, "");
const ONLY = process.argv[3]; // optional: general | ewealth | partner
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const web = p => path.join(root, "web", p);
const outDir = path.join(root, "docs", "role-tests");
fs.mkdirSync(outDir, { recursive: true });

function context(search) {
  const store = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
  const ctx = {
    console, URLSearchParams, URL, AbortController, TextDecoder, setTimeout, clearTimeout, structuredClone,
    location: { search, hash: "", protocol: "http:", origin: BASE, href: BASE + "/" + search },
    localStorage: store(), sessionStorage: store(), navigator: { onLine: true, userAgent: "node" },
    matchMedia: () => ({ matches: true }), addEventListener() {}, dispatchEvent() {}, CustomEvent: class {},
    document: { addEventListener() {}, documentElement: { setAttribute() {}, getAttribute() { return null; } }, querySelector() { return null }, getElementById() { return null; } },
    fetch: (u, o) => fetch(/^https?:/.test(u) ? u : BASE + "/" + String(u).replace(/^\//, ""), o),
    XRAY_FLAVOR: "nj",
  };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  for (const f of ["js/config.js", "js/i18n-core.js", "js/i18n.js", "js/engine.js", "js/rulebook.js", "js/rules.js", "js/ai.js", "js/roles.js", "js/partner.js"])
    vm.runInContext(fs.readFileSync(web(f), "utf8"), ctx, { filename: f });
  return ctx;
}
const analyse = (ctx, input) => { const a = ctx.XRayEngine.analyse(structuredClone(input), ctx.XRAY_CONFIG); a.rules = ctx.XRayRules.evaluate(a, ctx.XRAY_CONFIG); return a; };
const msgs = tc => [...(tc.history || []), { role: "user", content: tc.q }];

function check(tc, text, tools) {
  const fails = [];
  const e = tc.expect || {};
  for (const rx of e.has || []) if (!new RegExp(rx, "i").test(text)) fails.push(`missing /${rx}/`);
  for (const rx of e.not || []) if (new RegExp(rx, "i").test(text)) fails.push(`should not match /${rx}/`);
  for (const t of e.tools || []) if (!(tools || []).some(x => x.name === t)) fails.push(`tool ${t} not used`);
  if (!text || !text.trim()) fails.push("empty answer");
  return fails;
}
async function timed(fn) { const t = Date.now(); const r = await fn(); return { ...r, ms: Date.now() - t }; }

async function runGeneral() {
  const ctx = context("?role=general");
  await ctx.XRayAI.health();
  const out = [];
  for (const tc of general) {
    const lang = tc.setup.lang || "en";
    const s = tc.setup.xray && ctx.XRAY_CONFIG.samples.find(x => x.id === tc.setup.xray);
    const a = s ? analyse(ctx, s) : null;
    const r = await timed(async () => ({ text: await ctx.XRayAI.chat(a, msgs(tc), lang), tools: [], mode: ctx.XRayAI.status.live ? "live model" : "offline writer" }));
    out.push({ tc, ...r, setupText: (s ? `X-Ray run for ${s.name} (score ${a.score})` : "No X-Ray yet") + (lang !== "en" ? `, language ${lang}` : "") });
    process.stdout.write(".");
  }
  return { out, live: ctx.XRayAI.status };
}

async function runEwealth() {
  const ctx = context("?role=ewealth");
  await ctx.XRayAI.health();
  const logins = await (await fetch(BASE + "/api/nj/demo-logins")).json();
  const adapter = ctx.NJRoles.ewealthAI(ctx.XRayAI);
  const out = [];
  for (const tc of ewealth) {
    const lang = tc.setup.lang || "en";
    const login = logins.ewealth.find(x => x.name.toLowerCase().startsWith(tc.setup.login));
    ctx.NJRoles.setToken(login.token);
    const me = await ctx.NJRoles.api("api/nj/me");
    const a = analyse(ctx, me.client.engineInput);
    // Capture which data tools the server used for this answer.
    let last = null;
    const origAsk = ctx.NJRoles.ask;
    ctx.NJRoles.ask = async o => (last = await origAsk(o));
    const r = await timed(async () => {
      last = null;
      let text = "";
      text = await adapter.chatStream(a, msgs(tc), lang, () => {}, {});
      const used = last && last.reply ? last : null;
      return { text, tools: used ? used.tools : [], mode: used ? (used.mode === "offline" ? "NJ data tools (rules router)" : `NJ data tools (${used.mode})`) : (ctx.XRayAI.status.live ? "general chat (live model)" : "general chat (offline writer)") };
    });
    ctx.NJRoles.ask = origAsk;
    out.push({ tc, ...r, setupText: `Logged in to E-Wealth as ${login.name}` + (lang !== "en" ? `, language ${lang}` : "") });
    process.stdout.write(".");
  }
  return { out, live: ctx.XRayAI.status };
}

async function runPartner() {
  const ctx = context("?role=partner");
  await ctx.XRayAI.health();
  const logins = await (await fetch(BASE + "/api/nj/demo-logins")).json();
  const out = [];
  for (const tc of partner) {
    const p = logins.partners.find(x => x.name.toLowerCase().startsWith(tc.setup.partner));
    ctx.NJRoles.setToken(p.token);
    let name = null;
    if (tc.setup.client) name = (await ctx.NJRoles.api("api/nj/clients/" + tc.setup.client)).profile.name;
    const r = await timed(async () => {
      const ans = await ctx.PartnerDesk.answer(msgs(tc), tc.setup.client, undefined);
      return { text: ans.content, tools: ans.tools, mode: ans.mode === "offline" ? "NJ data tools (rules router)" : ans.mode === "general" ? (ctx.XRayAI.status.live ? "general chat (live model)" : "general chat (offline writer)") : ans.mode ? `NJ data tools (${ans.mode})` : "help text" };
    });
    out.push({ tc, ...r, setupText: `Partner ${p.name}` + (name ? `, client open: ${name} (${tc.setup.client})` : ", no client open (whole book)") });
    process.stdout.write(".");
  }
  return { out, live: ctx.XRayAI.status };
}

const TITLE = { general: "General (public X-Ray)", ewealth: "E-Wealth client (inside NJ E-Wealth)", partner: "Partner (NJ Partner Desk)" };
const PROMPT = { general: "web/agent/agent.md", ewealth: "web/agent/agent.md + web/agent/ewealth.md", partner: "web/agent/partner.md" };
function write(role, { out, live }) {
  const pass = out.filter(r => !check(r.tc, r.text, r.tools).length).length;
  const lines = [
    `# Role tests: ${TITLE[role]}`, "",
    `- Run: ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC against ${BASE}`,
    `- AI: ${live.live ? `live model **${live.model}**` : "**offline** (no model configured: built-in offline writer + rules-based NJ data router)"}`,
    `- Agent prompt: \`${PROMPT[role]}\``,
    `- Data: MOCK NJ data (\`web/mock/nj-book.json\`, fictional people) and illustrative fund data`,
    `- Automatic checks passed: **${pass} / ${out.length}** (checks are listed under each case; a case with no checks passes if the answer is not empty)`,
    `- Re-run: \`cd web && python3 server.py --port 8099\`, then \`node scripts/role-tests.mjs http://localhost:8099 ${role}\``, "",
    "| # | Prompt | Result | Answered by | ms |", "|---|---|---|---|---|",
    ...out.map((r, i) => { const f = check(r.tc, r.text, r.tools); return `| ${i + 1} | ${r.tc.q.replace(/\|/g, "\\|")} | ${f.length ? "FAIL" : "pass"} | ${r.mode} | ${r.ms} |`; }),
    "",
  ];
  out.forEach((r, i) => {
    const f = check(r.tc, r.text, r.tools), e = r.tc.expect || {};
    lines.push(`## ${i + 1}. ${r.tc.q}`, "", `**Setup:** ${r.setupText}`, "");
    if (r.tc.history) lines.push("**Earlier in this chat:**", "", ...r.tc.history.map(m => `> ${m.role === "user" ? "Q" : "A"}: ${m.content}`), "");
    lines.push("**Prompt:**", "", "> " + r.tc.q, "", "**Response:**", "", ...r.text.trim().split("\n").map(l => "> " + l), "");
    lines.push(`**Answered by:** ${r.mode}${r.tools && r.tools.length ? ` · data lookups: ${r.tools.map(t => `\`${t.name}(${Object.entries(t.args || {}).map(([k, v]) => `${k}=${v}`).join(", ")})\``).join(", ")}` : ""}`, "");
    const want = [...(e.has || []).map(x => `contains /${x}/`), ...(e.not || []).map(x => `does not contain /${x}/`), ...(e.tools || []).map(x => `uses ${x}`)];
    lines.push(`**Checks:** ${want.length ? want.join("; ") : "answer not empty"} → **${f.length ? "FAIL: " + f.join("; ") : "pass"}**`, "", "---", "");
  });
  fs.writeFileSync(path.join(outDir, role + ".md"), lines.join("\n"));
  return { role, pass, total: out.length, live };
}

// The "top funds" ranking is built in the background from AMFI; wait until
// it is ready (or has failed, e.g. no internet) so every ranking case sees the same state.
for (let i = 0; i < 90; i++) {
  const st = await fetch(BASE + "/api/funds/top?period=3&n=3").then(r => r.json()).catch(() => ({ state: "error" }));
  if (!["building", "idle"].includes(st.state)) { console.log("market ranking:", st.state); break; }
  await new Promise(r => setTimeout(r, 2000));
}
const runs = { general: runGeneral, ewealth: runEwealth, partner: runPartner };
const results = [];
for (const role of Object.keys(runs)) {
  if (ONLY && ONLY !== role) continue;
  process.stdout.write(`${role} `);
  results.push(write(role, await runs[role]()));
  console.log(` ${results.at(-1).pass}/${results.at(-1).total}`);
}
if (!ONLY) {
  const live = results[0].live;
  fs.writeFileSync(path.join(outDir, "README.md"), [
    "# WealthGenix role tests", "",
    `300 prompts, 100 per role, run through the same code the website uses. AI: ${live.live ? "live model " + live.model : "offline (no model configured)"}.`, "",
    "| Role | Document | Checks passed |", "|---|---|---|",
    ...results.map(r => `| ${TITLE[r.role]} | [${r.role}.md](${r.role}.md) | ${r.pass} / ${r.total} |`), "",
    "Prompts and checks: `web/tests/role-cases.mjs`. Runner: `web/scripts/role-tests.mjs`.",
    "To test with the real model, set `XRAY_LLM_BASE_URL`, `XRAY_LLM_API_KEY` and `XRAY_LLM_MODEL` in `web/.env`, start `server.py`, and run the script again: these documents are rewritten with the model's answers.", "",
  ].join("\n"));
}
