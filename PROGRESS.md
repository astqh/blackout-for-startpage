# Deep pass progress (2026-12-19)

My own tracker for the deep pass. Branches: `deep-pass/2026-12-19` (from the Startpage branch
`claude/inspiring-feynman-w68hau`) and `deep-pass/2026-12-19-searxng` (from `searxng`; it merges the first branch
after each phase). `main` is not touched. Nothing is pushed without the owner's yes.

## Checklist

- [x] Phase 1: map, baseline, ranked issue list (this file), `tests/bench.js`
- [x] Phase 2: correctness (failing test first, then fix)
- [x] Phase 3: benchmarks with budgets (`bench.js --check` in `run-all.sh`)
- [x] Phase 4: performance and code quality
- [x] Phase 5: UI (fix only, no redesign)
- [x] Phase 6: live tests: what priv.au allows done; the other sites stay blocked (see log)
- [x] Phase 7: final check on both branches, REPORT.md (pushing waits for approval)

## Map

- **What it is.** A dark theme plus five add-ons for Startpage (and SearXNG on the `searxng` branch). No server,
  no account, no build step. Users install files straight from the repo's GitHub Pages site.
- **Theme.** `theme/blackout.user.css` (Stylus usercss with `@var` options); `theme/blackout-searxng.user.css` on
  the searxng branch.
- **Add-ons** (Violentmonkey/Tampermonkey userscripts, each one self-contained, closed shadow DOM for its UI):
  - `scripts/tweaks.user.js`: same-tab links, ⋮ menu per result (pin/hide site, copy, summarize), keys, clean links.
  - `scripts/home.user.js`: home page widgets (clock, weather, shortcuts, notes, calendar, currency, timer) and your
    accent colour on every page.
  - `scripts/f1.user.js`: Formula 1 card on F1 searches plus a home widget (data from api.jolpi.ca).
  - `scripts/quick.user.js`: quick answers (timer, parcel, colour, coin, dice, random, currency, units, speed test,
    Did you mean, translate).
  - `scripts/instant-answer.user.js`: AI answer above the results from an OpenAI-compatible service the user picks
    (online or on their own computer), with sources, conversations and a page summary.
- **Other.** `index.html` = install page. `demo/index.html` = demo that runs the scripts on sample pages in a
  frame (scripts embedded; rebuilt by `tools/build-demo.js`). `filters/ublock.txt`. `tools/` = Windows installer.
- **Tests** (`tests/`, Node 22 + Playwright + Chromium): `run-all.sh` runs every suite. Sample Startpage pages
  (`sp-pages.js`), a stand-in AI (`fakeai.js` on :9999), and on the searxng branch a local SearXNG on :8888
  (setup in `tests/README.md`). `sweep.js` screenshots every view; `bench.js` (new) measures the hot paths.

## Baseline (before any change)

Suites: all passing on both branches (last full run: main-based 8 suites + sweep 882/882; searxng 15 suites +
sweep 1176/1176). Build: none (files ship as they are). Demo test (new): 13/26.

`node tests/bench.js`, Chromium, Startpage sample pages, median of 9 fresh contexts:

| Metric | Base |
|---|---|
| Size raw / gzip KB: tweaks, home, f1, quick, IA, theme | 38.4/12.8, 69.9/21.6, 65.7/20.2, 76.9/26.1, 137.4/42.0, 13.9/3.6 |
| V8 compile ms: tweaks, home, f1, quick, IA | 0.53, 0.89, 0.89, 1.16, 1.96 |
| Start-up ms, all scripts, results page | 15.2 (home 10.1, quick 3.4, tweaks 0.7, IA 0.5, f1 0.2) |
| Start-up ms, all scripts, quick-answer page | 13.8 (home 10.3) |
| Start-up ms, all scripts, home page | 12.5 (home 10.1) |
| Instant Answer box shown at | ~500 ms after navigation |
| Quick card shown at | ~105 ms |
| Home widgets shown at | ~310 ms |
| Long tasks (>50 ms) on any page | 0 |
| Keyword fixer, 20 searches | 1.8 ms |
| classify(), 18 searches | 0.31 ms |
| bestPassages(), 60 KB page | 0.20 ms |

