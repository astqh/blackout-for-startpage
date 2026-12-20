# Tests

Browser tests for the theme and scripts. They load each userscript the way Violentmonkey does (the `GM_*`
functions are stand-ins backed by the page's storage) and the theme the way Stylus does, then check pages in
Chromium with Playwright. Nothing here is installed by users.

## What you need

- Node 18+, Playwright and Chromium (`npm i -g playwright && npx playwright install chromium`, or set `CHROME` to a
  Chromium binary).
- The stand-in AI service, `node tests/fakeai.js` (port 9999). `run-all.sh` starts it if it isn't running, and replaces one started from another copy (say the other branch). It answers
  like an OpenAI-compatible service, streams its replies, logs every request, and can fail on purpose:
  `curl "http://127.0.0.1:9999/ctl?mode=401"` (modes: normal, 401, 429, slow, drip, hang, offline, empty, skip, long).

Startpage itself is never contacted: `sp-pages.js` serves sample Startpage pages at www.startpage.com inside the test
browser.

For the SearXNG suites, a SearXNG on 127.0.0.1:8888 with the offline test engine:

```sh
git clone --depth 1 https://github.com/searxng/searxng.git && cd searxng
python3 -m venv ../venv && ../venv/bin/pip install -r requirements.txt
cp ../blackout-for-startpage/tests/searxng-test-engine.py searx/engines/blackout_test.py
cp ../blackout-for-startpage/tests/searxng-test-images.py searx/engines/blackout_test_images.py
cp ../blackout-for-startpage/tests/searxng-test-videos.py searx/engines/blackout_test_videos.py
SEARXNG_SETTINGS_PATH=../blackout-for-startpage/tests/searxng-settings.yml ../venv/bin/python -m searx.webapp
```

## The suites

| File | What it checks |
|---|---|
| `diction.js` | Misspelt keywords (unit checks of the fixer, then the cards), "Did you mean", Instant Answer with misspelt questions |
| `features.js` | Clean links, the unit converter, the tab keys |
| `ia-unit.js` | Instant Answer's pure helpers: when it answers by itself, when a follow-up needs a search |
| `sp.js` | Every part on sample Startpage pages: home widgets, ⋮ menu, keys, pin and hide, quick cards, Instant Answer |
| `speed.js` | The speed test card and its speedometer (Cloudflare answered by a stand-in) |
| `ia.js` | Instant Answer: prompts, interface at 1600 and 400 px with and without the theme, errors, Stop |
| `ia-bench.js` | Requests and time to the first words for an answer, a reload, follow-ups and a summary (`--check` to assert) |
| `ia-fold.js` | Instant Answer folds a long answer with Show more (while streaming and at the end) and leaves a short one open |
| `pages.js` | The install page and the demo's controls: WCAG AA contrast, no overflow, focus rings, at 1280 and 400 px |
| `quick-unit.js` | Quick answers' parsers (timer, units, colour, random, parcel, currency) and Tweaks' clean links, in node |
| `demo.js` | The demo embeds the current scripts (`node tools/build-demo.js` rebuilds it) and every scene renders |
| `bench.js` | Sizes, compile time, each script's start-up, when each box appears, long tasks, hot pure code and layouts per page (`--check`: budgets, `--profile [page]`: top functions) |
| `sweep.js` | Every view of every part at 1600 / 768 / 400 px, theme on and off, light and dark: screenshots and contact sheets in `shots/sweep/`, plus overflow, overlaps, names, contrast, focus rings, Esc, page errors (`quick` for a shorter run: 1600 and 400 px with the theme and without it in light, plus no theme in dark at 1600) |
| `ui-audit.js` | Instant Answer screenshots into `tests/shots/` plus overflow, unnamed controls and faint text (its check is also used by `sweep.js`) |
| `harness.js` | Everything on the local SearXNG: theme, home, ⋮ menu, keys, quick cards, Instant Answer and its allow step, typos, Did you mean |
| `sx-align.js`, `sx-ui.js` | SearXNG: boxes line up with the results; Instant Answer's interface with and without the theme |
| `privau.js` | The same on the public instance priv.au, with real results (`LIVE_SITES=1 tests/run-all.sh` includes it) |
| `images.js` | Image and video results on SearXNG: rows, sharp previews, duplicates, order, filters, hidden/pinned sites, the large view, the video grid (`live` adds priv.au) |

`node tests/ia.js rel long` adds the 90-second "no reply at all" check.

## Running

```sh
tests/run-all.sh
```

prints one line per suite (`== passed/total`). `REPO=/path/to/other/checkout node tests/sp.js` runs a suite against
another copy, e.g. an older commit to compare.

## The everyday-word lists

The scripts fix misspelt keywords but never change everyday words that happen to be close to one (`time` and
`timer`). Those lists are built from a list of common English words:

```sh
node tests/make-common.js google-10000-english-usa.txt
```

Run it after changing a script's keyword list (`/*VOCAB*/`); it rewrites the `/*COMMON*/` list in each script.
