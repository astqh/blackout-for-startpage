# Deep pass report (19–20 December 2026)

A measured pass over Blackout for Startpage: baseline, correctness, benchmarks, performance, UI, then a final check
of both branches from fresh clones. Branches: `deep-pass/2026-12-19` (Startpage, from
`claude/inspiring-feynman-w68hau`) and `deep-pass/2026-12-19-searxng` (from `searxng`, with every commit of the
first merged in). `main` was not touched. Day-by-day notes and the checklist are in `PROGRESS.md`.

## Before and after

Speed: `node tests/bench.js --runs 9`, Chromium, Startpage sample pages, median of 9 fresh pages. Base and final were
measured one after the other in the same session (`REPO=<tree>`), so the machine is the same for both.

| Metric | Before | After |
|---|---|---|
| Start-up, all 5 scripts, results page | 13.7 ms | **5.5 ms** |
| Start-up, all 5 scripts, quick-answer page | 13.8 ms | **4.0 ms** |
| Start-up, all 5 scripts, home page | 12.8 ms | 12.0 ms (noise) |
| Home widgets script alone, results page | 10.1 ms | **0.5 ms** |
| Home page: layouts / style recalculations while it loads | 6 / 17 | **3 / 14** |
| Home page: layout time while it loads (two A/B pairs) | 9.7, 10.2 ms | 8.6, 9.6 ms |
| Instant Answer, style recalculations while streaming a long answer | 43 | **28** |
| Instant Answer, layouts / layout time while streaming | 21 / ~15 ms | 21 / ~15 ms |
| Instant Answer, script time while streaming | 12.7 ms | 12.0 ms |
| Long tasks (> 50 ms) on any page | 0 | 0 |
| Quick card shown at | 108 ms | 104 ms (noise) |
| Home widgets shown at | 309 ms | 305 ms (noise) |
| Instant Answer box shown at | 506 ms | 495 ms (noise; the 0.4 s wait is on purpose, see below) |
| Keyword fixer, 20 searches / classify / bestPassages | 1.97 / 0.34 / 0.22 ms | 1.97 / 0.35 / 0.22 ms |
| V8 compile: tweaks, home, f1, quick, IA | 0.57, 0.97, 1.00, 1.29, 2.19 ms | 0.59, 1.00, 0.99, 1.30, 2.22 ms |
| Size raw KB: home, quick, IA (others unchanged) | 69.9, 76.9, 137.4 | 70.2, 77.5, 137.8 |
| Size gzip KB: home, quick, IA | 21.6, 26.1, 42.0 | 21.7, 26.3, 42.1 |

Correctness and coverage:

| Metric | Before | After |
|---|---|---|
| Demo shows the current scripts, every scene renders (`tests/demo.js`) | 13/26 | **26/26** (both branches) |
| Quick answers unit checks (`tests/quick-unit.js`, new) | 51/55 | **55/55** |
| Install page and demo: contrast, overflow, focus (`tests/pages.js`, new) | 8/12 | **12/12** |
| Instant Answer unit checks (`tests/ia-unit.js`) | 25 | **32** (7 render checks added), all pass |
| Instant Answer fold while streaming (`tests/ia-fold.js`, new) | – | 5/5 (old and new code) |
| Speed budgets (`tests/bench.js --check`, new, in `run-all.sh`) | – | 11/11 |
| SearXNG image suite with the other branch's stand-in AI still running | hangs (killed after 19 min) | **29/29** (runner replaces it) |
| Smallest grey text on the install page and demo (contrast on its background) | 3.90–4.16 : 1 | 4.5 : 1 or more |

Final run from fresh clones (`tests/run-all.sh`):

| Suite | Startpage branch | SearXNG branch |
|---|---|---|
| diction, ia-unit, quick-unit | 50/50, 32/32, 55/55 | 50/50, 32/32, 55/55 |
| demo, pages, features | 26/26, 12/12, 22/22 | 26/26, 12/12, 22/22 |
| sp, speed, ia, ia-fold, ia-bench | 14/14, 13/13, 39/39, 5/5, 6/6 | 14/14, 13/13, 39/39, 5/5, 6/6 |
| sweep (quick), bench --check | 518/518, 11/11 | 688/688, 11/11 |
| harness, sx-align, images, speed (SearXNG) | – | 35/35, 8/8, 29/29, 13/13 |
| priv.au live: privau, images live | – | 12/12, 32–33/33 (see remaining issues) |
| Full sweep (`tests/sweep.js`) | 882/882 (8 min 53 s) | 1176/1176 (12 min) |
| Time for `run-all.sh` | 9 min 44 s | 36 min, of which ~19 min was the stalled image suite (remaining issue 3); the image suites were rerun on their own |

## What changed and why