Page-level "added script ms" (CDP ScriptDuration with minus without scripts) proved too noisy to compare (±6 ms
between identical runs), so start-up time per script, timed inside the page, is the main speed metric.

## Issues found, ranked by impact

1. **Bug: the demo ran old copies of the scripts** (Tweaks 1.1.0, Home 1.2.0, IA 2.5.0, Quick 1.1.0) while the
   README says it "runs the real scripts". They had been pasted in by hand, with two lines patched.
2. **Slow: Home widgets spent ~10 ms on every Startpage page** creating `Intl.Locale`/`Intl.DateTimeFormat` for
   home-page defaults, though only the accent colour is used off the home page. It's the biggest cost of all
   five scripts on a results page.
3. **Slow (small): Quick answers worked out the region with `Intl` on every search**, only needed for currency
   and some parcel numbers.
4. Deliberate, not changed: Instant Answer waits 0.4 s after the results so Startpage's own answer boxes can
   appear first (no double answers). Starting earlier would mean sending searches Startpage answers itself, which
   changes behaviour. Logged for the report.
5. Duplicated code across scripts (dark-page check ×4, keyword fixer ×3). Userscripts can't share modules, so this
   stays; each copy is small (fixer ~2 KB).
6. `tests/other-audit.js` still ran, but `sweep.js` covers every view it checked: removed.
7. **Bug: units read "1,000 km" as 1 km** (comma taken as a decimal point); "1,000,000 g" not understood.
8. **Bug: timers with halves**: "2 and a half minute timer" not understood; "2 hours and a half" gave 3 h.

## Log

- Phase 1: `tests/bench.js` (sizes, compile, pure code, per-script start-up, box timing, long tasks, CPU profile).
- Issue 2 fixed: Home builds its defaults (and the Intl objects) only on the home page. Results page start-up,
  all scripts: **15.2 → 5.4 ms**; home script alone 10.1 → 0.5 ms (A/B against the base branch, median of 9).
  Home page unchanged (12.5 → 12.8, noise). Tests: sp 14/14, features 22/22, diction 50/50.
- Issue 3: Quick works out the region only when currency or a parcel number needs it; home currency `""` = from the
  browser. Quick start-up on results 3.4 → 3.3 ms (no measurable change, kept because it does no harm and avoids
  Intl on pages without the Home script).
- Issue 1 fixed: `tools/build-demo.js` re-embeds the current scripts with the two demo patches, failing loudly if
  either patched line changes. `tests/demo.js`: versions match + every scene renders with no errors: 13/26 → 26/26.

- Phase 2: `tests/quick-unit.js` (55 node checks: timer, units, colour, random, parcel, currency, cleanUrl) failed
  4 before the fixes for issues 7 and 8, 55/55 after. `ia-unit.js` gained 7 render checks (escaping, citations,
  invented citation numbers dropped, lists, headings, code): 25 → 32 checks, all passing. features.js 22/22.
- Phase 3: `bench.js --check` budgets (pure code, start-up per page, long tasks, when the cards appear), 11/11,
  added to `run-all.sh` with `quick-unit.js` and `demo.js`.

