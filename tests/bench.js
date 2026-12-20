// Repeatable benchmarks for the hot paths. Prints one table; --json for machine output, --check to fail when a
// number goes over its budget (BUDGETS below), --profile to also print the top functions of a CPU profile.
//  - size: each script and theme, raw and gzipped
//  - compile: V8 parse/compile time of each script (node's vm, same engine as Chromium), median of 15
//  - pure code: the keyword fixer, Instant Answer's classify() and bestPassages(), median of 15 batches
//  - pages (Startpage sample pages, the stand-in AI): extra main-thread time the scripts add over the bare page
//    (script, layout, style), long tasks, and when each part's box first appears. Median of RUNS fresh contexts.
// Usage: node tests/bench.js [--json] [--check] [--profile [page]] [--runs N]   (page: results, quick, home, ...)
const fs = require("fs"), zlib = require("zlib"), vm = require("vm");
const { src, initScript, launch, IAsettings, shim, SCRIPTS } = require("./lib");
const { routeStartpage } = require("./sp-pages");
const arg = (k) => process.argv.includes(k);
const PROFILE = arg("--profile") ? (process.argv[process.argv.indexOf("--profile") + 1] || "").replace(/^--.*/, "") || "results" : "";
const RUNS = +(process.argv[process.argv.indexOf("--runs") + 1] || 0) || 9;
const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const round = (v, d = 1) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);
const FILES = ["scripts/tweaks.user.js", "scripts/home.user.js", "scripts/f1.user.js", "scripts/quick.user.js", "scripts/instant-answer.user.js", "theme/blackout.user.css", "theme/blackout-searxng.user.css"].filter((f) => { try { src(f); return true; } catch (e) { return false; } });
// budgets for --check: generous enough to pass on a busy machine, tight enough to catch a real regression
const BUDGETS = { "fix 20 searches (ms)": 6, "classify 18 searches (ms)": 2, "bestPassages 60 KB (ms)": 3, "results: start-up ms, all": 12, "quick: start-up ms, all": 12, "home: start-up ms, all": 30,
  "results: long tasks": 0, "quick: long tasks": 0, "home: long tasks": 0, "quick: #sp-quick-widget shown at ms": 400, "home: #sp-home shown at ms": 900 };

function pure() {
  const out = {};
  const timeIt = (fn, batches = 15) => { fn(); const t = []; for (let i = 0; i < batches; i++) { const t0 = process.hrtime.bigint(); fn(); t.push(Number(process.hrtime.bigint() - t0) / 1e6); } return median(t); };
  // the keyword fixer of quick answers, taken from its source (as tests/diction.js does)
  const s = src("scripts/quick.user.js");
  const block = s.slice(s.indexOf("  const COMMON = new Set("), s.indexOf("    return changed ? out.join(\" \") : null;\n  }") + 46);
  const lit = (name) => { const i = s.indexOf("const " + name + " = "); return i < 0 ? "{}" : s.slice(i + name.length + 9, s.indexOf("};\n", i) + 1); };
  const voc = s.slice(s.indexOf('/*VOCAB*/"') + 10, s.indexOf('"/*/VOCAB*/'));
  const fix = new Function(block + "\nconst CUR_WORDS = " + lit("CUR_WORDS") + ", LANGS = " + lit("LANGS") + ";\n" +
    "const V = new Set((" + JSON.stringify(voc) + " + ' ' + Object.keys(CUR_WORDS).join(' ') + ' ' + Object.keys(LANGS).join(' ')).split(/\\s+/).filter((w) => /^[a-z]{3,}$/.test(w)));\nreturn { fix: (t) => fixWords(t, V), size: V.size };")();
  const searches = ["5 minut timer", "spead test", "flip a coinn", "100 eruos", "good morning in frnech", "why is the sky blue", "best pizza near me", "how to tie a tie",
    "javscript closures explained", "weather tomorrow toronto", "convert 5 kilomters to miles", "thank you in spansih", "roll a dcie", "internet sped test", "random numbr",
    "taylor swift concert tickets", "rust borrow checker", "what time is it in tokyo", "currency converter", "colour picker"];
  out["fix 20 searches (ms)"] = timeIt(() => { for (const q of searches) fix.fix(q); });
  out["fixer vocabulary (words)"] = fix.size;
  // Instant Answer: classify() and bestPassages()
  const ia = src("scripts/instant-answer.user.js");
  const line = (start) => ia.slice(ia.indexOf(start), ia.indexOf("\n", ia.indexOf(start)));
  const blk = (start, end) => ia.slice(ia.indexOf(start), ia.indexOf(end, ia.indexOf(start)));
  const T = new Function([line("const NAV ="), line('"wikipedia spotify'), line('"chatgpt claude'), line('"classroom drive'), line("const Q_START ="), line("const Q_ANY ="), line("const NO_AI ="), line("const MATH ="),
    blk("function classify(", "\n  }\n") + "\n  }", blk("function classifyAsTyped(", "\n  }\n") + "\n  }",
    blk("  const COMMON = new Set(", "  // The question words classify() listens for"), line("const Q_VOCAB ="),
    line("const STOP = new Set("), line("const termsOf ="), blk("function bestPassages(", "\n  }\n") + "\n  }"].join("\n") + "\nreturn { classify, bestPassages };")();
  const qs = ["why is the sky blue", "how to boil an egg", "firefox vs brave", "youtube", "gmail login", "12*7", "github.com", "site:reddit.com rust", "best laptop 2026", "\"exact phrase\"",
    "toronto weather", "what's the capital of australia", "rust borrow checker lifetimes explained simply", "taylor swift lyrics", "waht is a heat pump", "diffrence between tcp and udp", "heat pump", "youtub"];
  out["classify 18 searches (ms)"] = timeIt(() => { for (const q of qs) T.classify(q); });
  const para = (i) => "Paragraph " + i + ". " + (i % 7 === 0 ? "Rayleigh scattering makes the sky blue because shorter wavelengths scatter more. " : "") + "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.";
  const text = Array.from({ length: 460 }, (_, i) => para(i)).join("\n").slice(0, 60000);
  out["bestPassages 60 KB (ms)"] = timeIt(() => T.bestPassages(text, "why is the sky blue rayleigh scattering", 6000));
  return out;
}

