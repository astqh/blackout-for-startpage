// The demo page (demo/index.html): it must embed the current scripts (rebuild with `node tools/build-demo.js`),
// and every scene must show its part with no page errors.
const path = require("path");
const { src, launch, reporter, REPO } = require("./lib");
const { check, done } = reporter();
const html = src("demo/index.html");
const ver = (s, name) => ((s.match(new RegExp("@name\\s+" + name + "[\\s\\S]*?@version\\s+([\\d.]+)")) || [])[1]);
for (const [file, name] of [["tweaks", "Tweaks for Startpage"], ["home", "Home widgets for Startpage"], ["instant-answer", "Instant Answer for Startpage"], ["quick", "Quick answers for Startpage"]]) {
  const want = ver(src("scripts/" + file + ".user.js"), name), got = ver(html.replace(/\\n/g, "\n"), name);
  check("demo embeds " + name + " " + want, got === want, "demo has " + got);
}
// scene → what must appear inside the stage
const SCENES = { results: ["#sp-instant-answer", ".body", /Firefox/], first: ["#sp-instant-answer", null, /./], ask: ["#sp-instant-answer", null, /Ask/], home: ["#sp-home", null, /Customize/],
  translate: ["#sp-quick-widget", null, /Translat/], timer: ["#sp-quick-widget", null, /\d:\d\d/], parcel: ["#sp-quick-widget", null, /UPS/], colour: ["#sp-quick-widget", null, /rgb|RGB/],
  coin: ["#sp-quick-widget", null, /Heads|Tails/], dice: ["#sp-quick-widget", null, /\d/], currency: ["#sp-quick-widget", null, /EUR|€/] };
(async () => {
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());     // nothing leaves the demo
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  for (const [id, [host, part, re]] of Object.entries(SCENES)) {
    errs.length = 0;
    await p.goto("about:blank"); await p.goto("file://" + path.join(REPO, "demo/index.html") + "#" + id); await p.waitForTimeout(id === "results" ? 3500 : 1800);
    const fr = p.frame({ url: /about:srcdoc/ }) || p.frames()[1];
    const text = await fr.evaluate(([h, part]) => { const e = document.querySelector(h); if (!e) return null; const r = e.shadowRoot || e; return (part ? (r.querySelector(part) || {}).textContent : r.textContent) || ""; }, [host, part]).catch((e) => "ERR " + e.message);
    check("demo scene " + id + ": " + host + " shows", text != null && re.test(text), String(text).slice(0, 90));
    check("demo scene " + id + ": no page errors", !errs.length, errs.join(" | ").slice(0, 200));
  }
  await browser.close(); done();
})().catch((e) => { console.error(e); done(); process.exitCode = 1; });
