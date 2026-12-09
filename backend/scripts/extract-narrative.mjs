// Turns the demo-mode AI writer phrase sets (web/js/i18n.js HI / GU, plus the
// English set in narrative-en.cjs) into plain templates with {0}, {1}...
// placeholders: backend/src/main/resources/i18n/narrative-<lang>.json.
// Functions with optional parts get one template per variant: key_<bits>.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const src = fs.readFileSync(path.join(root, "web/js/i18n.js"), "utf8");
const grab = name => { const s = src.indexOf(`const ${name} = {`); const e = src.indexOf("\n  };", s); return vm.runInNewContext("(" + src.slice(s + `const ${name} = `.length, e + 4) + ")"); };
const sets = { en: require("./narrative-en.cjs"), hi: grab("HI"), gu: grab("GU") };
// Argument positions that switch optional text on or off.
const OPTIONAL = { sMixed: [1, 2], sNon: [2, 4, 5, 6], iPerf: [2], iPerfOk: [0] };
const ph = i => `{${i}}`;
for (const [lang, W] of Object.entries(sets)) {
  const out = {};
  for (const [k, v] of Object.entries(W)) {
    if (typeof v !== "function") { out[k] = v; continue; }
    const n = v.length;
    const args = Array.from({ length: n }, (_, i) => (k === "fFi" && i === 1 ? [ph(1)] : ph(i)));
    const opt = OPTIONAL[k];
    if (!opt) { out[k] = v(...args); continue; }
    for (let m = 0; m < 1 << opt.length; m++) {
      const a = args.slice(); const bits = opt.map((p, j) => ((m >> j) & 1 ? "1" : "0"));
      opt.forEach((p, j) => { if (bits[j] === "0") a[p] = null; });
      out[`${k}_${bits.join("")}`] = v(...a);
    }
  }
  const f = path.join(root, `backend/src/main/resources/i18n/narrative-${lang}.json`);
  fs.writeFileSync(f, JSON.stringify(out, null, 1) + "\n");
  console.log(lang, Object.keys(out).length);
}
