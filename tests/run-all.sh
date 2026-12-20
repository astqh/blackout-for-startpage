#!/usr/bin/env bash
# Runs every suite in this folder and prints one line per suite. Needs Node, Playwright and Chromium, the stand-in
# AI (started here if it isn't running) and, for the SearXNG suites, a SearXNG on 127.0.0.1:8888 (see README.md).
cd "$(dirname "$0")"
# A stand-in AI started from another copy (say the other branch) can lack routes these suites need, and then a test
# waits forever. So reuse only the one from this folder; replace any other.
who=$(curl -s -m 3 http://127.0.0.1:9999/whoami)
if [[ $who =~ ^([0-9a-f]{40})\ ([0-9]+)$ ]] && [ "${BASH_REMATCH[1]}" = "$(sha1sum fakeai.js | cut -d' ' -f1)" ]; then :
else
  if curl -s -m 3 -o /dev/null http://127.0.0.1:9999/log; then
    echo "stand-in AI on :9999 is another copy, restarting it from this folder"
    fuser -k 9999/tcp > /dev/null 2>&1; sleep 1
  fi
  node fakeai.js > fakeai.log 2>&1 & sleep 1
fi
fail=0
run() { out=$(node "$@" 2>&1 | grep '^== '); echo "$* ${out:-== did not finish}"; case "$out" in "== "*/*" passed") n=${out#== }; [ "${n%%/*}" = "$(echo "$n" | sed 's|.*/||; s| .*||')" ] || fail=1;; *) fail=1;; esac; }
run diction.js
run ia-unit.js
run quick-unit.js
run demo.js
run pages.js
run features.js
run sp.js
run speed.js
run ia.js
run ia-fold.js
run ia-bench.js --check
run sweep.js quick
run bench.js --check --runs 5
if curl -s -o /dev/null http://127.0.0.1:8888/ && [ -f harness.js ]; then
  run harness.js
  run sx-align.js
  run images.js
  run "speed.js" searxng
fi
[ -f privau.js ] && [ "$LIVE_SITES" = 1 ] && run privau.js && run images.js live
exit $fail
