// ==UserScript==
// @name         Tweaks for Startpage
// @namespace    blackout-for-startpage/tweaks
// @version      1.5.1
// @license      MIT
// @homepageURL  https://github.com/astqh/blackout-for-startpage
// @supportURL   https://github.com/astqh/blackout-for-startpage/issues
// @downloadURL  https://astqh.github.io/blackout-for-startpage/scripts/tweaks.user.js
// @updateURL    https://astqh.github.io/blackout-for-startpage/scripts/tweaks.user.js
// @description  Small fixes for Startpage. Results open in the same tab and the ad blocker banner and Private Search badge are hidden. Every result gets a ⋮ menu to open it in Anonymous View, summarize it, copy the link, or pin or hide the site. Adds keyboard keys. Each part can be turned off. Also works on SearXNG.
// @match        https://*.startpage.com/*
// @match        *://*/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_setClipboard
// @grant        GM_registerMenuCommand
// @run-at       document-start
// @noframes
// ==/UserScript==

/*
 * Why a script: Startpage's own "open results in a new tab: off" setting only applies when your settings code
 * travels with the search (the Firefox address bar does that). Brave, and searches right after Startpage's
 * "Verifying your request" check, fall back to Startpage's default (new tab). This fixes it everywhere.
 * Nothing is sent anywhere: pinned and hidden sites stay in this browser. "Summarize" is done by the Instant Answer
 * script, only when you ask. Switch each part in the Violentmonkey menu on a Startpage tab.
 * SearXNG: the same ⋮ menu, pinned and hidden sites, same tab and keys on any SearXNG instance. Other pages are left
 * alone: the script stops at once unless the page carries SearXNG's own <meta name="generator" content="searxng/…">.
 */

