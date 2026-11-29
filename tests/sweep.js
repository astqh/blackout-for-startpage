// The full sweep: every part, every view, at 1600 / 768 / 400 px, with the Blackout theme and without it (light and
// dark system setting). Each view gets a screenshot (into shots/sweep/, plus a contact sheet per setup to look at)
// and automatic checks: nothing wider than the screen, our boxes not overlapping the page or each other, every
// control named, no faint text, Tab reaches every control with a visible focus ring, Esc closes what's open, no page
// errors. Startpage sample pages always; the SearXNG views when a SearXNG runs on 127.0.0.1:8888 and the scripts
// support it. Usage: node tests/sweep.js [quick]   (quick: 1600 and 400, theme on and light; no theme + dark at 1600)
const fs = require("fs"), path = require("path");
const { initScript, launch, ai, reporter, IAsettings, src } = require("./lib");
const { routeStartpage } = require("./sp-pages");
const { AUDIT } = require("./ui-audit");
const { check, done } = reporter();
const OUT = path.join(__dirname, "shots", "sweep");
fs.mkdirSync(OUT, { recursive: true });
const QUICK = process.argv.includes("quick");
const SX = src("scripts/tweaks.user.js").includes("searx");
const SP_URL = (q) => "https://www.startpage.com/sp/search?query=" + encodeURIComponent(q);
const SX_URL = (q, cat) => "http://127.0.0.1:8888/search?q=" + encodeURIComponent(q) + (cat ? "&categories=" + cat : "");
const HOSTS = ["#sp-instant-answer", "#sp-quick-widget", "#sp-home", "#spt-ui", "#sp-f1-widget"];