function sizes() {
  const out = {};
  for (const f of FILES) { const b = Buffer.from(src(f)); out[f.replace(/^.*\//, "")] = { kb: round(b.length / 1024), gzipKb: round(zlib.gzipSync(b, { level: 9 }).length / 1024) }; }
  return out;
}
function compile() {
  const out = {};
  for (const f of FILES.filter((x) => x.endsWith(".js"))) {
    const code = "(function(){" + src(f) + "\n})"; const t = [];
    for (let i = 0; i < 15; i++) { const t0 = process.hrtime.bigint(); new vm.Script(code + "//" + i, { filename: f + i }); t.push(Number(process.hrtime.bigint() - t0) / 1e6); }
    out[f.replace(/^.*\//, "")] = round(median(t), 2);
  }
  return out;
}

// inside the page, before anything else: when each of our boxes first appears, and long tasks
const PROBE = `(() => { window.__seen = {}; window.__long = []; const ids = ["sp-instant-answer", "sp-quick-widget", "sp-home", "spt-ui", "sp-f1-widget"];
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(Math.round(e.duration)); }).observe({ type: "longtask", buffered: true }); } catch (e) {}
  new MutationObserver(() => { for (const id of ids) if (!window.__seen[id] && document.getElementById(id)) window.__seen[id] = Math.round(performance.now()); })
    .observe(document, { childList: true, subtree: true }); })();`;
const PAGES = {
  results: { url: "https://www.startpage.com/sp/search?query=" + encodeURIComponent("why is the sky blue"), wait: 1800 },
  quick: { url: "https://www.startpage.com/sp/search?query=" + encodeURIComponent("5 km in miles"), wait: 1500 },
  home: { url: "https://www.startpage.com/", wait: 1500 },
};
// the SearXNG pages too, when the scripts support it and a SearXNG runs on 127.0.0.1:8888 (see tests/README.md)
const SX = src("scripts/tweaks.user.js").includes("searx");
const SX_PAGES = { "sx results": { url: "http://127.0.0.1:8888/search?q=" + encodeURIComponent("why is the sky blue"), wait: 1800, sx: true },
  "sx home": { url: "http://127.0.0.1:8888/", wait: 1500, sx: true } };
// the scripts as Violentmonkey runs them, each one's own start-up (its synchronous first run) timed in the page
function timedInit(sx) {
  let out = initScript(sx ? "searxng" : "startpage", []);
  for (const [name, at] of SCRIPTS) {
    const body = "{ const __t = performance.now(); " + shim(name) + src("scripts/" + name + ".user.js") + "\n})(); (window.__boot = window.__boot || {})[" + JSON.stringify(name) + "] = performance.now() - __t; }";
    out += at === "start" ? body + "\n" : `document.addEventListener("DOMContentLoaded", () => ${body});\n`;
  }
  return out;
}
async function pageRun(browser, page, withScripts, profile) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(PROBE);
  if (withScripts) {
    await ctx.addInitScript(`try { if (!localStorage.getItem("__gm_instant-answer:settings")) localStorage.setItem("__gm_instant-answer:settings", ${JSON.stringify(IAsettings())}); } catch (e) {}`);
    await ctx.addInitScript(timedInit(PAGES[page].sx));
  }
  await routeStartpage(ctx);
  const p = await ctx.newPage(); const cdp = await ctx.newCDPSession(p);
  await cdp.send("Performance.enable");
  if (profile) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 100 }); await cdp.send("Profiler.start"); }
  await p.goto(PAGES[page].url); await p.waitForTimeout(PAGES[page].wait);
  const m = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
  const probe = await p.evaluate(() => ({ seen: window.__seen, long: window.__long, boot: window.__boot || {} }));
  let prof = null; if (profile) prof = (await cdp.send("Profiler.stop")).profile;
  await ctx.close();
  return { boot: probe.boot, script: m.ScriptDuration * 1000, layout: m.LayoutDuration * 1000, layouts: m.LayoutCount, styles: m.RecalcStyleCount, style: m.RecalcStyleDuration * 1000, task: m.TaskDuration * 1000, seen: probe.seen, long: probe.long, prof };
}
function topFunctions(profs, n = 12) {   // self time per function, added up over every profiled run
  const self = new Map();
  for (const prof of profs) { const byId = new Map(prof.nodes.map((x) => [x.id, x]));
  const dt = prof.timeDeltas; for (let i = 0; i < prof.samples.length; i++) { const node = byId.get(prof.samples[i]); const f = node.callFrame;
    if (/^\((idle|program|root)\)$/.test(f.functionName)) continue;
    const k = (f.functionName || "(anonymous)") + " " + (f.url ? f.url.replace(/^.*\//, "").slice(0, 30) : "init") + ":" + (f.lineNumber + 1); self.set(k, (self.get(k) || 0) + (dt[i] || 0) / 1000); } }
  return Array.from(self.entries()).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, ms]) => k + "  " + round(ms) + " ms");
}
async function pages() {
  const out = {}, browser = await launch(); const prof = [];
  if (SX && await fetch("http://127.0.0.1:8888/").then((r) => r.ok, () => false)) Object.assign(PAGES, SX_PAGES);
  for (const page of Object.keys(PAGES)) {
    const bare = [], ours = [];
    for (let i = 0; i < RUNS; i++) { bare.push(await pageRun(browser, page, false)); ours.push(await pageRun(browser, page, true, page === PROFILE)); }
    const d = (k) => round(median(ours.map((r) => r[k])) - median(bare.map((r) => r[k])));
    out[page + ": added script ms"] = d("script"); out[page + ": added layout ms"] = d("layout"); out[page + ": added style ms"] = d("style");
    out[page + ": added layouts"] = d("layouts"); out[page + ": added style recalcs"] = d("styles");
    out[page + ": long tasks"] = median(ours.map((r) => r.long.length));
    for (const [name] of SCRIPTS) out[page + ": start-up ms " + name] = round(median(ours.map((r) => r.boot[name]).filter((v) => v != null)), 2);
    out[page + ": start-up ms, all"] = round(median(ours.map((r) => Object.values(r.boot).reduce((a, b) => a + b, 0))), 2);
    const ids = new Set(ours.flatMap((r) => Object.keys(r.seen)));
    for (const id of ids) out[page + ": #" + id + " shown at ms"] = median(ours.map((r) => r.seen[id]).filter((v) => v != null));
    for (const r of ours) if (r.prof) prof.push(r.prof);
  }
  await browser.close();
  return { out, prof };
}

(async () => {
  const t0 = Date.now();
  const res = { size: sizes(), compileMs: compile(), pure: pure() };
  const pg = await pages(); res.pages = pg.out;
  if (pg.prof.length) res.topFunctions = topFunctions(pg.prof);
  res.benchSeconds = round((Date.now() - t0) / 1000);
  if (arg("--json")) console.log(JSON.stringify(res, null, 1));
  else {
    console.log("size (KB raw / gzip):"); for (const [k, v] of Object.entries(res.size)) console.log("  " + k.padEnd(28) + v.kb + " / " + v.gzipKb);
    console.log("compile (ms):"); for (const [k, v] of Object.entries(res.compileMs)) console.log("  " + k.padEnd(28) + v);
    console.log("pure code:"); for (const [k, v] of Object.entries(res.pure)) console.log("  " + k.padEnd(34) + round(v, 3));
    console.log("pages (median of " + RUNS + "):"); for (const [k, v] of Object.entries(res.pages)) console.log("  " + k.padEnd(42) + v);
    if (res.topFunctions) { console.log("top functions, " + PROFILE + " page (self time, all " + RUNS + " runs added up):"); for (const l of res.topFunctions) console.log("  " + l); }
  }
  if (arg("--check")) {
    const all = Object.assign({}, res.pure, res.pages); let bad = 0;
    for (const [k, max] of Object.entries(BUDGETS)) { const v = all[k]; const ok = v != null && v <= max; if (!ok) bad++; console.log((ok ? "PASS " : "FAIL ") + k + " = " + v + " (budget " + max + ")"); }
    console.log("== " + (Object.keys(BUDGETS).length - bad) + "/" + Object.keys(BUDGETS).length + " passed");
    process.exitCode = bad ? 1 : 0;
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
