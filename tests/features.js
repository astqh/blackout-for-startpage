// New features: clean links, the unit converter, tab keys (Startpage sample pages; both branches).
const { initScript, launch, reporter } = require("./lib");
const { routeStartpage } = require("./sp-pages");
const { check, done } = reporter();
const URL_Q = (q) => "https://www.startpage.com/sp/search?query=" + encodeURIComponent(q);
(async () => {
  const browser = await launch();
  const ctx = await browser.newContext();
  await ctx.addInitScript(initScript(false, ["tweaks", "quick"]));
  await routeStartpage(ctx);
  const p = await ctx.newPage(); const errors = []; p.on("pageerror", (e) => errors.push(e.message));
  // clean links
  await p.goto(URL_Q("why is the sky blue")); await p.waitForTimeout(1500);
  const href = await p.evaluate(() => document.querySelectorAll(".w-gl > .result a.result-title")[2].getAttribute("href"));
  check("clean links: tracking tags taken off, the rest kept in order", href === "https://github.com/p3?id=7&lang=en", href);
  check("clean links: Startpage's own links untouched", await p.evaluate(() => /^https:\/\/www\.startpage\.com\/av\/proxy\?u=/.test(document.querySelector(".anonymous-view-link a").getAttribute("href"))));
  await p.evaluate(() => document.querySelectorAll(".w-gl > .result .wgl-title-link-container + span")[2].shadowRoot.querySelector("button").click());
  await p.evaluate(() => document.getElementById("spt-ui").shadowRoot.querySelector('[data-act="copy"]').click());
  check("clean links: Copy link copies the clean address", (await p.evaluate(() => window.__clip)) === "https://github.com/p3?id=7&lang=en", await p.evaluate(() => window.__clip));
  await p.evaluate(() => localStorage.setItem("__gm_tweaks:settings", JSON.stringify({ cleanLinks: false })));
  await p.reload(); await p.waitForTimeout(1200);
  check("clean links: switched off → links as they came", /utm_source/.test(await p.evaluate(() => document.querySelectorAll(".w-gl > .result a.result-title")[2].getAttribute("href"))));
  await p.evaluate(() => localStorage.removeItem("__gm_tweaks:settings"));
  // unit converter
  const card = () => p.evaluate(() => { const h = document.getElementById("sp-quick-widget"); if (!h) return null; const r = h.shadowRoot; return { title: r.querySelector("h2").textContent, big: (r.querySelector(".line2") || {}).textContent || "", l3: (r.querySelector(".line3") || {}).textContent || "" }; });
  for (const [q, big, title] of [["5 km in miles", "3.107 mi", "Units"], ["180 lb to kg", "81.647 kg", "Units"], ["350 f to c", "176.67 °C", "Units"], ["6 ft 2 in to cm", "187.96 cm", "Units"],
    ["100 kmh in mph", "62.137 mph", "Units"], ["2 cups in ml", "473.18 ml", "Units"], ["5 kilomters in miles", "3.107 mi", "Units · for “5 kilometers in miles”"]]) {
    await p.goto(URL_Q(q)); await p.waitForTimeout(1200);
    const c = await card();
    check("units: “" + q + "” → " + big, c && c.title === title && c.big === big, JSON.stringify(c));
  }
  for (const q of ["5 km", "100 pounds in dollars", "5 kg to miles", "time in tokyo"]) { await p.goto(URL_Q(q)); await p.waitForTimeout(1100); const c = await card(); check("units: “" + q + "” is not a unit conversion", !c || c.title !== "Units", c && c.title); }
  await p.goto(URL_Q("1.8 m to ft")); await p.waitForTimeout(1200);
  check("units: feet also shown as feet and inches", /^5 ft 10\.9 in$/.test((await card()).l3), (await card()).l3);
  await p.evaluate(() => { const r = document.getElementById("sp-quick-widget").shadowRoot; const a = r.querySelector(".a1"); a.value = "2"; a.dispatchEvent(new Event("input")); });
  check("units: editing the amount converts again", (await card()).big === "6.562 ft", (await card()).big);
  await p.evaluate(() => document.getElementById("sp-quick-widget").shadowRoot.querySelector(".swap").click());
  check("units: swap turns the units around (the amount stays)", (await card()).big === "0.6096 m", (await card()).big);
  // tab keys
  await p.goto(URL_Q("why is the sky blue")); await p.waitForTimeout(1200);
  await p.evaluate(() => document.activeElement.blur());
  await Promise.all([p.waitForNavigation({ timeout: 5000 }).catch(() => null), (async () => { await p.keyboard.press("g"); await p.keyboard.press("i"); })()]);
  check("tab keys: g then i opens the Images tab", /cat=images/.test(p.url()), p.url());
  await p.goto(URL_Q("why is the sky blue")); await p.waitForTimeout(1200);
  await p.focus("#q"); await p.keyboard.press("End"); await p.keyboard.type("gi"); await p.waitForTimeout(600);
  const typed = { url: p.url(), value: await p.evaluate(() => document.querySelector("#q").value) };
  check("tab keys: typing “gi” in the search box doesn't switch tabs", !/cat=images/.test(typed.url) && /gi$/.test(typed.value), JSON.stringify(typed));
  await p.evaluate(() => document.activeElement.blur());
  await p.keyboard.press("g"); await p.waitForTimeout(1700); await p.keyboard.press("i"); await p.waitForTimeout(600);
  check("tab keys: g, a pause, then i does nothing", !/cat=images/.test(p.url()));
  check("no page errors", !errors.length, errors.join(" | "));
  await browser.close(); done();
})().catch((e) => { console.error(e); done(); process.exitCode = 1; });