// inside the page: our boxes overlapping each other or the page's own parts
const OVERLAPS = (sel) => {
  const ours = Array.from(document.querySelectorAll(sel)).filter((e) => e.offsetHeight && getComputedStyle(e).position !== "fixed" && getComputedStyle(e).position !== "absolute");
  const page = Array.from(document.querySelectorAll(".w-gl > .result:not(.h), #urls > .result, #urls article.result-images, header, form#search, #search, #sidebar, #answers, #corrections, .dialog-error-block"))
    .filter((e) => e.offsetHeight && !ours.some((o) => o.contains(e) || e.contains(o)));
  const hit = (a, b) => { const r = a.getBoundingClientRect(), s = b.getBoundingClientRect(); const w = Math.min(r.right, s.right) - Math.max(r.left, s.left), h = Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top); return w > 2 && h > 2; };
  const out = [];
  for (const o of ours) { for (const e of page) if (hit(o, e)) out.push((o.id || o.className) + " × " + (e.id || e.tagName + "." + String(e.className).slice(0, 30)));
    for (const o2 of ours) if (o2 !== o && !o.contains(o2) && !o2.contains(o) && hit(o, o2) && (o.id || "") < (o2.id || "")) out.push(o.id + " × " + o2.id); }
  return out;
};
// Tab through the page: which of our controls get focus, and does each show a focus ring
// (a ring is any visible change when focused: outline, shadow, border or background, on the control or the box around it)
async function tabWalk(p, steps) {
  await p.evaluate(() => {
    document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0);
    const sig = (el) => [el, el.parentElement, el.parentElement && el.parentElement.parentElement].filter(Boolean).map((e) => { const c = getComputedStyle(e); return [c.outlineStyle, c.outlineWidth, c.boxShadow, c.borderColor, c.backgroundColor].join("/"); }).join("|");
    window.__sig = sig; window.__base = new Map();
    const walk = (root) => { for (const el of root.querySelectorAll("*")) { if (el.shadowRoot) walk(el.shadowRoot); if (/^(BUTTON|INPUT|SELECT|TEXTAREA|A|SUMMARY)$/.test(el.tagName)) window.__base.set(el, sig(el)); } };
    walk(document);
  });
  const seen = new Map();
  for (let i = 0; i < steps; i++) {
    await p.keyboard.press("Tab");
    const f = await p.evaluate(() => {
      let el = document.activeElement, host = null;
      while (el && el.shadowRoot && el.shadowRoot.activeElement) { host = el; el = el.shadowRoot.activeElement; }
      if (!host) return null;
      const base = window.__base.get(el), ring = base === undefined || window.__sig(el) !== base;
      return { key: (host.id || host.tagName) + " " + el.tagName + "." + el.className + " " + (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 24), ring, visible: el.getClientRects().length > 0 };
    });
    if (f && !seen.has(f.key)) seen.set(f.key, f);
  }
  return Array.from(seen.values());
}
// each view: how to get there, which boxes to check, and how to close what it opened with Esc
const VIEWS = [
  { name: "home", url: () => "https://www.startpage.com/", hosts: ["#sp-home"] },
  { name: "home-customize", url: () => "https://www.startpage.com/", hosts: ["#sp-home"], act: async (p) => p.evaluate(() => document.getElementById("sp-home").shadowRoot.querySelector("[data-a=edit]").click()),
    esc: (p) => p.evaluate(() => !!document.getElementById("sp-home").shadowRoot.querySelector("[data-a=done]")) },
  { name: "home-look", url: () => "https://www.startpage.com/", hosts: ["#sp-home"], act: async (p) => { await p.evaluate(() => document.getElementById("sp-home").shadowRoot.querySelector("[data-a=edit]").click()); await p.evaluate(() => document.getElementById("sp-home").shadowRoot.querySelector("[data-a=look]").click()); } },
  { name: "answer", url: () => SP_URL("why is the sky blue"), wait: 2500, hosts: ["#sp-instant-answer"], act: async (p) => { await p.evaluate(() => { const i = document.getElementById("sp-instant-answer").shadowRoot.querySelector(".ask input"); i.value = "what is rayleigh scattering"; i.closest("form").requestSubmit(); }); await p.waitForTimeout(1500); } },
  { name: "answer-menu", url: () => SP_URL("why is the sky blue"), wait: 2500, hosts: ["#sp-instant-answer"], act: (p) => p.evaluate(() => document.getElementById("sp-instant-answer").shadowRoot.querySelector(".dots").click()),
    esc: (p) => p.evaluate(() => !document.getElementById("sp-instant-answer").shadowRoot.querySelector(".menu").hidden) },
  { name: "ia-settings", url: () => SP_URL("why is the sky blue"), wait: 2200, hosts: ["#sp-instant-answer"], act: (p) => p.evaluate(() => window.__menuFns["instant-answer: Instant Answer settings"]()),
    esc: (p) => p.evaluate(() => !!document.getElementById("sp-instant-answer").shadowRoot.querySelector(".overlay")) },
  { name: "conversation", url: () => SP_URL("why is the sky blue"), wait: 2200, hosts: ["#sp-instant-answer"], act: async (p) => { await p.evaluate(() => document.getElementById("sp-instant-answer").shadowRoot.querySelector(".conv-open").click()); await p.waitForTimeout(400); },
    esc: (p) => p.evaluate(() => !!document.getElementById("sp-instant-answer").shadowRoot.querySelector(".conv")) },
  { name: "result-menu", url: () => SP_URL("why is the sky blue"), wait: 2000, hosts: ["#spt-ui"], act: (p) => p.evaluate(() => document.querySelector(".w-gl > .result .wgl-title-link-container + span").shadowRoot.querySelector("button").click()),
    esc: (p) => p.evaluate(() => !document.getElementById("spt-ui").shadowRoot.querySelector(".menu").hidden) },
  { name: "sites-panel", url: () => SP_URL("why is the sky blue"), wait: 2000, hosts: ["#spt-ui"], act: (p) => p.evaluate(() => window.__menuFns["tweaks: Hidden and pinned sites…"]()),
    esc: (p) => p.evaluate(() => !!document.getElementById("spt-ui").shadowRoot.querySelector(".overlay")) },
  { name: "keys-panel", url: () => SP_URL("why is the sky blue"), wait: 2000, hosts: ["#spt-ui"], act: async (p) => { await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press("?"); },
    esc: (p) => p.evaluate(() => !!document.getElementById("spt-ui").shadowRoot.querySelector(".overlay")) },
  { name: "timer", url: () => SP_URL("5 minute timer"), hosts: ["#sp-quick-widget"] },
  { name: "timer-options", url: () => SP_URL("5 minute timer"), hosts: ["#sp-quick-widget"], act: (p) => p.evaluate(() => document.getElementById("sp-quick-widget").shadowRoot.querySelector(".gear").click()) },
  { name: "currency", url: () => SP_URL("100 euros"), hosts: ["#sp-quick-widget"] },
  { name: "units", url: () => SP_URL("6 ft 2 in to cm"), hosts: ["#sp-quick-widget"] },
  { name: "colour", url: () => SP_URL("#a3c4ff"), hosts: ["#sp-quick-widget"] },
  { name: "dice", url: () => SP_URL("roll 2d6"), hosts: ["#sp-quick-widget"] },
  { name: "parcel", url: () => SP_URL("track 1Z999AA10123456784"), hosts: ["#sp-quick-widget"] },
  { name: "speed-done", url: () => SP_URL("speed test"), hosts: ["#sp-quick-widget"], act: async (p) => { await p.evaluate(() => document.getElementById("sp-quick-widget").shadowRoot.querySelector(".go").click()); await p.waitForFunction(() => /Done|stopped/.test(document.getElementById("sp-quick-widget").shadowRoot.querySelector(".state").textContent), null, { timeout: 60000 }); await p.waitForTimeout(500); } },
  { name: "translate", url: () => SP_URL("parle francais english"), hosts: ["#sp-quick-widget"] },
  { name: "did-you-mean", url: () => SP_URL("javscript closures"), hosts: ["#sp-quick-widget"] },
  { name: "typo-card", url: () => SP_URL("5 minut timer"), hosts: ["#sp-quick-widget"] },
];
const SX_VIEWS = [
  { name: "sx-home", url: () => "http://127.0.0.1:8888/", hosts: ["#sp-home"] },
  { name: "sx-answer", url: () => SX_URL("why is the sky blue"), wait: 2500, hosts: ["#sp-instant-answer"] },
  { name: "sx-quick", url: () => SX_URL("flip a coin"), wait: 2000, hosts: ["#sp-quick-widget", "#sp-instant-answer"] },
  { name: "sx-result-menu", url: () => SX_URL("why is the sky blue"), wait: 2000, hosts: ["#spt-ui"], act: (p) => p.evaluate(() => document.querySelector("#urls .result span[style*='float']").shadowRoot.querySelector("button").click()),
    esc: (p) => p.evaluate(() => !document.getElementById("spt-ui").shadowRoot.querySelector(".menu").hidden) },
  { name: "sx-images", url: () => SX_URL("husky", "images"), wait: 2200, hosts: [] },
  { name: "sx-images-filter", url: () => SX_URL("husky", "images"), wait: 2200, hosts: [], act: (p) => p.evaluate(() => document.querySelector('.spt-img-filters button[data-f="tall"]').click()) },
  { name: "sx-videos", url: () => SX_URL("rust", "videos"), wait: 2200, hosts: [] },
  { name: "sx-did-you-mean", url: () => SX_URL("javscript closures"), wait: 2200, hosts: ["#sp-quick-widget"] },
];
(async () => {
  const browser = await launch();
  const setups = [];
  for (const w of QUICK ? [1600, 400] : [1600, 768, 400]) for (const [theme, scheme] of QUICK ? [[true, "dark"], [false, "light"]] : [[true, "dark"], [false, "light"], [false, "dark"]]) setups.push({ w, theme, scheme });
  if (QUICK) setups.push({ w: 1600, theme: false, scheme: "dark" }); // no theme, dark system setting: once, wide
  const sxUp = SX && await fetch("http://127.0.0.1:8888/").then((r) => r.ok).catch(() => false);
  const sheets = {};
  for (const su of setups) {
    const tag = su.w + "-" + (su.theme ? "blackout" : su.scheme);
    const ctx = await browser.newContext({ viewport: { width: su.w, height: su.w === 400 ? 860 : 1000 }, colorScheme: su.scheme });
    await ctx.route("https://speed.cloudflare.com/**", (r) => r.fulfill({ status: 200, headers: { "cf-ray": "1-YYZ", "access-control-allow-origin": "*", "access-control-expose-headers": "cf-ray" }, body: Buffer.alloc(Math.min(+new URL(r.request().url()).searchParams.get("bytes") || 0, 2e6)) }));
    await ctx.route("https://api.frankfurter.dev/**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ date: "2026-11-27", rates: { USD: 1.05, GBP: 0.85, CAD: 1.47, JPY: 160 } }) }));
    await ctx.route(/\/autocompleter\?/, (r) => r.fulfill({ contentType: "application/json", body: '["javascript closures"]' }));
    await routeStartpage(ctx, { light: su.scheme === "light" && !su.theme, empty: (q) => /javscript/.test(q), suggest: (q) => [q, ["javascript closures"]] });
    const views = VIEWS.concat(sxUp ? SX_VIEWS : []);
    sheets[tag] = [];
    for (const v of views) {
      const isSX = v.name.startsWith("sx-");
      await ctx.addInitScript(() => {});                                   // (scripts are added per page below)
      const p = await ctx.newPage(); const errors = []; p.on("pageerror", (e) => errors.push(e.message));
      await p.addInitScript(initScript(su.theme ? (isSX ? "searxng" : "startpage") : false));
      await p.goto(isSX ? "http://127.0.0.1:8888/" : "https://www.startpage.com/sp/search?query=x");
      await p.evaluate(([s, sx]) => { localStorage.clear(); localStorage.setItem("__gm_instant-answer:settings", s); if (sx) localStorage.setItem("__gm_instant-answer:searxngHosts", '["127.0.0.1:8888"]'); }, [IAsettings(), isSX]);
      await ai.reset();
      await p.goto(v.url()); await p.waitForTimeout(v.wait || 1500);
      if (v.act) { try { await v.act(p); } catch (e) { errors.push("could not open view: " + e.message.split("\n")[0]); } await p.waitForTimeout(500); }
      const file = path.join(OUT, tag + "-" + v.name + ".png");
      await p.screenshot({ path: file, fullPage: false });
      sheets[tag].push({ name: v.name, file });
      const name = tag + " " + v.name;
      const docOverflow = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 ? document.documentElement.scrollWidth : 0);
      check(name + ": nothing wider than the screen", !docOverflow, docOverflow);
      const ov = await p.evaluate(OVERLAPS, HOSTS.join(", "));
      check(name + ": our boxes don't overlap the page or each other", !ov.length, ov.join(" | "));
      for (const h of v.hosts) {
        const a = await p.evaluate(AUDIT, h);
        check(name + " " + h + ": no overflow, unnamed controls or faint text", !a.overflow.length && !a.unnamed.length && !a.contrast.length, JSON.stringify(a));
      }
      if (v.hosts.length && su.w === 1600) {
        const walk = await tabWalk(p, 40);
        const noRing = walk.filter((f) => f.visible && !f.ring).map((f) => f.key);
        check(name + ": Tab reaches our controls, each with a focus ring", walk.length > 0 && !noRing.length, (walk.length ? "" : "no control reached; ") + noRing.join(" | "));
      }
      if (v.esc) {
        if (!(await v.esc(p).catch(() => false))) { await v.act(p).catch(() => {}); await p.waitForTimeout(300); }   // open it again if the Tab walk closed it
        const open = await v.esc(p).catch(() => false);
        await p.keyboard.press("Escape"); await p.waitForTimeout(300);
        const still = await v.esc(p).catch(() => false);
        check(name + ": Esc closes it", open && !still, "open before: " + open + ", open after Esc: " + still);
      }
      check(name + ": no page errors", !errors.length, errors.join(" | "));
      await p.close();
    }
    await ctx.close();
  }
  // contact sheets: all views of one setup on one image, to look through
  const page = await (await browser.newContext({ viewport: { width: 1800, height: 1200 } })).newPage();
  for (const [tag, list] of Object.entries(sheets)) {
    const html = "<body style='margin:0;background:#333;font:14px sans-serif;color:#fff;display:grid;grid-template-columns:repeat(4,1fr);gap:6px;padding:6px'>" +
      list.map((x) => "<figure style='margin:0'><img style='width:100%;display:block' src='data:image/png;base64," + fs.readFileSync(x.file).toString("base64") + "'><figcaption>" + x.name + "</figcaption></figure>").join("") + "</body>";
    await page.setContent(html); await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, "sheet-" + tag + ".png"), fullPage: true });
  }
  await browser.close(); done();
})().catch((e) => { console.error(e); done(); process.exitCode = 1; });
