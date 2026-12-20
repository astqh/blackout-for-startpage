// The install page (index.html) and the demo page's own controls: WCAG AA contrast, nothing wider than the screen,
// and every control reached by Tab shows a focus ring, at 1280 and 400 px. Screenshots into shots/pages/.
const path = require("path"), fs = require("fs"); const { launch, REPO, reporter } = require("./lib");
const { check, done } = reporter();
const out = "pages"; fs.mkdirSync(path.join(__dirname, "shots", out), { recursive: true });
const AUD = () => {
  const lum = (c) => { const m = c.match(/[\d.]+/g); if (!m) return null; const [r, g, b] = m.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return { L: 0.2126 * r + 0.7152 * g + 0.0722 * b, a: m[3] == null ? 1 : +m[3] }; };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.backgroundImage !== "none") return null; const l = lum(cs.backgroundColor); if (l && l.a > 0.5) return l.L; } return 0; };
  const bad = [], wide = [];
  for (const el of document.querySelectorAll("body *")) {
    const st = getComputedStyle(el); if (st.display === "none" || st.visibility === "hidden" || !el.offsetWidth) continue;
    if (el.getBoundingClientRect().right > innerWidth + 1 && st.position !== "fixed") wide.push(el.tagName + "." + el.className);
    const own = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim()); if (!own) continue;
    const f = lum(st.color), bg = bgOf(el); if (!f || bg == null) continue;
    const ratio = (Math.max(f.L, bg) + 0.05) / (Math.min(f.L, bg) + 0.05), big = parseFloat(st.fontSize) >= 18.6 || (parseFloat(st.fontSize) >= 14 && +st.fontWeight >= 700);
    if (ratio < (big ? 3 : 4.5)) bad.push(el.tagName + "." + el.className + " '" + el.textContent.trim().slice(0, 20) + "' " + ratio.toFixed(2));
  }
  return { contrast: bad, overflow: wide.slice(0, 5), docOverflow: document.documentElement.scrollWidth - innerWidth };
};
(async () => { const b = await launch();
  for (const [name, file] of [["install", "index.html"], ["demo", "demo/index.html"]]) for (const w of [1280, 400]) {
    const p = await b.newPage({ viewport: { width: w, height: 900 } }); await p.route(/^https?:/, (r) => r.abort());
    await p.goto("file://" + path.join(REPO, file)); await p.waitForTimeout(name === "demo" ? 2500 : 500);
    await p.screenshot({ path: path.join(__dirname, "shots", out, name + "-" + w + ".png"), fullPage: name === "install" });
    const a = await p.evaluate(AUD);
    // keyboard: every link/button reachable, with a visible focus change
    const tabs = []; for (let i = 0; i < 40; i++) { await p.keyboard.press("Tab"); tabs.push(await p.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const c = getComputedStyle(e); return e.tagName + (e.textContent || "").trim().slice(0, 12) + "|" + (c.outlineStyle !== "none" && parseFloat(c.outlineWidth) > 0 ? "ring" : c.boxShadow !== "none" ? "shadow" : "NONE"); })); }
    // (the demo's frame passes focus to the sample page inside it, which shows its own rings)
    const noRing = [...new Set(tabs.filter((t) => t && t.endsWith("NONE") && !t.startsWith("IFRAME")))];
    check(name + " " + w + ": text contrast meets WCAG AA", !a.contrast.length, a.contrast.join(", "));
    check(name + " " + w + ": nothing wider than the screen", !a.overflow.length && a.docOverflow <= 0, JSON.stringify(a.overflow));
    check(name + " " + w + ": every focused control shows a ring", tabs.some(Boolean) && !noRing.length, noRing.join(", "));
    await p.close(); }
  await b.close(); done(); })().catch((e) => { console.error(e); done(); process.exitCode = 1; });