- Phase 4: Instant Answer measured the answer's height on every frame while streaming (forced layout + style).
  It now uses a ResizeObserver, disconnected before the final fold check. Profile self time of `clampBody`
  8.7–10.3 → 2.3–2.7 ms, but the honest page totals (9 runs, A/B against the previous file, twice): layouts
  21 → 21, layout time ~15 → ~15 ms, **style recalculations 43 → 28**, script time 12.7 → 12.0 ms. Small, no metric
  worse: kept. Folding had no test: `tests/ia-fold.js` (stand-in AI's new `long` mode): 5/5 on old and new code.
  ia.js 39/39, ia-bench --check 6/6.
- Dead code: a static scan found one unused function (`ensureModel` in IA), removed; no unused CSS classes in the
  scripts' own styles. The theme's rules target Startpage's real markup, so their coverage can't be judged on sample
  pages: not changed.

- Phase 5: the add-on views were already swept (every view × 3 widths × theme on/off × light/dark, contrast,
  overflow, focus, Esc) and pass, so the gap was the install page and the demo's own controls, never checked.
  Their grey text (#6e6e77) was 3.90–4.16:1, under WCAG AA's 4.5:1: now #85858f, the grey the theme already uses.
  New `tests/pages.js` (contrast, overflow, focus rings at 1280 and 400 px): **8/12 → 12/12**. Screenshots
  before/after in `tests/shots/before`, `tests/shots/after` (compare sheets there).

- SearXNG branch: merged after each phase. The demo build also handles scripts that tell sites apart by address.
  Found there: Quick answers' Did you mean threw `Invalid URL` on a page without a web address (the demo's frame);
  it now gets no suggestions instead. Demo there 25/26 → 26/26. harness 35/35, sx-align 8/8, pages 12/12,
  diction 50/50. bench (A/B against `searxng`): Startpage results start-up 15.3 → 5.4 ms; SearXNG results
  4.1 → 3.9 ms, SearXNG home 2.0 → 1.8 ms (the home script waits for the page there, so its work isn't in the
  start-up number). bench now includes the SearXNG pages when a local SearXNG runs.

- Phase 6: asked for a separate environment that allows startpage.com, speed.cloudflare.com, Frankfurter,
  Open-Meteo, the F1 feed and Hugging Face. The environment service rejected the request, so these stay untested
  live: real startpage.com, a real local AI model (its download comes from Hugging Face), the real speed test,
  live currency, weather and F1. They are covered offline by the sample pages and the stand-in AI.
- SearXNG video thumbnails, checked live on priv.au: each comes through the instance's image proxy at 480×360
  (YouTube's `hqdefault`, letterboxed 4:3, so about 480×270 of picture after the grid crops it to 16:9). The grid
  shows it at 316×178 px (1280–1600 wide) or 384×216 (400 wide): sharp at normal pixel density, slightly soft on
  2× screens. A sharper source isn't possible without leaking: the proxy signs each address, and asking it for
  `maxresdefault` with the same signature returns **400** (original: 200). Loading it from i.ytimg.com directly
  would send the visitor to Google, which the instance's proxy exists to prevent. Left as is.

- Phase 7: release 1.8.1 (Startpage) / 1.10.2 (SearXNG) with changelog entries; demo rebuilt. Fresh clones of both
  branches: every `run-all.sh` suite passes; full sweep 882/882 and 1176/1176; same-session A/B bench (base vs
  final): results start-up 13.7 → 5.5 ms, quick page 13.8 → 4.0 ms, home 12.8 → 12.0 ms. The SearXNG image suite
  stalled once because the stand-in AI left running by the Startpage branch's run has no `/img` route; with the
  SearXNG copy it passes 29/29. Live priv.au image check: 10–11 of 12 sharp for old and new scripts alike (live
  data). Full numbers in `REPORT.md`.

- After the push (user picked two of the top 3): (1) `run-all.sh` replaces a stand-in AI that isn't this folder's
  copy (`/whoami` = source hash + pid). Before: the SearXNG image suite hung with the Startpage copy running. After:
  one note, then 29/29; also checked with the same copy (reused, same pid), another new copy and none running.
  (2) Home page: profiled with `bench.js --profile home` (now any page, all runs): `fit` 114 ms over 9 runs was
  forced layouts, one per widget. Batched reads: layouts 6 → 3, style recalcs 17 → 14, layout ms 9.7/10.2 →
  8.6/9.6, shown at unchanged (two A/B pairs). The other big cost, 8–12 ms of first date formatting, is the
  browser loading its date data once; the clock needs it: not changed. demo 26/26, features 22/22, sp 14/14,
  pages 12/12, sweep quick 518/518, bench --check 11/11.

## Reverted attempts

- Demo: an `iframe:focus-visible` ring. Tab moves focus into the sample page inside the frame, which shows its own
  rings, so the rule never applied. Removed again (no effect = no reason to keep).

(older:)

(none yet)