(function tweaks() {
  "use strict";
  if (window.top !== window.self) return;
  // Startpage, or a SearXNG instance at any address (known by its generator tag, so wait until <head> is read)
  const SP = /(^|\.)startpage\.com$/i.test(location.hostname);
  if (!SP && document.readyState === "loading") return void document.addEventListener("DOMContentLoaded", tweaks, { once: true });
  if (!SP && !document.querySelector('meta[name="generator"][content^="searx" i]')) return;
  // SearXNG builds each result as article.result: a.url_header (icon, address), h3 > a, p.content, then the engines
  // and the "cached" link. They sit in #urls, or in a div.template_group_<kind> there when a search mixes kinds of
  // results (web and videos, say). Picture results are left out.
  const LIST = SP ? ".w-gl" : "#urls";
  const RESULT = SP ? ".w-gl > .result" : ':is(#urls > .result, #urls > [class*="template_group_"] > .result):not(.result-images)';
  const own = (a) => (SP ? /(^|\.)startpage\.com$/i.test(a.hostname) : a.hostname === location.hostname);

  const DEFAULTS = { sameTab: true, noAdblockBanner: true, noPrivateBadge: true, tools: true, keys: true, anonInline: false, images: true, imgDirect: false, videos: true, cleanLinks: true };
  const S = Object.assign({}, DEFAULTS, GM_getValue("settings", {}));
  const save = () => GM_setValue("settings", S);
  const SITES = Object.assign({ hidden: [], pinned: [] }, GM_getValue("sites", {}));
  for (const k of ["hidden", "pinned"]) if (!Array.isArray(SITES[k])) SITES[k] = [];
  const saveSites = () => GM_setValue("sites", { hidden: SITES.hidden, pinned: SITES.pinned });

  // 1) Same tab. Startpage's own click code logs every result click (POST /sp/acl) and then opens the result
  //    itself, in a new tab unless your settings code came along. A plain left click on a link to another site
  //    is handled here first: it opens in this tab and Startpage's click code (and its click log) never runs.
  //    Ctrl/Shift/middle click still open a new tab, as usual.
  window.addEventListener("click", (e) => {
    if (!S.sameTab || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest && e.target.closest("a[href]");
    if (!a || !/^https?:/i.test(a.href)) return;
    // a link to another site, or "Visit in Anonymous View" (Startpage's proxy, a direct link too)
    const elsewhere = !own(a) || (SP && /^\/av\/proxy/.test(a.pathname));
    if (a.target === "_blank" || elsewhere) a.target = "_self";
    if (elsewhere && SP) e.stopImmediatePropagation();
  }, true);

  // 2) Ad-blocker banner ("Block creepy ads, not private search", "Supporting Startpage is easy").
  //    Startpage hides it for 30 days once dismissed, but browsers that clear site data forget that; mark it dismissed
  //    on every visit before Startpage decides, and hide it by its wording if it shows anyway.
  const BANNER = /Allow Startpage ads|Supporting Startpage is easy|Block creepy ads|Free thanks to private ads|Ads keep your private search results free|exempting us from your ad blocker/i;
  if (SP && S.noAdblockBanner) {
    for (const store of [window.localStorage, window.sessionStorage]) { try { store.setItem("sp_support_banner_dismissed", String(Date.now())); } catch (e) { /* storage blocked */ } }
  }
  function hideBanner(root) {
    if (!SP || !S.noAdblockBanner) return;
    root.querySelectorAll("p, button, h2, h3, span").forEach((el) => {
      if (el.childElementCount > 2 || !BANNER.test(el.textContent) || el.closest(".w-gl, .result, #sp-instant-answer")) return;   // never a search result
      // climb to the banner box: the largest ancestor that is still only the banner (short text)
      let box = el;
      while (box.parentElement && box.parentElement !== document.body && box.parentElement.textContent.length < 320) box = box.parentElement;
      box.style.setProperty("display", "none", "important");
    });
  }

  // 3) "Private Search" badge next to the filters: hidden to reduce clutter.
  //    Plus the page-level rules for the result tools below (pinned on top, hidden sites, the selected result).
  // The style goes at the very end of the page's <html>, the way Stylus adds styles: putting it inside <head>
  // before Startpage starts makes Startpage rebuild the whole page (and then clicks misbehave).
  const css = document.createElement("style");
  css.textContent = [
    SP && S.noPrivateBadge ? ".private-search-dropdown-wrapper, .private-search-dropdown { display: none !important; }" : "",
    SP && S.tools && !S.anonInline ? ".w-gl > .result .anonymous-view-link { display: none !important; }" : "",
    // pinned results move up by layout order only, so Startpage's own page code never sees its list change
    LIST + "[data-spt-pins] { display: flex !important; flex-direction: column; }",
    // the boxes above the results stay on top (on SearXNG only this project's; its own groups keep their place)
    LIST + "[data-spt-pins] > " + (SP ? ":not(.result)" : '[id^="sp-"]') + " { order: -2; }",
    LIST + "[data-spt-pins] > #spt-note { order: 1; }",
    // SearXNG's groups of web and video results open up while sites are pinned, so pins move up across groups
    SP ? "" : '#urls[data-spt-pins] > [class*="template_group_"]:not(.template_group_images) { display: contents; }',
    RESULT + "[data-spt-pin] { order: -1; }",
    RESULT + "[data-spt-hide]:not([data-spt-show]) { display: none !important; }",
    RESULT + "[data-spt-hide][data-spt-show] { opacity: .5; }",
    RESULT + "[data-spt-sel] { outline: 2px solid var(--sp-accent, #6677fb); outline-offset: 6px; border-radius: 6px; }",
    RESULT + " { scroll-margin: 120px 0 60px; }",
  ].join("\n");
  const addCss = () => { if (css.isConnected) return true; const at = document.documentElement; if (at) at.appendChild(css); return !!at; };
  if (!addCss()) new MutationObserver((m, obs) => { if (addCss()) obs.disconnect(); }).observe(document, { childList: true });

  // ---------------------------------------------------------------- result tools: ⋮ menu, site rules, keys
  // Startpage builds each result as .w-gl > .result: .upper (icon, site name, address), a.result-title, the
  // description, then "Visit in Anonymous View". The last .result in the list is a hidden trap link for bots
  // (class "h", it leads to startpage.com/clev); it is never touched or opened. SearXNG's are described at the top.
  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  function linkOf(r) {
    const a = SP ? r.querySelector("a.result-title") || r.querySelector("a.result-link") : r.querySelector("h3 a[href]") || r.querySelector("a.url_header");
    if (!a || !/^https?:/i.test(a.href) || own(a)) return null;
    return a;
  }
  // "en.wikipedia.org" -> "wikipedia.org", "bbc.co.uk" stays, "news.gc.ca" -> "news.gc.ca"
  function siteOf(hostname) {
    const p = hostname.toLowerCase().replace(/^www\d?\./, "").split(".");
    if (p.length <= 2) return p.join(".");
    const two = p[p.length - 1].length === 2 && /^(co|com|net|org|gov|edu|ac|gc|on|qc|bc|ab|mb|sk|ns|nb|nl|pe)$/.test(p[p.length - 2]);
    return p.slice(two ? -3 : -2).join(".");
  }
  const covers = (rule, hostname) => { const h = hostname.toLowerCase(); return h === rule || h.endsWith("." + rule); };
  const ruleFor = (list, hostname) => list.find((d) => covers(d, hostname)) || "";
  let nextId = 1;
  function info(r) {
    const a = linkOf(r);
    if (!a) return null;
    if (!r.hasAttribute("data-spt-id")) r.setAttribute("data-spt-id", String(nextId++));
    // "Anonymous View" is Startpage's; on SearXNG the instance's proxy link when it has one, else the archived copy
    const av = SP ? r.querySelector(".anonymous-view-link a[href]") : r.querySelector("a.proxyfied_link[href]") || r.querySelector("a.cache_link[href]");
    const t = r.querySelector(SP ? ".wgl-title" : "h3");
    return { el: r, id: r.getAttribute("data-spt-id"), url: a.href, host: a.hostname, site: siteOf(a.hostname),
      title: (t || a).textContent.replace(/\s+/g, " ").trim(), av: av ? av.href : "",
      avLabel: SP ? "Open in Anonymous View" : av && av.classList.contains("proxyfied_link") ? "Open through the proxy" : "Open the archived copy" };
  }
  const flag = (el, name, on) => { if (on && !el.hasAttribute(name)) el.setAttribute(name, ""); else if (!on && el.hasAttribute(name)) el.removeAttribute(name); };

  const ICON = {
    dots: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="12" cy="19" r="1.9"/></svg>',
    spark: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5c.4 4.9 2.6 7.1 7.5 7.5-4.9.4-7.1 2.6-7.5 7.5-.4-4.9-2.6-7.1-7.5-7.5 4.9-.4 7.1-2.6 7.5-7.5Z"/><path d="M19 15.5c.2 2.2 1.1 3.1 3.3 3.3-2.2.2-3.1 1.1-3.3 3.3-.2-2.2-1.1-3.1-3.3-3.3 2.2-.2 3.1-1.1 3.3-3.3Z" opacity=".7"/></svg>',
    anon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 11h20"/><path d="M5 11l2.2-6h9.6L19 11"/><circle cx="7" cy="16" r="2.6"/><circle cx="17" cy="16" r="2.6"/><path d="M9.6 16h4.8"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>',
    pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16v6"/><path d="M8.5 3h7l-1 6 3.5 3.5V16H6v-3.5L9.5 9l-1-6Z"/></svg>',
    hide: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c5 0 9 4.5 10 7a13 13 0 0 1-2.4 3.6"/><path d="M6.6 6.6C4.4 8 2.8 10.1 2 12c1 2.5 5 7 10 7 1.9 0 3.6-.6 5.1-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>',
    show: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6h12M9 12h12M9 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01"/></svg>',
    kbd: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  };

  // Colours come from the Blackout theme (--sp-*) when it is on, otherwise a plain light or dark look that
  // follows the page.
  const VARS = ":host { --bg: var(--sp-surface, #ffffff); --bg2: var(--sp-surface-2, #f1f3f4); --ink: var(--sp-ink, #1f1f1f); --ink2: var(--sp-ink-2, #474747);" +
    " --muted: var(--sp-muted, #5f6368); --line: var(--sp-line-strong, #dadce0); --acc: var(--sp-accent, #1a0dab); --onacc: var(--sp-bg, #ffffff);" +
    ' --font: var(--sp-font, "Segoe UI", system-ui, sans-serif); --mono: var(--sp-mono, Consolas, ui-monospace, monospace); }' +
    " :host([data-dark]) { --bg: var(--sp-surface, #202124); --bg2: var(--sp-surface-2, #303134); --ink: var(--sp-ink, #e8eaed); --ink2: var(--sp-ink-2, #bdc1c6);" +
    " --muted: var(--sp-muted, #9aa0a6); --line: var(--sp-line-strong, #3c4043); --acc: var(--sp-accent, #8ab4f8); --onacc: var(--sp-bg, #202124); }" +
    " * { box-sizing: border-box; } [hidden] { display: none !important; }";
  let darkCache = null;
  function isDark() {
    if (darkCache !== null) return darkCache;
    // body, then html, then any full-page wrapper; nothing painted means the browser canvas (dark only if the page asks)
    darkCache = (() => { const rgb = (e) => (getComputedStyle(e).backgroundColor.match(/[\d.]+/g) || []).map(Number); for (const e of [document.body, document.documentElement, ...document.elementsFromPoint(innerWidth / 2, innerHeight - 2).reverse()]) { const c = rgb(e); if (c.length >= 3 && c[3] !== 0) return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] < 128; } const cs = getComputedStyle(document.documentElement).colorScheme || ""; return /dark/.test(cs) && (!/light/.test(cs) || matchMedia("(prefers-color-scheme: dark)").matches); })();
    return darkCache;
  }
  function shadowHost(tag, styles, html) {
    const host = document.createElement(tag);
    const root = host.attachShadow({ mode: "closed" });
    root.innerHTML = "<style>" + VARS + styles + "</style>" + html;
    if (isDark()) host.setAttribute("data-dark", "");
    return { host, root };
  }

  // ---- the ⋮ button on each result
  const DOTS_CSS = `
:host { all: initial; display: inline-flex; align-items: center; align-self: center; gap: 4px; margin-left: 4px; flex: none; }
button { all: unset; cursor: pointer; width: 28px; height: 28px; border-radius: 999px; display: grid; place-items: center; color: var(--muted); }
button:hover, button[aria-expanded="true"] { background: var(--bg2); color: var(--ink); }
button:focus-visible { outline: 2px solid var(--acc); outline-offset: 1px; }
svg { width: 18px; height: 18px; }
.tag { font: 600 11px/1 var(--font); color: var(--acc); padding: 4px 8px; border-radius: 999px; background: var(--bg2); }`;
  const dotsOf = new WeakMap();                   // result element -> { host, btn, tag }
  function dots(r, pinned) {
    let d = dotsOf.get(r);
    if (!d) {
      const { host, root } = shadowHost("span", DOTS_CSS,
        '<span class="tag" hidden>Pinned</span><button type="button" title="Result options" aria-label="Result options" aria-haspopup="menu" aria-expanded="false">' + ICON.dots + "</button>");
      d = { host, btn: root.querySelector("button"), tag: root.querySelector(".tag") };
      d.btn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); if (menuFor === r) closeMenu(); else openMenu(r, d.btn); });
      dotsOf.set(r, d);
    }
    d.tag.hidden = !pinned;
    if (!r.contains(d.host)) {
      if (SP) {
        const up = r.querySelector(".upper"), after = up && up.querySelector(".wgl-title-link-container");
        if (after) after.after(d.host); else if (up) up.append(d.host); else r.prepend(d.host);
      } else {
        // on the address line, at its right end (the address shrinks to make room)
        const inner = r.querySelector(".result_inner") || r, uh = inner.querySelector("a.url_header");
        d.host.style.float = "right";
        if (uh) uh.before(d.host); else inner.prepend(d.host);
      }
    }
  }

  // ---- "2 results from hidden sites" line under the results
  const NOTE_CSS = `
:host { all: initial; display: block; margin: 4px 0 18px; }
.n { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; font: 13px/1.4 var(--font); color: var(--muted); }
button { all: unset; cursor: pointer; font-weight: 600; color: var(--ink2); text-decoration: underline; text-underline-offset: 2px; }
button:hover { color: var(--ink); }
button:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; border-radius: 4px; }`;
  let note = null, showHidden = false;
  function hiddenNote(gl, count, sites) {
    if (!count) { if (note) note.host.remove(); return; }
    if (!note) {
      note = shadowHost("div", NOTE_CSS, '<div class="n"><span class="t"></span><button type="button" data-a="toggle"></button><button type="button" data-a="manage">Manage</button></div>');
      note.host.id = "spt-note";
      note.root.addEventListener("click", (e) => {
        const b = e.target.closest("button"); if (!b) return;
        if (b.dataset.a === "manage") return openSites();
        showHidden = !showHidden; apply();
      });
    }
    note.root.querySelector(".t").textContent = count + (count === 1 ? " result" : " results") + " from " + sites.join(", ") + (showHidden ? " shown faded." : " hidden.");
    note.root.querySelector('[data-a="toggle"]').textContent = showHidden ? "Hide again" : "Show";
    // SearXNG lays its results page out as a grid, so the line goes at the end of the list instead of after it
    if (SP ? gl.nextElementSibling !== note.host : gl.lastElementChild !== note.host) { if (SP) gl.after(note.host); else gl.append(note.host); }
  }

  // ---- clean links: result addresses sometimes carry tracking tags for the site's statistics (utm_source, fbclid,
  //      gclid, srsltid…). They come off the link, so opening or copying it doesn't pass them on; nothing else changes.
  const TRACKING = /^(utm_[a-z_]+|fbclid|gclid|gclsrc|dclid|gbraid|wbraid|msclkid|mc_cid|mc_eid|igshid|yclid|_hsenc|_hsmi|mkt_tok|vero_id|oly_enc_id|oly_anon_id|twclid|ttclid|li_fat_id|srsltid)$/i;
  function cleanUrl(href) {
    try {
      const u = new URL(href);
      const parts = u.search.slice(1).split("&").filter(Boolean), keep = parts.filter((p) => !TRACKING.test(decodeURIComponent(p.split("=")[0])));
      if (keep.length === parts.length) return href;
      u.search = keep.length ? "?" + keep.join("&") : "";
      return u.href;
    } catch (e) { return href; }
  }
  function cleanLinks() {
    if (!S.cleanLinks) return;
    for (const a of document.querySelectorAll((SP ? ".w-gl > .result" : "#urls .result") + " a[href]:not([data-spt-clean])")) {
      a.setAttribute("data-spt-clean", "");
      if (!/^https?:/i.test(a.href) || own(a)) continue;      // the search engine's own links (Anonymous View, image proxy) stay
      const c = cleanUrl(a.href);
      if (c !== a.href) a.setAttribute("href", c);
    }
  }

  // ---- apply the rules to the results on the page (cheap; runs again whenever the page changes)
  let live = false;                               // buttons are added only once Startpage has finished building the page
  function apply() {
    const gl = document.querySelector(LIST);
    if (!gl) return;
    let pins = 0, hidden = 0;
    const sites = [];
    for (const r of gl.querySelectorAll(RESULT)) {
      if (r.classList.contains("h")) continue;
      const it = info(r);
      if (!it) continue;
      const pin = !!ruleFor(SITES.pinned, it.host), hide = !pin && !!ruleFor(SITES.hidden, it.host);
      flag(r, "data-spt-pin", pin); flag(r, "data-spt-hide", hide); flag(r, "data-spt-show", hide && showHidden);
      if (pin) pins++;
      if (hide) { hidden++; if (!sites.includes(it.site)) sites.push(it.site); }
      if (live) dots(r, pin);
    }
    flag(gl, "data-spt-pins", pins > 0);
    if (!SP) for (const box of document.querySelectorAll(".spt-img")) { imgSiteRules(box); imgFilters(box); }   // site rules changed
    if (live) hiddenNote(gl, hidden, sites);
  }

  // ---- shared layer for the menu, little messages and the two panels (outside Startpage's own page parts)
  const UI_CSS = `
:host { all: initial; position: absolute; top: 0; left: 0; width: 0; height: 0; z-index: 2147483000; }
.menu { position: absolute; min-width: 250px; max-width: 340px; padding: 5px; display: grid; border-radius: 12px; background: var(--bg); color: var(--ink); border: 1px solid var(--line); box-shadow: 0 12px 32px rgba(0,0,0,.35); font: 13.5px/1.3 var(--font); }
.menu .head { padding: 6px 10px; font-size: 12px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.menu button { all: unset; cursor: pointer; display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 8px; }
.menu button:hover, .menu button:focus-visible { background: var(--bg2); outline: none; }
.menu svg { width: 16px; height: 16px; flex: none; color: var(--ink2); }
.menu .l { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
kbd { font: 600 11px/1 var(--mono); color: var(--muted); border: 1px solid var(--line); border-radius: 5px; padding: 3px 6px; min-width: 20px; text-align: center; display: inline-block; }
.sep { height: 1px; margin: 4px 6px; background: var(--line); }
.toast { position: fixed; z-index: 2; left: 50%; bottom: 24px; transform: translateX(-50%); display: flex; align-items: center; gap: 14px; width: max-content; max-width: calc(100vw - 32px); padding: 10px 14px 10px 16px; border-radius: 12px; background: var(--ink); color: var(--bg); font: 14px/1.35 var(--font); box-shadow: 0 10px 28px rgba(0,0,0,.4); }
.toast button { all: unset; cursor: pointer; font-weight: 700; text-decoration: underline; text-underline-offset: 2px; padding: 2px 4px; border-radius: 6px; }
.toast button:focus-visible { outline: 2px solid currentColor; }
.overlay { position: fixed; inset: 0; background: rgba(0,0,0,.6); display: grid; place-items: center; padding: 16px; }
.panel { width: min(480px, 100%); max-height: calc(100vh - 32px); overflow: auto; background: var(--bg); color: var(--ink); border: 1px solid var(--line); border-radius: 16px; padding: 16px 20px 20px; font: 14px/1.5 var(--font); }
.ph { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
.ph h2 { margin: 0; font-size: 17px; font-weight: 600; flex: 1; }
.x { all: unset; cursor: pointer; width: 30px; height: 30px; border-radius: 999px; display: grid; place-items: center; color: var(--ink2); }
.x:hover { background: var(--bg2); }
.x svg { width: 16px; height: 16px; }
.sub { margin: 0 0 14px; color: var(--muted); font-size: 13px; }
table { width: 100%; border-collapse: collapse; }
td { padding: 7px 4px; border-top: 1px solid var(--line); vertical-align: middle; }
td:first-child { width: 112px; white-space: nowrap; }
td kbd + kbd { margin-left: 4px; }
section + section { margin-top: 16px; }
h3 { margin: 0 0 6px; font-size: 12px; font-weight: 600; color: var(--ink2); text-transform: uppercase; letter-spacing: .06em; }
h3 span { color: var(--muted); font-weight: 400; }
ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
li { display: flex; align-items: center; gap: 8px; padding: 5px 6px 5px 12px; border-radius: 10px; background: var(--bg2); }
li span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.none { margin: 0; color: var(--muted); font-size: 13px; }
li button, .add button { all: unset; cursor: pointer; font: 600 12.5px var(--font); padding: 5px 12px; border-radius: 999px; border: 1px solid var(--line); color: var(--ink); }
li button:hover, .add button:hover { border-color: var(--acc); }
.add { display: flex; gap: 6px; margin-top: 18px; }
.add input { flex: 1; min-width: 0; font: 14px var(--font); color: var(--ink); background: transparent; border: 1px solid var(--line); border-radius: 999px; padding: 6px 14px; outline: none; }
.add input:focus { border-color: var(--acc); }
button:focus-visible, .x:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }
.fine { margin: 14px 0 0; font-size: 12.5px; color: var(--muted); }`;
  let ui = null;
  function UI() {
    if (!ui) {
      const { host, root } = shadowHost("div", UI_CSS, '<div class="menu" role="menu" aria-label="Result options" hidden></div><div class="toast" role="status" aria-live="polite" hidden></div>');
      host.id = "spt-ui";
      ui = { host, root, menu: root.querySelector(".menu"), toast: root.querySelector(".toast") };
      ui.menu.addEventListener("click", (e) => {
        const b = e.target.closest("button[data-act]"); if (!b) return;
        const r = menuFor; closeMenu(); act(b.dataset.act, r);
      });
      ui.menu.addEventListener("keydown", (e) => {
        const items = Array.from(ui.menu.querySelectorAll("button")), i = items.indexOf(root.activeElement);
        const byKey = !e.ctrlKey && !e.altKey && !e.metaKey && items.find((b) => b.dataset.key === e.key);
        e.stopPropagation();
        if (e.key === "Escape") { e.preventDefault(); closeMenu(true); }
        else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus(); }
        else if (e.key === "Home" || e.key === "End") { e.preventDefault(); items[e.key === "Home" ? 0 : items.length - 1].focus(); }
        else if (e.key === "Tab") closeMenu();
        else if (byKey) { e.preventDefault(); byKey.click(); }
      });
    }
    if (!ui.host.isConnected) document.documentElement.appendChild(ui.host);
    return ui;
  }

  let menuFor = null;
  const item = (act, icon, label, key) => '<button type="button" role="menuitem" data-act="' + act + '"' + (key ? ' data-key="' + esc(key) + '"' : "") + ">" +
    ICON[icon] + '<span class="l">' + esc(label) + "</span>" + (key && S.keys ? "<kbd>" + esc(key) + "</kbd>" : "") + "</button>";
  function openMenu(r, anchor) {
    const it = info(r);
    if (!it) return;
    const u = UI();
    closeMenu();
    const pinned = ruleFor(SITES.pinned, it.host), hidden = ruleFor(SITES.hidden, it.host);
    u.menu.innerHTML = '<div class="head">' + esc(it.host.replace(/^www\./, "")) + "</div>" +
      (aiReady ? item("sum", "spark", "Summarize this page", "s") : "") +
      (it.av ? item("anon", "anon", it.avLabel, "a") : "") +
      item("copy", "copy", "Copy link", "c") +
      item("pin", "pin", pinned ? "Unpin " + pinned : "Pin " + it.site + " to the top", "p") +
      item("hide", hidden ? "show" : "hide", hidden ? "Stop hiding " + hidden : "Hide " + it.site, "h") +
      '<div class="sep"></div>' + item("sites", "list", "Hidden and pinned sites", "") + (S.keys ? item("keys", "kbd", "Keyboard keys", "?") : "");
    menuFor = r;
    const d = dotsOf.get(r);
    if (d) d.btn.setAttribute("aria-expanded", "true");
    // place it under the ⋮ (or above, near the bottom of the window), kept inside the window
    const m = u.menu, b = anchor.getBoundingClientRect();
    m.style.left = "0px"; m.style.top = "0px"; m.hidden = false;
    const w = m.offsetWidth, h = m.offsetHeight;
    let x = b.left, y = b.bottom + 4;
    if (x + w > innerWidth - 8) x = Math.max(8, innerWidth - 8 - w);
    if (y + h > innerHeight - 8 && b.top - h - 4 > 8) y = b.top - h - 4;
    m.style.left = Math.round(x + scrollX) + "px"; m.style.top = Math.round(y + scrollY) + "px";
    m.querySelector("button").focus({ preventScroll: true });
  }
  function closeMenu(refocus) {
    if (!ui || ui.menu.hidden) return;
    ui.menu.hidden = true;
    const d = menuFor && dotsOf.get(menuFor);
    if (d) { d.btn.setAttribute("aria-expanded", "false"); if (refocus) d.btn.focus(); }
    menuFor = null;
  }
  document.addEventListener("click", (e) => { if (ui && e.target !== ui.host) closeMenu(); });
  window.addEventListener("resize", () => closeMenu());

  let toastTimer = 0;
  function toast(text, action, fn) {
    const u = UI();
    u.toast.textContent = "";
    const t = document.createElement("span"); t.textContent = text; u.toast.append(t);
    if (action) {
      const b = document.createElement("button"); b.type = "button"; b.textContent = action;
      b.addEventListener("click", () => { u.toast.hidden = true; fn(); });
      u.toast.append(b);
    }
    u.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { u.toast.hidden = true; }, action ? 6000 : 2600);
  }

  function panel(title, html) {
    const u = UI();
    closeMenu();
    const old = u.root.querySelector(".overlay"); if (old) old.remove();
    const back = document.activeElement;
    const ov = document.createElement("div"); ov.className = "overlay";
    ov.innerHTML = '<div class="panel" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><div class="ph"><h2>' + esc(title) + "</h2>" +
      '<button type="button" class="x" aria-label="Close">' + ICON.close + "</button></div>" + html + "</div>";
    const close = () => { ov.remove(); if (back && back.focus) back.focus({ preventScroll: true }); };
    ov.addEventListener("click", (e) => { if (e.target === ov || e.target.closest(".x")) close(); });
    ov.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      if (e.key !== "Tab") return;                              // Tab stays inside the panel while it's open
      const f = Array.from(ov.querySelectorAll("button, input, select, textarea, a[href]")).filter((x) => !x.disabled && x.getClientRects().length);
      const first = f[0], last = f[f.length - 1], cur = u.root.activeElement;
      if (e.shiftKey && (cur === first || !ov.contains(cur))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (cur === last || !ov.contains(cur))) { e.preventDefault(); first.focus(); }
    });
    u.root.append(ov);
    ov.querySelector(".x").focus();
    return ov;
  }
  function openKeys() {
    const k = (...keys) => keys.map((x) => "<kbd>" + esc(x) + "</kbd>").join("");
    panel("Keyboard keys",
      '<p class="sub">Keys act on the result you picked with <b>j</b> / <b>k</b> (it gets an outline), or else on the one under your mouse pointer. They do nothing while you type in a box.</p><table>' +
      [[k("j", "k"), "Next / previous result"], [k("Enter", "o"), "Open it"],
        [k("a"), SP ? "Open it in Anonymous View (Startpage visits the site for you)" : "Open it through your instance's proxy, or its archived copy"],
        [k("s"), "Summarize it (needs the Instant Answer script)"], [k("c"), "Copy its link"], [k("p"), "Pin its site to the top of your results"],
        [k("h"), "Hide its site from your results"], [k("m"), "Open its ⋮ menu"], [k("/"), "Jump to the search box"], [k("g", "i"), "Images tab (g then w, i, v or n: Web, Images, Videos, News)"], [k("Esc"), "Close, or clear the outline"], [k("?"), "This list"]]
        .map((row) => "<tr><td>" + row[0] + "</td><td>" + row[1] + "</td></tr>").join("") + "</table>");
  }
  function cleanSite(v) {
    v = v.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/[/?#].*$/, "").replace(/:\d+$/, "").replace(/^www\d?\./, "");
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(v) ? v : "";
  }
  function openSites() {
    const ov = panel("Hidden and pinned sites",
      '<p class="sub">Pinned sites move to the top of your results. Hidden sites are left out, with a line under the results to show them. Kept in this browser only.</p>' +
      '<div class="lists"></div><form class="add"><input type="text" placeholder="example.com" aria-label="Site to add" spellcheck="false" autocomplete="off">' +
      '<button type="submit" data-to="pinned">Pin</button><button type="submit" data-to="hidden">Hide</button></form>');
    const lists = ov.querySelector(".lists");
    const draw = () => {
      lists.innerHTML = [["pinned", "Pinned"], ["hidden", "Hidden"]].map(([k, name]) => "<section><h3>" + name + " <span>" + SITES[k].length + "</span></h3>" +
        (SITES[k].length ? "<ul>" + SITES[k].map((d) => "<li><span>" + esc(d) + '</span><button type="button" data-rm="' + k + '" data-d="' + esc(d) + '">Remove</button></li>').join("") + "</ul>"
          : '<p class="none">None yet. Use ⋮ on a result, or add one below.</p>') + "</section>").join("");
    };
    draw();
    lists.addEventListener("click", (e) => {
      const b = e.target.closest("[data-rm]"); if (!b) return;
      SITES[b.dataset.rm] = SITES[b.dataset.rm].filter((d) => d !== b.dataset.d);
      saveSites(); apply(); draw();
    });
    const form = ov.querySelector(".add");
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const to = (e.submitter && e.submitter.dataset.to) || "hidden", other = to === "pinned" ? "hidden" : "pinned";
      const inp = form.querySelector("input"), d = cleanSite(inp.value);
      if (!d) { inp.focus(); return; }
      SITES[to] = SITES[to].filter((x) => x !== d).concat(d);
      SITES[other] = SITES[other].filter((x) => x !== d);
      saveSites(); apply(); draw(); inp.value = ""; inp.focus();
    });
  }

  // ---- what each menu item / key does
  function go(url) { if (S.sameTab) location.assign(url); else window.open(url, "_blank", "noopener"); }
  function copy(text) {
    try { if (typeof GM_setClipboard === "function") { GM_setClipboard(text, "text"); return; } } catch (e) { /* fall back */ }
    if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
  }
  function toggleRule(list, it) {
    const before = { hidden: SITES.hidden.slice(), pinned: SITES.pinned.slice() };
    const hit = ruleFor(SITES[list], it.host), other = list === "pinned" ? "hidden" : "pinned";
    if (hit) SITES[list] = SITES[list].filter((d) => d !== hit);
    else { SITES[list] = SITES[list].concat(it.site); SITES[other] = SITES[other].filter((d) => !covers(d, it.host)); }
    saveSites(); apply();
    const undo = () => { SITES.hidden = before.hidden; SITES.pinned = before.pinned; saveSites(); apply(); };
    return { on: !hit, site: hit || it.site, undo };
  }
  // The Instant Answer script answers "sp-ai:ready" when it is installed; "Summarize" only shows then.
  let aiReady = false;
  window.addEventListener("sp-ai:ready", () => { aiReady = true; });
  function summarize(it) {
    const send = () => window.dispatchEvent(new CustomEvent("sp-ai:summarize", { detail: JSON.stringify({ id: it.id, url: it.url }) }));
    if (aiReady) return send();
    window.dispatchEvent(new CustomEvent("sp-ai:ping"));
    setTimeout(() => (aiReady ? send() : toast("Summaries need the Instant Answer script.")), 200);
  }
  function act(name, r) {
    if (name === "sites") return openSites();
    if (name === "keys") return openKeys();
    const it = r && info(r);
    if (!it) return;
    if (name === "open") return go(it.url);
    if (name === "anon") return it.av ? go(it.av) : toast(SP ? "This result has no Anonymous View link." : "This result has no archived copy.");
    if (name === "copy") { copy(it.url); return toast("Link copied"); }
    if (name === "sum") return summarize(it);
    if (name === "menu") { if (!live) return; dots(r, !!ruleFor(SITES.pinned, it.host)); return openMenu(r, dotsOf.get(r).btn); }
    if (name === "pin") {
      const res = toggleRule("pinned", it);
      return toast((res.on ? "Pinned " + res.site + " to the top" : "Unpinned " + res.site), "Undo", res.undo);
    }
    if (name === "hide") {
      if (selected === r) move(1);
      const res = toggleRule("hidden", it);
      if (selected === r && res.on) select(null);
      return toast((res.on ? "Hiding " + res.site + " from your results" : "Stopped hiding " + res.site), "Undo", res.undo);
    }
  }

  // ---- keyboard keys
  let hovered = null, selected = null;
  document.addEventListener("mouseover", (e) => {
    const r = e.target.closest && e.target.closest(RESULT);
    hovered = r && !r.classList.contains("h") ? r : null;
  }, { passive: true });
  const usable = (r) => r && r.isConnected && !r.classList.contains("h") && r.offsetHeight > 20 && linkOf(r);
  const visible = () => Array.from(document.querySelectorAll(RESULT)).filter(usable)
    .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
  function select(r) {
    if (selected && selected !== r) selected.removeAttribute("data-spt-sel");
    selected = r;
    if (r) { r.setAttribute("data-spt-sel", ""); r.scrollIntoView({ block: "nearest" }); }
  }
  function move(dir) {
    const list = visible();
    if (!list.length) return;
    const i = usable(selected) ? list.indexOf(selected) : -1;
    if (i >= 0) return select(list[Math.max(0, Math.min(list.length - 1, i + dir))]);
    const h = usable(hovered) ? list.indexOf(hovered) : -1;
    const first = list.findIndex((r) => r.getBoundingClientRect().bottom > 80);
    select(list[h >= 0 ? h : Math.max(0, first)]);
  }
  // g then w / i / v / n: the Web, Images, Videos or News tab (on any results page, not just Web). SearXNG calls them
  // general, images, videos and news.
  const TABS = SP ? { w: ["web", "Web"], i: ["images", "Images"], v: ["video", "Videos"], n: ["news", "News"] }
    : { w: ["general", "General"], i: ["images", "Images"], v: ["videos", "Videos"], n: ["news", "News"] };
  let gAt = 0;
  const tabLink = (name) => (SP ? document.querySelector(".vertical-link-" + name + " a[href], a.vertical-link-" + name + ", .vertical-link-" + name + " button, button.vertical-link-" + name)
    : document.querySelector('#categories button[name="category_' + name + '"], #categories label[for="checkbox_' + name + '"]'));
  document.addEventListener("keydown", (e) => {
    if (!S.keys || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
    const t = e.target;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable || (t.shadowRoot && t.shadowRoot.activeElement)) return;
    if (e.key === "g") { gAt = Date.now(); return; }
    const tab = gAt && Date.now() - gAt < 1500 && TABS[e.key];
    gAt = 0;
    if (!tab) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const el = tabLink(tab[0]);
    if (el) el.click(); else toast("There's no " + tab[1] + " tab on this page.");
  }, true);
  const KEYS = { Enter: "open", o: "open", a: "anon", s: "sum", c: "copy", p: "pin", h: "hide", m: "menu", ".": "menu", ":": "menu" };
  // SearXNG has hotkeys of its own on some of the same letters (c, h, o, p, and j / k in its vim mode); on SearXNG
  // these keys are taken first and SearXNG doesn't see the ones used here.
  (SP ? document : window).addEventListener("keydown", (e) => {
    if (!S.keys || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.isComposing || !document.querySelector(LIST)) return;
    const t = e.target, page = t === document.body || t === document.documentElement;
    // only when nothing is being typed: the page itself, or something inside the results list
    if (!page && !(t.closest && t.closest(LIST) && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.isContentEditable)) return;
    const k = e.key;
    if (k === "/") {
      const box = document.querySelector("#q") || document.querySelector("input.search-form-input");
      if (!box) return;
      box.focus(); try { box.setSelectionRange(box.value.length, box.value.length); } catch (x) { /* not a text box */ }
    } else if (k === "j" || k === "k") move(k === "j" ? 1 : -1);
    else if (k === "?") openKeys();
    else if (k === "Escape") { if (!selected) return; select(null); }
    else {
      const name = KEYS[k];
      if (!name || (k === "Enter" && !page)) return;     // Enter on a focused link or button keeps its usual job
      if (!S.tools && /^(pin|hide|menu)$/.test(name)) return;
      const r = usable(selected) ? selected : usable(hovered) ? hovered : null;
      if (!r) toast("Press j to pick a result, or point at one with the mouse.");
      else act(name, r);
    }
    e.preventDefault();
    if (!SP) e.stopImmediatePropagation();
  }, !SP);

  // ---------------------------------------------------------------- image results (SearXNG)
  // SearXNG shows each picture as a small thumbnail from the engine that found it (often only 100-150 px, stretched
  // and blurry) in short rows, with the same picture repeated at other sizes, in the order the engines' lists were
  // merged. Here: rows twice as tall that keep each picture's shape, a sharp preview where the thumbnail is too small
  // (the full picture, through the instance's own image proxy, only near the screen and not for huge files),
  // duplicates hidden (the largest copy kept), and a gentler order: pictures whose title has the search words, or
  // that several engines found, move up; tiny pictures, thin strips and Instagram crawler links move down.
  // With the instance passing pictures through itself (its "image proxy"), nothing new is contacted. Without it, a
  // sharper preview means fetching the picture from its site, so that is a separate switch, off unless you turn it on.
  const IMG_CSS = `
.spt-img { --spt-row: 190px; display: flex !important; flex-wrap: wrap !important; gap: 16px 8px !important; align-items: flex-start !important; grid-template-columns: none !important; }
.spt-img::after { content: ""; flex-grow: 100000; }
.spt-img > article.result-images { flex: calc(var(--ar, 1.33) * 100) 1 calc(var(--ar, 1.33) * var(--spt-row)) !important; max-width: calc(var(--ar, 1.33) * var(--spt-row) * 1.7) !important;
  width: auto !important; min-width: 0 !important; height: auto !important; margin: 0 !important; padding: 0 !important; background: none !important; border: 0 !important; box-shadow: none !important; position: relative; }
.spt-img > article.result-images[data-spt-dup] { display: none !important; }
.spt-img > article.result-images > a:first-child { display: block !important; width: 100% !important; height: auto !important; padding: 0 !important; margin: 0 !important; background: none !important; border: 0 !important; position: relative; text-decoration: none !important; }
.spt-img > article.result-images img.image_thumbnail { display: block !important; width: 100% !important; height: var(--spt-row) !important; max-width: none !important; max-height: none !important; margin: 0 !important; padding: 0 !important;
  object-fit: cover !important; border-radius: 10px !important; background: rgba(127,127,127,.14) !important; transition: filter .25s; }
.spt-img > article.result-images:hover img.image_thumbnail { filter: brightness(1.08); }
.spt-img > article.result-images .image_resolution { position: absolute !important; top: 8px !important; bottom: auto !important; left: auto !important; right: 8px !important; margin: 0 !important; padding: 2px 7px !important; border-radius: 999px !important;
  font-size: 11px !important; line-height: 1.5 !important; background: rgba(0,0,0,.62) !important; color: #fff !important; opacity: 0; transition: opacity .15s; pointer-events: none; }
.spt-img > article.result-images:hover .image_resolution, .spt-img > article.result-images:focus-within .image_resolution { opacity: 1; }
.spt-img > article.result-images .title, .spt-img > article.result-images .source { position: static !important; width: auto !important; }
.spt-img > article.result-images .title { display: block !important; margin: 7px 2px 0 !important; padding: 0 !important; font-size: 13px !important; line-height: 1.3 !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; color: var(--sp-ink, inherit) !important; }
.spt-img > article.result-images .source { display: block !important; margin: 1px 2px 0 !important; padding: 0 !important; font-size: 11.5px !important; line-height: 1.3 !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; color: var(--sp-muted, inherit) !important; opacity: .85; }
.spt-img > article.result-images[data-spt-hide], .spt-img[data-spt-filter] > article.result-images:not([data-spt-pass]) { display: none !important; }
.spt-img > article.result-images[data-spt-pin] { order: -1; }
.spt-img-filters { flex-basis: 100%; order: -3; display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 2px; }
.spt-img-filters button { all: unset; cursor: pointer; padding: 5px 13px; border-radius: 999px; font: 600 13px/1.2 var(--sp-font, system-ui, sans-serif); color: var(--sp-ink-2, inherit);
  box-shadow: inset 0 0 0 1px var(--sp-line-strong, rgba(127,127,127,.4)); }
.spt-img-filters button:hover { box-shadow: inset 0 0 0 1px var(--sp-accent, #3f51c8); }
.spt-img-filters button[aria-pressed="true"] { background: var(--sp-accent, #3f51c8); color: var(--sp-bg, #fff); box-shadow: none; }
.spt-img-filters button:focus-visible { outline: 2px solid var(--sp-accent, #3f51c8); outline-offset: 2px; }
.spt-img-filters .n { font-weight: 400; opacity: .75; margin-left: 5px; }
.spt-img-note { flex-basis: 100%; order: 99; font-size: 12.5px; color: var(--sp-muted, inherit); opacity: .9; }
@media (max-width: 600px) { .spt-img { --spt-row: 128px; gap: 12px 6px !important; } .spt-img > article.result-images { max-width: none !important; } }`;
  const IMG_RESULT = "article.result-images";
  // the shape and size of a picture: SearXNG's "1920 x 1080", else the thumbnail's own size
  function imgSize(a) {
    const m = /(\d{2,5})\s*[x×]\s*(\d{2,5})/.exec((a.querySelector(".image_resolution") || {}).textContent || "");
    if (m) return { w: +m[1], h: +m[2] };
    const t = a.querySelector("img.image_thumbnail");
    return t && t.naturalWidth ? { w: t.naturalWidth, h: t.naturalHeight } : null;
  }
  const fullOf = (a) => { const d = a.querySelector(".detail img[data-src]"); const v = d && d.getAttribute("data-src"); try { return v ? new URL(v, location.href) : null; } catch (e) { return null; } };
  const words = (t) => String(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").match(/[\p{L}\p{N}]{2,}/gu) || [];
  const IMG_STOP = new Set("the and for with from images image pictures picture photos photo of in on at to a an".split(" "));
  // duplicates: the same title on the same site, or the same picture address
  function dupKey(a) {
    const title = words((a.querySelector(".title") || {}).textContent || "").join(" ").slice(0, 80), host = ((a.querySelector(".source") || {}).textContent || "").trim().replace(/^www\./, "");
    return title && host ? "t:" + host + "|" + title : "";
  }
  function picKey(a) { const f = fullOf(a); if (!f) return ""; const inner = f.searchParams.get("url"); try { const u = new URL(inner || f.href); return "p:" + u.host + u.pathname; } catch (e) { return "p:" + f.href; } }
  // how much to move a picture, in places (positive = up)
  function imgBonus(a, terms) {
    const title = words(((a.querySelector(".title") || {}).textContent || "") + " " + ((a.querySelector(".result-url a") || {}).textContent || ""));
    const has = terms.filter((t) => title.some((w) => w === t || (t.length > 3 && w.startsWith(t)))).length;
    const engines = (((a.querySelector(".result-engines") || {}).textContent || "").split(":").slice(1).join(":").split(",").filter((x) => x.trim())).length;
    let b = 0;
    if (terms.length) b += has === terms.length ? 8 : has >= Math.ceil(terms.length / 2) ? 3 : -6;
    if (engines >= 2) b += 4;
    const j = junk(a);
    if (j === "tiny") b -= 14; else if (j === "strip") b -= 12; else if (j === "crawler") b -= 10;
    return b;
  }
  // pictures that are rarely what you're after: tiny, a thin strip (banners), an Instagram crawler link
  function junk(a) {
    const size = imgSize(a), href = ((a.querySelector("a") || {}).href || "") + " " + ((a.querySelector(".result-url a") || {}).href || "");   // picture or page
    if (size && Math.min(size.w, size.h) < 300) return "tiny";
    if (size && (size.w / size.h > 3.2 || size.w / size.h < 0.31)) return "strip";
    return /lookaside\.instagram\.com\/seo\//.test(href) ? "crawler" : "";
  }
  // sharper previews, a few at a time, only near the screen
  let sharpQueue = [], sharpBusy = 0, sharpObserver = null;
  const SHARP_MAX = 4;
  function sharpen(a) {
    const t = a.querySelector("img.image_thumbnail"), f = fullOf(a);
    if (!t || !f || t.dataset.sptSharp || !t.naturalHeight || junk(a)) return;      // no downloads for those
    if (f.origin !== location.origin && !S.imgDirect) return;            // only through the instance's own proxy
    const size = imgSize(a), need = t.getBoundingClientRect().height * (window.devicePixelRatio || 1);
    if (t.naturalHeight >= need * 0.9 || (size && Math.max(size.w, size.h) > 5000)) return;   // sharp enough, or huge
    t.dataset.sptSharp = "1";
    sharpQueue.push(() => new Promise((done) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => { if (img.naturalHeight > t.naturalHeight) t.src = img.src; done(); };
      img.onerror = () => done();
      img.src = f.href;
    }));
    pumpSharp();
  }
  function pumpSharp() {
    while (sharpBusy < SHARP_MAX && sharpQueue.length) { sharpBusy++; sharpQueue.shift()().then(() => { sharpBusy--; pumpSharp(); }); }
  }
  function imageResults() {
    if (SP || !S.images) return;
    const containers = new Set(Array.from(document.querySelectorAll("#urls > " + IMG_RESULT + ", #urls > .template_group_images > " + IMG_RESULT)).map((a) => a.parentElement));
    const terms = words(getQueryText()).filter((w) => !IMG_STOP.has(w));
    for (const box of containers) {
      const items = Array.from(box.children).filter((a) => a.matches(IMG_RESULT) && !a.hasAttribute("data-spt-seen"));
      if (!items.length) continue;
      box.classList.add("spt-img");
      // each picture keeps its shape in the rows
      for (const a of items) {
        a.setAttribute("data-spt-seen", "");
        const size = imgSize(a);
        if (size) a.style.setProperty("--ar", Math.max(0.5, Math.min(2.4, size.w / size.h)).toFixed(3));
        const t = a.querySelector("img.image_thumbnail");
        if (t && !size) t.addEventListener("load", () => { const z = imgSize(a); if (z) a.style.setProperty("--ar", Math.max(0.5, Math.min(2.4, z.w / z.h)).toFixed(3)); }, { once: true });
      }
      // duplicates: keep the largest copy, in the place of the first one
      const seen = new Map(Array.from(box.querySelectorAll(":scope > " + IMG_RESULT + "[data-spt-seen]:not([data-spt-dup])")).filter((a) => !items.includes(a)).flatMap((a) => [[dupKey(a), a], [picKey(a), a]]).filter(([k]) => k));
      let hidden = 0;
      for (const a of items) {
        const keys = [dupKey(a), picKey(a)].filter(Boolean), first = keys.map((k) => seen.get(k)).find(Boolean);
        if (!first) { keys.forEach((k) => seen.set(k, a)); continue; }
        const big = (x) => { const z = imgSize(x); return z ? z.w * z.h : 0; };
        if (big(a) > big(first)) { first.before(a); first.setAttribute("data-spt-dup", ""); keys.concat([dupKey(first), picKey(first)]).filter(Boolean).forEach((k) => seen.set(k, a)); }
        else a.setAttribute("data-spt-dup", "");
        hidden++;
      }
      // a gentler order for this batch: each picture's place, moved by its bonus
      const batch = Array.from(box.children).filter((a) => items.includes(a) && !a.hasAttribute("data-spt-dup"));
      const first = batch[0];
      const ranked = batch.map((a, i) => ({ a, s: i - imgBonus(a, terms) })).sort((x, y) => x.s - y.s);
      const marker = document.createComment("spt");
      if (first) first.before(marker);
      for (const { a } of ranked) marker.before(a);
      marker.remove();
      if (hidden) {
        let note = box.querySelector(":scope > .spt-img-note");
        if (!note) { note = document.createElement("p"); note.className = "spt-img-note"; box.append(note); }
        const n = box.querySelectorAll(":scope > [data-spt-dup]").length;
        note.textContent = n + (n === 1 ? " copy of a picture already shown was left out." : " copies of pictures already shown were left out.");
      }
      if (!sharpObserver) sharpObserver = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { sharpObserver.unobserve(e.target); const a = e.target.closest(IMG_RESULT); const t = e.target; if (t.complete) sharpen(a); else t.addEventListener("load", () => sharpen(a), { once: true }); } }), { rootMargin: "400px 0px" });
      for (const a of items) { const t = a.querySelector("img.image_thumbnail"); if (t && !a.hasAttribute("data-spt-dup")) sharpObserver.observe(t); }
    }
    for (const box of document.querySelectorAll(".spt-img")) { imgSiteRules(box); imgFilters(box); }
    if (containers.size && !document.getElementById("spt-img-css")) { const st = document.createElement("style"); st.id = "spt-img-css"; st.textContent = IMG_CSS; document.documentElement.append(st); }
  }
  const getQueryText = () => { const q = document.querySelector("#q"); return (q && q.value) || new URLSearchParams(location.search).get("q") || ""; };
  // Filters above the pictures: Large (2 megapixels or more), Wide, Tall, Square (by the picture's own size)
  const IMG_FILTERS = [["", "All"], ["large", "Large"], ["wide", "Wide"], ["tall", "Tall"], ["square", "Square"]];
  function imgKinds(a) {
    const z = imgSize(a);
    if (!z) return [];
    const ar = z.w / z.h;
    return [z.w * z.h >= 2e6 ? "large" : "", ar >= 1.3 ? "wide" : ar <= 0.8 ? "tall" : "square"].filter(Boolean);
  }
  function imgFilters(box) {
    if (box.id !== "urls") return;                             // the Images tab, not pictures mixed into web results
    let bar = box.querySelector(":scope > .spt-img-filters");
    const shown = Array.from(box.querySelectorAll(":scope > article.result-images:not([data-spt-dup]):not([data-spt-hide])"));
    if (!bar) {
      bar = document.createElement("div"); bar.className = "spt-img-filters"; bar.setAttribute("role", "group"); bar.setAttribute("aria-label", "Show pictures");
      bar.addEventListener("click", (e) => {
        const b = e.target.closest("button"); if (!b) return;
        if (b.dataset.f) box.setAttribute("data-spt-filter", b.dataset.f); else box.removeAttribute("data-spt-filter");
        imgFilters(box);
        const again = bar.querySelector('[data-f="' + b.dataset.f + '"]'); if (again) again.focus();
      });
      box.prepend(bar);
    }
    const f = box.getAttribute("data-spt-filter") || "";
    for (const a of shown) flag(a, "data-spt-pass", !f || imgKinds(a).includes(f));
    const count = (k) => (k ? shown.filter((a) => imgKinds(a).includes(k)).length : shown.length);
    const html = IMG_FILTERS.filter(([k]) => !k || count(k)).map(([k, label]) => '<button type="button" data-f="' + k + '" aria-pressed="' + (k === f) + '">' + label + '<span class="n">' + count(k) + "</span></button>").join("");
    if (bar.innerHTML !== html) bar.innerHTML = html;          // only when something changed (the page watcher calls this often)
  }
  // your hidden and pinned sites (⋮ menu, "Hidden and pinned sites") count for pictures too, by the picture's site
  function imgSiteRules(box) {
    for (const a of box.querySelectorAll(":scope > " + IMG_RESULT)) {
      const host = ((a.querySelector(".source") || {}).textContent || "").trim().toLowerCase();
      const pin = !!host && !!ruleFor(SITES.pinned, host), hide = !pin && !!host && !!ruleFor(SITES.hidden, host);
      flag(a, "data-spt-pin", pin); flag(a, "data-spt-hide", hide);
    }
  }

  // ---------------------------------------------------------------- video results (SearXNG)
  // SearXNG lists videos like web results with a small thumbnail at the side, and the same video can come three times
  // (youtube.com, youtu.be, a Piped or Invidious mirror). Here: a grid of 16:9 thumbnails with the length on them, a
  // two-line title, the site and a short description, and each video once.
  const VID_CSS = `
#urls.spt-vid, #urls.spt-vid[data-spt-pins] { display: grid !important; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)) !important; gap: 24px 16px !important; align-items: start; }
.spt-vid > article.result-videos { margin: 0 !important; padding: 0 !important; border: 0 !important; background: none !important; box-shadow: none !important; position: relative; min-width: 0; }
.spt-vid > article.result-videos[data-spt-dup] { display: none !important; }
.spt-vid > article.result-videos .result_inner { display: flex !important; flex-direction: column; }
.spt-vid > article.result-videos .thumbnail_link { order: -1; display: block !important; position: relative !important; float: none !important; width: 100% !important; height: auto !important; aspect-ratio: 16 / 9; margin: 0 0 9px !important; padding: 0 !important; border-radius: 12px; overflow: hidden; background: rgba(127,127,127,.15); }
.spt-vid > article.result-videos img.thumbnail_bg { display: none !important; }
.spt-vid > article.result-videos img.thumbnail { display: block !important; width: 100% !important; height: 100% !important; max-width: none !important; max-height: none !important; margin: 0 !important; object-fit: cover !important; border-radius: 0 !important; }
.spt-vid > article.result-videos .thumbnail_length { position: absolute !important; right: 8px !important; bottom: 8px !important; left: auto !important; top: auto !important; margin: 0 !important; padding: 2px 7px !important; border-radius: 6px !important;
  background: rgba(0,0,0,.78) !important; color: #fff !important; font: 600 12px/1.4 var(--sp-font, system-ui, sans-serif) !important; }
.spt-vid > article.result-videos h3 { order: 1; margin: 0 0 4px !important; font-size: 15.5px !important; line-height: 1.3 !important; display: -webkit-box !important; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.spt-vid > article.result-videos h3 a { font-size: inherit !important; }
.spt-vid > article.result-videos a.url_header { order: 2; margin: 0 0 3px !important; font-size: 12.5px !important; }
.spt-vid > article.result-videos .url_wrapper, .spt-vid > article.result-videos .url_wrapper * { font-size: 12.5px !important; }
.spt-vid > article.result-videos .url_o2, .spt-vid > article.result-videos .favicon { display: none !important; }
.spt-vid > article.result-videos .published_date, .spt-vid > article.result-videos .result_author, .spt-vid > article.result-videos .result_views { order: 3; font-size: 12px !important; }
.spt-vid > article.result-videos p.content { order: 4; margin: 0 !important; font-size: 13px !important; line-height: 1.35 !important; display: -webkit-box !important; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.spt-vid > article.result-videos .engines, .spt-vid > article.result-videos .break, .spt-vid > article.result-videos .altlink, .spt-vid > article.result-videos .embedded-video { display: none !important; }
.spt-vid > article.result-videos .result_inner > span[style*="float"] { position: absolute !important; float: none !important; top: 6px; right: 6px; z-index: 2; margin: 0 !important; border-radius: 999px; background: rgba(0,0,0,.6); color: #fff; }
.spt-vid-note { grid-column: 1 / -1; order: 99; margin: 0; font-size: 12.5px; color: var(--sp-muted, inherit); opacity: .9; }
@media (max-width: 600px) { #urls.spt-vid { padding: 0 8px !important; } }`;
  // the same video: its YouTube id (youtube.com, youtu.be, Piped, Invidious), else its address without the query
  function videoKey(a) {
    const h = (a.querySelector("h3 a[href]") || a.querySelector("a.url_header") || {}).href || "";
    const y = /(?:[?&]v=|youtu\.be\/|\/embed\/|\/shorts\/)([\w-]{11})(?![\w-])/.exec(h);
    if (y) return "yt:" + y[1];
    try { const u = new URL(h); return "u:" + u.host.replace(/^www\./, "") + u.pathname.replace(/\/$/, ""); } catch (e) { return ""; }
  }
  function videoResults() {
    if (SP || !S.videos) return;
    const box = document.querySelector("#urls");
    const items = box ? Array.from(box.querySelectorAll(":scope > article.result-videos")) : [];
    if (items.length < 2) return;
    if (!box.classList.contains("spt-vid")) {
      box.classList.add("spt-vid");
      if (!document.getElementById("spt-vid-css")) { const st = document.createElement("style"); st.id = "spt-vid-css"; st.textContent = VID_CSS; document.documentElement.append(st); }
    }
    const seen = new Set();
    for (const a of items) { const k = videoKey(a); flag(a, "data-spt-dup", !!k && seen.has(k)); if (k) seen.add(k); }
    const n = box.querySelectorAll(":scope > article.result-videos[data-spt-dup]").length;
    let note = box.querySelector(":scope > .spt-vid-note");
    if (!n) { if (note) note.remove(); return; }
    if (!note) { note = document.createElement("p"); note.className = "spt-vid-note"; box.append(note); }
    const text = n === 1 ? "1 copy of a video already shown was left out." : n + " copies of videos already shown were left out.";
    if (note && note.textContent !== text) note.textContent = text;
  }

  // ---------------------------------------------------------------- start
  const onReady = () => {
    addCss();                                  // put back if the page removed it
    hideBanner(document.body);
    cleanLinks();
    if (S.tools) apply();                      // attributes only (pinned, hidden) so nothing flashes
    imageResults(); videoResults();
    let queued = false;
    new MutationObserver(() => {
      if (queued) return; queued = true;
      requestAnimationFrame(() => { queued = false; addCss(); hideBanner(document.body); cleanLinks(); if (S.tools) apply(); imageResults(); videoResults(); });
    }).observe(document.body, { childList: true, subtree: true });
    // ⋮ buttons go in once Startpage has finished building the page (adding them earlier makes it rebuild)
    const goLive = () => setTimeout(() => { live = true; if (S.tools) { window.dispatchEvent(new CustomEvent("sp-ai:ping")); apply(); } }, 300);
    if (document.readyState === "complete") goLive(); else window.addEventListener("load", goLive, { once: true });
  };
  if (document.body) onReady(); else document.addEventListener("DOMContentLoaded", onReady, { once: true });

  const LABELS = {
    sameTab: "Open results in the same tab",
    noAdblockBanner: "Hide the ad-blocker banner",
    noPrivateBadge: "Hide the Private Search badge",
    tools: SP ? "⋮ menu on results (summary, Anonymous View, pin, hide)" : "⋮ menu on results (summary, archived copy, pin, hide)",
    keys: "Keyboard keys (press ? on a results page)",
    anonInline: "Also show \"Visit in Anonymous View\" under each result",
    cleanLinks: "Take tracking tags (utm_source, fbclid…) off result links",
    images: "Image results: bigger, sharper, no duplicates, better order",
    imgDirect: "…sharper previews from the sites themselves when this instance doesn't pass pictures through itself",
    videos: "Video results: a grid of large thumbnails, each video once",
  };
  if (!SP) for (const k of ["noAdblockBanner", "noPrivateBadge", "anonInline"]) delete LABELS[k];   // Startpage's own page parts
  else for (const k of ["images", "imgDirect", "videos"]) delete LABELS[k];                                    // SearXNG's
  Object.keys(LABELS).forEach((k) => GM_registerMenuCommand((S[k] ? "✓ " : "✗ ") + LABELS[k] + " (click to switch, then reload)", () => { S[k] = !S[k]; save(); location.reload(); }));
  GM_registerMenuCommand("Hidden and pinned sites…", () => openSites());
})();