1. **The demo ran old copies of the scripts** (Tweaks 1.1.0, Home 1.2.0, IA 2.5.0, Quick 1.1.0), pasted in by hand,
   while the README says it runs the real ones. New `tools/build-demo.js` embeds the current scripts with the two
   patches the demo frame needs, and fails loudly if a patched line changes. `tests/demo.js` checks the versions
   match and every scene renders.
2. **Home widgets did ~10 ms of `Intl` work on every Startpage page** to build home-page defaults, though only the
   accent colour is used off the home page. It now builds them only on the home page. Biggest single gain.
3. **Quick answers worked out your region on every search**; it's only needed for currency and some parcel numbers.
   Now done on first use. No measurable change alone; kept because it avoids `Intl` on pages without Home widgets.
4. **Units read "1,000 km" as 1 km** (the comma taken as a decimal point). Thousands separators are now understood.
5. **Timers with halves**: "2 and a half minute timer" wasn't understood and "2 hours and a half" gave 3 hours. Now
   2.5 minutes and 2.5 hours.
6. **Instant Answer measured the answer's height on every frame while streaming** (forced layout). A
   ResizeObserver now tells it when the height changes. One unused function (`ensureModel`) removed.
7. **Install page and demo grey text was under WCAG AA** (3.90–4.16 : 1). Now #85858f, the grey the theme already
   uses.
8. SearXNG branch only: **Did you mean threw `Invalid URL`** on a page with no web address (the demo frame). It now
   shows no suggestion there.
9. Tests: `tests/other-audit.js` removed (the sweep covers every view it checked). New `bench.js`, `quick-unit.js`,
   `demo.js`, `pages.js`, `ia-fold.js` (stand-in AI gained a `long` mode), all in `run-all.sh`.
10. **Home widgets laid out the page once per widget while sizing their text** (read a width, set a size, read the
    next width…). They now read all widths first, then set the sizes: 6 → 3 layouts while the home page loads. Safe
    because a widget's width never depends on font size (`minmax(0, 1fr)` columns, inline-size containers).
11. **The test runner reused any stand-in AI on :9999**; one started from the other branch lacks the picture route
    the SearXNG image tests need, and they hung. `fakeai.js` now reports a hash of its source (`/whoami`), and
    `run-all.sh` replaces any other copy (tested: old copy, other new copy, same copy, none running).
12. `bench.js`: `--profile <page>` profiles any page over all runs (was: results page, last run only), and it
    counts layouts and style recalculations per page.
13. Release: Startpage branch 1.8.1 (Home 1.2.3, Quick 1.4.1, IA 2.6.3); SearXNG branch 1.10.2 (Home 1.3.4,
    Quick 1.5.2, IA 2.7.4), with changelog entries.

The three changed scripts grew by 0.3–0.6 KB raw (0.1–0.2 KB gzip): the fixes and their comments. Compile times are
equal within noise.

## Tried and reverted

- Demo: an `iframe:focus-visible` ring. Tab moves the focus into the sample page in the frame, which shows its own
  rings, so the rule never applied. Removed.
- Page-level "added script ms" (CDP script time with minus without the scripts) as the main speed metric: identical
  runs differed by ±6 ms, so it couldn't show a change. Replaced by start-up time per script, timed inside the page.

## Not changed on purpose

- Instant Answer waits 0.4 s after the results so Startpage's own answer boxes can appear first (no double answers).
  Starting earlier would send searches Startpage answers itself: a change of behaviour, not a speed fix.
- Duplicated helpers across scripts (dark-page check ×4, keyword fixer ×3): userscripts can't share code, and each
  copy is small.
- SearXNG video thumbnails, checked live on priv.au: 480×360 through the instance's signed image proxy, shown at
  316×178 (sharp at normal density, a little soft on 2× screens). Asking the proxy for a bigger picture with the
  same signature returns 400, and loading it from YouTube directly would bypass the privacy proxy. Left as is.

## Not tested live

The environment blocks startpage.com, speed.cloudflare.com, Frankfurter (currency), Open-Meteo (weather),
api.jolpi.ca (F1) and Hugging Face (a free local AI model). A request for an environment that allows them was
rejected by the environment service. These stay covered only by the sample pages and the stand-in AI.

## Remaining issues, by impact

1. **Live checks of Startpage, the real speed test, currency, weather, F1 and a real AI model** still need a
   session that can reach those sites. Highest value: Startpage changes its page without notice.
2. **priv.au image check is borderline**: 10 or 11 of the first 12 pictures are sharp on a 2× screen depending on
   the live results (the test wants 11). Old and new scripts score the same (old: 11, 10, 10; new: 10, 10, 10, 11),
   so it's the live data, not this pass. Why those pictures stay soft wasn't looked into.
3. Home page start-up (~12 ms) is now the largest start-up cost. Measured: 8–12 ms of it is the browser loading
   its date-formatting data on the first date shown on a page, whichever call comes first (later calls: 0.1–0.2 ms).
   The clock needs it to show the time, so deferring it would only move the cost or show the clock late. Not
   changed.
