// What the browser tests of the three apps share: their servers, a page with its
// checks, and the steps every scan has. Used by general|client|partner/tests/e2e.mjs.
// Needs Playwright.
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
export const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const SHOTS = process.argv[2] || null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
export const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wg-e2e-"));
export const freePort = () => new Promise(r => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
const procs = [];
process.on("exit", () => { procs.forEach(p => p.kill()); fs.rmSync(tmp, { recursive: true, force: true }); });
export const up = async (args, env, url) => {
  procs.push(spawn("python3", args, { cwd: WEB, env: { ...process.env, ...env }, stdio: "ignore" }));
  for (let i = 0; i < 80; i++) { try { await fetch(url); return; } catch (_) { await new Promise(r => setTimeout(r, 100)); } }
  throw new Error("did not start: " + args.join(" "));
};
let llm;
/** Starts one app as its teammate does, with a mock AI model and a temporary database. Gives its port. */
export async function app(name, flavor = "nj", env = {}) {
  if (!llm) { llm = await freePort(); await up(["shared/tests/mock_llm.py", String(llm), "ok"], {}, `http://127.0.0.1:${llm}/`); }
  const port = await freePort(), file = path.join(tmp, `${name}-${flavor}`);
  await up([`${name}/start.py`, "--port", String(port), "--flavor", flavor], { XRAY_LLM_BASE_URL: `http://127.0.0.1:${llm}/v1`, XRAY_LLM_MODEL: "mock", XRAY_LIVE_DATA: "0", XRAY_TOP_WARM: "0", XRAY_CHAT_LOG: "0", XRAY_STT_URL: "", XRAY_TTS_URL: "",
    XRAY_MFC_ENV: "off", XRAY_DB_FILE: file + ".db", XRAY_LEADS_FILE: file + ".jsonl", ...env }, `http://127.0.0.1:${port}/api/health`);
  return port;
}

let failed = 0, browser;
const ok = (name, cond, extra = "") => { console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : "  " + extra}`); if (!cond) failed++; };
async function visit(name, { port, query = "", phone = false }, steps) {
  const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1366, height: 820 }, isMobile: phone, hasTouch: phone });
  const p = await ctx.newPage(), errors = [];
  p.setDefaultTimeout(12000);
  p.on("pageerror", e => errors.push(e.message));
  p.on("console", m => { if (/Content Security Policy|Refused to/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  const t = (n, c, x) => ok(`${name}: ${n}`, c, x);
  t.shot = async n => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `${name.replace(/\W+/g, "-")}-${n}.jpg`), type: "jpeg", quality: 75 }); };
  t.fits = async n => { const o = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); t(`${n} fits the screen width`, o <= 0, `${o}px too wide`); };
  try { await p.goto(`http://127.0.0.1:${port}/${query}`, { waitUntil: "domcontentloaded" }); await steps(p, t); } catch (e) { t("ran to the end", false, e.message.split("\n")[0]); await t.shot("failed"); }
  t("no script or security-policy errors", !errors.length, errors.join(" | "));
  await ctx.close();
}
export const scanned = p => p.waitForFunction(() => document.body.classList.contains("report-mode") && +document.querySelector("#scoreVal").textContent > 0, null, { timeout: 25000 });

// What the form and the "about you" step ask for; nothing is filled in for the visitor any more.
export const about = async (p, form, { sip = "20000" } = {}) => { for (const [k, v] of Object.entries({ age: "34", sip, goalName: "Child's education", goalAmount: "3000000", goalYears: "9" })) await p.fill(`${form} [name=${k}]`, v); };
/** Model answers under the test's control: each waits for release(question), then repeats the question. */
export async function slowModel(p) {
  const held = new Map(), seen = [];
  await p.route(/\/api\/(chat|nj\/ask)$/, async r => {
    const body = r.request().postDataJSON(), q = body.messages[body.messages.length - 1].content;
    seen.push({ q, body }); await new Promise(go => held.set(q, go));
    const reply = `You asked: ${q}`;
await r.fulfill(/nj/.test(r.request().url()) ? { json: { reply, tools: [], mode: "live-tools" } } : { contentType: "text/plain", body: reply }).catch(() => {});
  });
  return { seen, release: async q => { for (let i = 0; i < 100 && !held.has(q); i++) await p.waitForTimeout(50); held.get(q)(); } };
}
/** Runs the jobs, [name, { port, query, phone }, steps], four at a time. ONLY="scan en" runs one part. */
export async function run(jobs) {
  browser = await chromium.launch();
  if (process.env.ONLY) jobs = jobs.filter(j => j[0].includes(process.env.ONLY));
  while (jobs.length) await Promise.all(jobs.splice(0, 4).map(j => visit(...j)));
  await browser.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
}
