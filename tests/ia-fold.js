// Instant Answer folds a long answer to a few lines with "Show more" (while it streams and at the end), and leaves a
// short one open. Startpage sample pages, stand-in AI ("long" mode for the long answer).
const { initScript, launch, ai, reporter, IAsettings } = require("./lib");
const { routeStartpage } = require("./sp-pages");
const { check, done } = reporter();
const state = (p) => p.evaluate(() => { const h = document.getElementById("sp-instant-answer"); if (!h) return null; const r = h.shadowRoot, b = r.querySelector(".body"), m = r.querySelector(".more");
  return { text: b ? b.textContent.length : 0, clamped: !!(b && b.classList.contains("clamped")), more: !!(m && !m.hidden), h: b ? Math.round(b.getBoundingClientRect().height) : 0, writing: !!r.querySelector(".ov.busy") }; });
(async () => {
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(`localStorage.setItem("__gm_instant-answer:settings", ${JSON.stringify(IAsettings())})`);
  await ctx.addInitScript(initScript("startpage", ["tweaks", "instant-answer"])); await routeStartpage(ctx);
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await ai.mode("long");
  await p.goto("https://www.startpage.com/sp/search?query=why+is+the+sky+blue+really");
  // while streaming: it folds as soon as it passes the limit
  let mid = null; for (let i = 0; i < 60 && !(mid && mid.clamped); i++) { await p.waitForTimeout(100); mid = await state(p); }
  check("long answer folds while it streams", mid && mid.clamped, JSON.stringify(mid));
  await p.waitForTimeout(2500);
  const end = await state(p);
  check("long answer: folded at the end with Show more", end && end.clamped && end.more && end.h < 200, JSON.stringify(end));
  await p.evaluate(() => document.getElementById("sp-instant-answer").shadowRoot.querySelector(".more").click()); await p.waitForTimeout(300);
  const open = await state(p);
  check("Show more opens the whole answer", open && !open.clamped && !open.more && open.h > end.h, JSON.stringify(open));
  await ai.mode("normal");
  await p.goto("https://www.startpage.com/sp/search?query=why+is+the+sky+blue+then"); await p.waitForTimeout(2500);
  const short = await state(p);
  check("short answer: not folded, no Show more", short && short.text > 20 && !short.clamped && !short.more, JSON.stringify(short));
  check("no page errors", !errs.length, errs.join(" | "));
  await browser.close(); done();
})().catch((e) => { console.error(e); done(); process.exitCode = 1; });
