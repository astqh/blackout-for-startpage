// Puts the current scripts into the demo page (demo/index.html), so the demo runs what users install.
// Run after changing a script: node tools/build-demo.js   (tests/demo.js checks the versions match)
const fs = require("fs"), path = require("path");
const root = path.resolve(__dirname, "..");
const file = path.join(root, "demo/index.html");
// The demo runs the scripts inside a frame on a sample page, so a few lines change: the "only in the top window" check
// goes, the page counts as Startpage (where the scripts tell sites apart by address), and the home page is recognised
// by its search box instead of its address.
const TOP = "  if (window.top !== window.self) return;", HOME = /const isHome = (SP \? )?\/[^;]+;/;
const SITE = "const SP = /(^|\\.)startpage\\.com$/i.test(location.hostname);";
function read(f) {
  let s = fs.readFileSync(path.join(root, "scripts", f + ".user.js"), "utf8");
  if (!s.includes(TOP)) throw new Error(f + ": the top-window check changed; update tools/build-demo.js");
  s = s.replace(TOP, "  /* demo: may run inside the demo frame */");
  if (s.includes(SITE)) s = s.replace(SITE, "const SP = true;   // demo: the sample page stands for Startpage");
  if (f === "home") { if (!HOME.test(s)) throw new Error("home: the isHome line changed; update tools/build-demo.js"); s = s.replace(HOME, 'const isHome = !!document.querySelector(".search-home-inner");   // demo: the sample home page'); }
  return s;
}
const SRC = { tweaks: read("tweaks"), home: read("home"), ai: read("instant-answer"), quick: read("quick") };
// "</script" inside a string would end the demo's own script tag
const lit = (s) => JSON.stringify(s).replace(/<\/(script)/gi, "<\\/$1").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
const line = "  var SRC = { " + Object.entries(SRC).map(([k, v]) => k + ": " + lit(v)).join(", ") + " };";
const html = fs.readFileSync(file, "utf8");
const at = html.search(/^  var SRC = \{.*\};$/m);
if (at < 0) { console.error("demo/index.html: the `  var SRC = { ... };` line is missing"); process.exit(1); }
const end = html.indexOf("\n", at);
const out = html.slice(0, at) + line + html.slice(end);
if (out === html) console.log("demo/index.html is up to date");
else { fs.writeFileSync(file, out); console.log("demo/index.html rebuilt (" + Math.round(out.length / 1024) + " KB)"); }
