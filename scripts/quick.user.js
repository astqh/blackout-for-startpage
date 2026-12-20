// ==UserScript==
// @name         Quick answers for Startpage
// @namespace    blackout-for-startpage/quick
// @version      1.5.1
// @license      MIT
// @homepageURL  https://github.com/astqh/blackout-for-startpage
// @supportURL   https://github.com/astqh/blackout-for-startpage/issues
// @downloadURL  https://astqh.github.io/blackout-for-startpage/scripts/quick.user.js
// @updateURL    https://astqh.github.io/blackout-for-startpage/scripts/quick.user.js
// @description  Small answers above Startpage results. A timer for searches like 5 minute timer, parcel tracking links, colour previews, coin flip, dice, random numbers, currency for searches Startpage's converter skips, an internet speed test, and a shortcut to Startpage's translator. Each one can be turned off. Also works on SearXNG.
// @match        https://*.startpage.com/sp/search*
// @match        https://*.startpage.com/do/search*
// @match        https://*.startpage.com/do/dsearch*
// @match        https://*.startpage.com/search*
// @match        *://*/*search*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @connect      api.frankfurter.dev
// @connect      speed.cloudflare.com
// @run-at       document-end
// @noframes
// ==/UserScript==

/*
 * Everything works on the page itself, with two exceptions: the currency card asks Frankfurter (free, open source,
 * European Central Bank rates) for the day's exchange rates. That request carries no search words and is cached
 * for 6 hours. The speed test, only after you click Start, sends test data to and from Cloudflare's speed test
 * (speed.cloudflare.com); no search words, no cookies. Parcel buttons are plain links; nothing goes to a carrier
 * until you click one.
 * When Startpage shows its own answer (its currency converter, its timer), the matching card here stays hidden.
 * Options: ⚙ on any card, or the Violentmonkey icon → "Quick answers on/off".
 * SearXNG: the same cards above the results of any SearXNG instance, except the translator shortcut (that is
 * Startpage's own translator). Other pages are left alone: the script stops at once unless the page carries
 * SearXNG's own <meta name="generator" content="searxng/…">.
 */

(function () {
  "use strict";
  if (window.top !== window.self) return;
  // Startpage, or a SearXNG instance at any address (known by its generator tag)
  const SP = /(^|\.)startpage\.com$/i.test(location.hostname);
  if (!SP && !document.querySelector('meta[name="generator"][content^="searx" i]')) return;
  const SITE = SP ? "Startpage" : "SearXNG";

  // Defaults follow the browser's language setting (e.g. "en-CA" → Canada → CAD, Celsius).
  // (worked out on first use: Intl takes a few ms to start, and most searches never need the region)
  let region = null;
  const REGION_ = () => region !== null ? region : (region = (() => { try { return new Intl.Locale(navigator.language).maximize().region || ""; } catch (e) { return ""; } })());
  const EURO = "AT BE HR CY EE FI FR DE GR IE IT LV LT LU MT NL PT SK SI ES".split(" ");
  const localCurrency = () => ({ CA: "CAD", US: "USD", GB: "GBP", AU: "AUD", NZ: "NZD", JP: "JPY", CH: "CHF", IN: "INR", SE: "SEK", NO: "NOK", DK: "DKK",
    PL: "PLN", CZ: "CZK", HU: "HUF", BR: "BRL", MX: "MXN", ZA: "ZAR", SG: "SGD", HK: "HKD", KR: "KRW", CN: "CNY", TR: "TRY", IL: "ILS" }[REGION_()] || (EURO.includes(REGION_()) ? "EUR" : "USD"));
  const DEFAULTS = { enabled: true, timer: true, sound: true, parcel: true, colour: true, random: true, currency: true, units: true, speed: true, gauge: true, suggest: true, translate: true, translateAuto: true, home: "" };   // home currency: "" = from the browser's language
  const settings = () => Object.assign({}, DEFAULTS, GM_getValue("settings", {}));
  const saveSettings = (s) => GM_setValue("settings", s);
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------------------------------------------------------------- typos in keywords
  // "5 minut timer", "spead test": a word of 4+ letters that isn't a keyword here is swapped for the one keyword it's
  // closest to (one letter off, or two for words of 7+ letters, a swap of two letters counting as one), unless it is
  // an everyday word itself (COMMON, made by tests/make-common.js from a list of common English words). Searches are
  // always tried as typed first, so exact searches work exactly as before; this only rescues near-misses.
  const COMMON = new Set(/*COMMON*/"that your time news than used last most best read store details long file version found members posts text times content card food print training point join west plan cost medical america east hard four files hand cards interest head australia once trade green collection past land france records downloads sound fact meet germany feel points toys later loss brand king pics port lost tour role lesbian nice band starting male song numbers feature deal feed sources round networks peter catalog teaching grand uses fees rest pack internal race host mike wife packages african connect selling trading milf persons tests root pink letters context measures generation generated creek tours talking rank quarter centers russia fort cast felt iron vice truck concept knew frank clip sounds korea bath leads font serving matters finish creation delivered toll mine convention colors prints spend americans remains dick knows concern kevin seek tracks poll leisure concert deliver connections converter checks rear bound threads transaction paint gray rice milk consent contest boot yours transition writers latina converted metro nick milfs philippines generate indonesia seed measured grace cookies tone pleasure pants crack picks filters coins sand seal sick checked masters lisa pour wiki ward ranking rack dicke boss ross publish telling foto centres smile bulgaria pine rick tiger mill pension franchise reads correction grounds kick meal slip grass florist francis mint packard stones liver picked doll fails latinas mice vast mills quiz tracked tops romania lite tons hang tracker passage headset arabia downloaded steering beads croatia corn artwork connector tail juan fleet starring quit reuters repairs colored sisters connecting chef chuck oils delivers trails mothers iceland pond rolls chad packing colin concerts males colors slovenia hung treasure tile uploaded hints americas dive audi trick raid timber headers geek randy translated pins interact slovakia troy latino chick tray thong sucks forming grab fool collar mobiles terrace trance spelling quarters fist mere worn gras tier guam speeds mild brandon balloon translations reel buck usgs pest sticker satin tent hindu lasting poet nails deutsche ping lighter realm smilies quad hint tracy tract incl wound conviction serbia mime rounds usda seekers grad nest mines moss italia sherman colon polished mails backing feat intranet paso tiles pose meyer generators generates ours shipments yarn translator"/*/COMMON*/.split(" "));
  function editDistance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev2 = null, prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      let low = i;
      for (let j = 1; j <= b.length; j++) {
        let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (prev2 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
        cur.push(v); if (v < low) low = v;
      }
      if (low > max) return max + 1;
      prev2 = prev; prev = cur;
    }
    return prev[b.length];
  }
  const reach = (w) => (w.length >= 7 ? 2 : 1);
  // The keyword a misspelt word stands for, or "" (none close enough, or two different ones equally close)
  function nearest(w, vocab) {
    if (w.length < 4 || !/^[a-z]+$/.test(w) || vocab.has(w) || COMMON.has(w)) return "";
    const max = reach(w);
    let best = [], bestD = max + 1;
    for (const v of vocab) {
      if (v.length < 3 || Math.abs(v.length - w.length) > max) continue;
      const d = editDistance(w, v, max);
      if (d > max) continue;
      if (d < bestD) { bestD = d; best = [v]; } else if (d === bestD) best.push(v);
    }
    if (best.length > 1) {                // "coinn": coin or coins is the same word. Otherwise a typo more often drops a
      const stems = new Set(best.map((v) => v.replace(/e?s$/, "")));          // letter ("pickr": picker, not pick)
      if (stems.size > 1) {
        const longer = best.filter((v) => v.length >= w.length);
        if (longer.length === 1) best = longer;
        else { const first = best.filter((v) => v[0] === w[0]); if (first.length !== 1) return ""; best = first; }
      }
      else best.sort((a, b) => a.length - b.length);
    }
    return best[0] || "";
  }
  // The search with its misspelt keywords fixed, or null when nothing changed
  function fixWords(text, vocab) {
    let changed = false;
    const out = text.split(" ").map((w) => { const v = nearest(w, vocab); if (v) changed = true; return v || w; });
    return changed ? out.join(" ") : null;
  }

  function getQuery() {
    const box = $("#q") || $("input.search-form-input[name=query]");
    if (box && box.value.trim()) return box.value.trim();
    const p = new URLSearchParams(location.search);
    return (p.get("query") || p.get("q") || "").trim();
  }
  function getCategory() {
    if (!SP) {
      // SearXNG's selected category tab (a button, or a ticked box when it searches only on the magnifier); general = web
      const b = $("#categories .category_button.selected, #categories input[type=checkbox]:checked");
      const name = b ? b.name.replace(/^category_/, "") : (new URLSearchParams(location.search).get("categories") || "").split(",")[0];
      return !name || name === "general" ? "web" : name;
    }
    const c = $('#search input[name="cat"]');
    return (c && c.value) || new URLSearchParams(location.search).get("cat") || "web";
  }
  // Startpage's own instant answers (currency converter, timer, weather...) sit in #ee-mainline-top; SearXNG's
  // (its currency converter, calculator...) in #answers.
  const startpageAnswered = () => (SP ? Array.from(document.querySelectorAll("#ee-mainline-top *")).some((e) => e.children.length && e.offsetHeight > 40)
    : !!document.querySelector("#answers .answer"));

  // ---------------------------------------------------------------- understanding the search
  // Parcel tracking: the number's shape picks the carrier. A bare long number (could be a phone number, product
  // code or card number) only counts when the search also says "track", "parcel"... or names a carrier.
  const CARRIERS = {
    canadapost: ["Canada Post", (n) => "https://www.canadapost-postescanada.ca/track-reperage/en#/search?searchFor=" + n],
    ups: ["UPS", (n) => "https://www.ups.com/track?tracknum=" + n],
    fedex: ["FedEx", (n) => "https://www.fedex.com/fedextrack/?trknbr=" + n],
    purolator: ["Purolator", (n) => "https://www.purolator.com/en/shipping/tracker?pin=" + n],
    usps: ["USPS", (n) => "https://tools.usps.com/go/TrackConfirmAction?tLabels=" + n],
    dhl: ["DHL", (n) => "https://www.dhl.com/global-en/home/tracking.html?tracking-id=" + n + "&submit=1"],
    any: ["17TRACK (any carrier)", (n) => "https://t.17track.net/en#nums=" + n],
  };
  const CARRIER_WORDS = [[/\bcanada ?post\b|\bpostes? canada\b/, "canadapost"], [/\bups\b/, "ups"], [/\bfed ?ex\b/, "fedex"], [/\bpurolator\b/, "purolator"], [/\busps\b/, "usps"], [/\bdhl\b/, "dhl"]];
  const PARCEL_WORDS = /\b(track|tracking|trace|parcel|package|shipment|delivery|where is my)\b/;
  function parcel(raw, t) {
    const named = CARRIER_WORDS.filter(([re]) => re.test(t)).map(([, k]) => k);
    const n = raw.replace(/\b(track(ing)?|trace|my|parcel|package|shipment|delivery|number|no|where|is|canada ?post|postes? canada|ups|fed ?ex|purolator|usps|dhl)\b|[#:.]/gi, " ")
      .replace(/[\s-]/g, "").toUpperCase();
    if (!/^[A-Z0-9]{10,34}$/.test(n) || !/\d{6}/.test(n)) return null;
    const context = named.length > 0 || PARCEL_WORDS.test(t);
    let list;
    if (/^1Z[0-9A-Z]{16}$/.test(n)) list = ["ups"];
    else if (/^[A-Z]{2}\d{9}CA$/.test(n)) list = ["canadapost"];
    else if (/^[A-Z]{2}\d{9}US$/.test(n)) list = ["usps"];
    else if (/^[A-Z]{2}\d{9}[A-Z]{2}$/.test(n)) list = REGION_() === "US" ? ["usps"] : REGION_() === "CA" ? ["canadapost"] : [];   // international post
    else if (/^TBA\d{12}$/.test(n)) return { type: "parcel", n, list: [], amazon: true };
    else if (/^[A-Z]{3}\d{9}$/.test(n)) list = ["purolator"];
    else if (/^\d+$/.test(n)) {
      if (!context) return null;
      const L = n.length;
      list = L === 16 ? ["canadapost"] : L === 12 ? ["fedex", "purolator"] : L === 15 ? ["fedex"] : L === 10 ? ["dhl"] : L >= 20 && L <= 22 ? ["usps", "fedex"] : [];
    } else if (context) list = [];
    else return null;
    return { type: "parcel", n, list: Array.from(new Set(named.concat(list, ["any"]))) };
  }

  // Colour: "#a3c4ff", "rgb(163, 196, 255)", "hsl(219, 100%, 82%)", "hex a3c4ff", "color picker".
  const hex2 = (v) => Math.round(v).toString(16).padStart(2, "0");
  const toHex = (rgb) => "#" + rgb.map(hex2).join("");
  function hslToRgb(h, s, l) {
    s /= 100; l /= 100;
    const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
    return [0, 8, 4].map((n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))));
  }
  function rgbToHsl(rgb) {
    const [r, g, b] = rgb.map((v) => v / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    let h = 0, s = 0;
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1));
      h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h = Math.round(h * 60); if (h < 0) h += 360;
    }
    return [h, Math.round(s * 100), Math.round(l * 100)];
  }
  function colour(t) {
    if (/^(colou?r picker|pick a colou?r|hex colou?r picker)$/.test(t)) return { type: "colour", rgb: [163, 196, 255], picker: true };
    let rgb = null, token = "", m;
    if ((m = t.match(/#([0-9a-f]{6}|[0-9a-f]{3})\b/))) token = m[0];
    else if (/\b(hex|colou?r)\b/.test(t) && (m = t.match(/\b([0-9a-f]{6})\b/)) && /\d/.test(m[1])) token = m[0];
    if (token) { const h = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1]; rgb = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); }
    else if ((m = t.match(/rgba?\s*\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})[^)]*\)?/))) { token = m[0]; rgb = [m[1], m[2], m[3]].map(Number); }
    else if ((m = t.match(/hsla?\s*\(\s*(\d{1,3}(?:\.\d+)?)(?:deg)?\s*[, ]\s*(\d{1,3}(?:\.\d+)?)%\s*[, ]\s*(\d{1,3}(?:\.\d+)?)%[^)]*\)?/))) { token = m[0]; rgb = hslToRgb(+m[1], +m[2], +m[3]); }
    if (!rgb || rgb.some((v) => v > 255)) return null;
    const left = t.replace(token, " ").replace(/\b(hex|colou?r|code|to|in|rgb|hsl|convert|value|what|is|the|of)\b/g, "").replace(/[\s?]+/g, "");
    return left ? null : { type: "colour", rgb };
  }

  // Coin, dice, random numbers.
  function random(t) {
    if (/^((flip|toss)( a)? coin|coin (flip|toss)|heads or tails|heads tails|(flip|toss)( a)? coin heads or tails)$/.test(t)) return { type: "random", kind: "coin" };
    if (/^(roll (a |an |one )?(die|dice|d6)|dice roll|roll dice)$/.test(t)) return { type: "random", kind: "dice", n: 1, sides: 6 };
    // "roll d20", "roll 2d6", "3d6"; a bare "d3" is left alone (it's also a code library)
    let m = t.match(/^roll (\d{1,2})? ?d(\d{1,3})$/) || t.match(/^(\d{1,2})d(\d{1,3})$/) || t.match(/^roll (\d{1,2}) (?:dice|die)$/);
    if (m) { const n = Math.min(+(m[1] || 1), 20), sides = +(m[2] || 6); if (n >= 1 && sides >= 2) return { type: "random", kind: "dice", n, sides }; }
    m = t.match(/^(?:(?:generate|get|give me) )?(?:a )?(?:random number(?: generator)?|random integer|rng|number generator|pick a (?:random )?number)(?: (?:between|from))? ?(-?\d+)?(?: ?(?:and|to|-|,) ?(-?\d+))?$/);
    if (m) { let lo = m[1] != null ? +m[1] : 1, hi = m[2] != null ? +m[2] : (m[1] != null ? +m[1] : 10); if (m[1] != null && m[2] == null) lo = 1; if (lo > hi) [lo, hi] = [hi, lo]; return { type: "random", kind: "number", lo, hi }; }
    return null;
  }

  // Speed test: "speed test", "internet speed test", "test my wifi", "how fast is my internet".
  function speedTest(t) {
    const ok = /^((internet|wifi|wi-fi|network|broadband|connection|bandwidth|download|upload|net) )?speed ?test( online)?$/.test(t) ||
      /^(run (a )?)?speedtest$|^(test|check|measure) (my )?(internet|wifi|wi-fi|connection|network|bandwidth|download speed|upload speed)( speed)?$/.test(t) ||
      /^(how fast is|what is|whats|what's) my (internet|wifi|wi-fi|connection|network)( speed)?\??$|^(my )?(internet|wifi|wi-fi|connection) speed$/.test(t);
    return ok ? { type: "speed" } : null;
  }

  // Timer: "5 minute timer", "timer 1h30m", "set a timer for 10 minutes", "timer 1:30", "pomodoro".
  // Plain "timer" or "stopwatch" is Startpage's own widget, so it's left to Startpage.
  function timer(t) {
    if (/^pomodoro( timer)?$/.test(t)) return { type: "timer", ms: 25 * 60e3, label: "Pomodoro" };
    if (!/\b(timer|countdown|count down)\b/.test(t)) return null;
    const core = t.replace(/(\d+) and (a )?half\b/g, "$1.5")       // "2 and a half minutes" → "2.5 minutes"
      .replace(/\b(set|start|a|an|the|for|timer|countdown|count down|please|of|me)\b/g, " ").trim();
    let ms = 0, m;
    if ((m = core.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/))) ms = m[3] != null ? ((+m[1] * 60 + +m[2]) * 60 + +m[3]) * 1e3 : (+m[1] * 60 + +m[2]) * 1e3;
    else if (/^\d+(\.\d+)?$/.test(core)) ms = parseFloat(core) * 60e3;
    else {
      const re = /(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)(?![a-z])/g;
      let rest = core, unit = 0;
      while ((m = re.exec(core))) { const u = m[2][0]; unit = u === "h" ? 3600e3 : u === "s" ? 1e3 : 60e3; ms += parseFloat(m[1]) * unit; rest = rest.replace(m[0], " "); }
      if (/\bhalf\b/.test(rest) && ms) ms += unit / 2;               // "2 hours and a half": half of the last unit
      if (rest.replace(/\b(and|a|half)\b/g, "").trim()) return null;
    }
    return ms > 0 && ms <= 24 * 3600e3 ? { type: "timer", ms, label: "" } : null;
  }

  // Units, all on the page: "5 km in miles", "180 lb to kg", "350 f to c", "6 ft 2 in to cm", "100 kmh in mph".
  const UNITS = {
    length: { m: [1, "metres"], mm: [0.001, "millimetres"], cm: [0.01, "centimetres"], km: [1000, "kilometres"], in: [0.0254, "inches"], ft: [0.3048, "feet"], yd: [0.9144, "yards"], mi: [1609.344, "miles"], nmi: [1852, "nautical miles"] },
    weight: { kg: [1, "kilograms"], g: [0.001, "grams"], mg: [1e-6, "milligrams"], t: [1000, "tonnes"], oz: [0.028349523125, "ounces"], lb: [0.45359237, "pounds"], st: [6.35029318, "stone"] },
    volume: { l: [1, "litres"], ml: [0.001, "millilitres"], tsp: [0.00492892159375, "teaspoons (US)"], tbsp: [0.01478676478125, "tablespoons (US)"], "fl oz": [0.0295735295625, "fluid ounces (US)"], cup: [0.2365882365, "cups (US)"], pt: [0.473176473, "pints (US)"], qt: [0.946352946, "quarts (US)"], gal: [3.785411784, "gallons (US)"] },
    speed: { "km/h": [1, "kilometres per hour"], mph: [1.609344, "miles per hour"], "m/s": [3.6, "metres per second"], kn: [1.852, "knots"] },
    temperature: { "°C": [0, "Celsius"], "°F": [0, "Fahrenheit"], K: [0, "kelvin"] },
  };
  const UNIT_WORDS = {};
  for (const [unit, names] of Object.entries({
    m: "m|meter|meters|metre|metres", mm: "mm|millimeter|millimeters|millimetre|millimetres", cm: "cm|centimeter|centimeters|centimetre|centimetres",
    km: "km|kms|kilometer|kilometers|kilometre|kilometres", in: "in|inch|inches|\"", ft: "ft|foot|feet|'", yd: "yd|yds|yard|yards", mi: "mi|mile|miles", nmi: "nmi|nautical mile|nautical miles",
    kg: "kg|kgs|kilo|kilos|kilogram|kilograms", g: "g|gram|grams", mg: "mg|milligram|milligrams", t: "tonne|tonnes|metric ton|metric tons", oz: "oz|ounce|ounces",
    lb: "lb|lbs|pound|pounds", st: "st|stone|stones", l: "l|liter|liters|litre|litres|ltr", ml: "ml|milliliter|milliliters|millilitre|millilitres", tsp: "tsp|teaspoon|teaspoons",
    tbsp: "tbsp|tablespoon|tablespoons", "fl oz": "fl oz|floz|fluid ounce|fluid ounces", cup: "cup|cups", pt: "pt|pint|pints", qt: "qt|quart|quarts", gal: "gal|gallon|gallons",
    "km/h": "km/h|kmh|kph|km per hour|kilometers per hour|kilometres per hour", mph: "mph|miles per hour", "m/s": "m/s|meters per second|metres per second", kn: "kn|kt|knot|knots",
    "°C": "c|°c|celsius|centigrade|degc|degrees celsius|degrees c", "°F": "f|°f|fahrenheit|degf|degrees fahrenheit|degrees f", K: "kelvin|kelvins",
  })) for (const w of names.split("|")) UNIT_WORDS[w] = unit;
  const kindOf = (u) => Object.keys(UNITS).find((k) => u in UNITS[k]);
  function unitOf(w) { w = String(w || "").trim().replace(/^degrees? /, "degrees ").replace(/\.$/, ""); return UNIT_WORDS[w] || UNIT_WORDS[w.replace(/^degrees /, "")] || null; }
  function convertUnits(v, from, to) {
    const kind = kindOf(from);
    if (kind !== "temperature") return (v * UNITS[kind][from][0]) / UNITS[kind][to][0];
    const k = from === "°C" ? v + 273.15 : from === "°F" ? (v - 32) * 5 / 9 + 273.15 : v;
    return to === "°C" ? k - 273.15 : to === "°F" ? (k - 273.15) * 9 / 5 + 32 : k;
  }
  function units(t) {
    // "1,000" and "12,500,000" are thousands; "1,5" is one and a half
    const m = t.replace(/(\d)\s*°\s*([cf])\b/g, "$1 °$2").replace(/\b(\d{1,3}(?:,\d{3})+)(?![\d,])/g, (x) => x.replace(/,/g, "")).match(/^(?:convert )?(-?\d+(?:[.,]\d+)?)\s*([a-z°'"/ ]+?)(?:\s+(\d+(?:\.\d+)?)\s*(?:in|inch|inches|"))?\s+(?:to|in|into|as|=)\s+([a-z°'"/ ]+?)\??$/);
    if (!m) return null;
    const from = unitOf(m[2]), to = unitOf(m[4]);
    if (!from || !to || from === to || kindOf(from) !== kindOf(to)) return null;
    let v = parseFloat(m[1].replace(",", "."));
    if (m[3] != null) { if (from !== "ft") return null; v += parseFloat(m[3]) / 12; }      // "6 ft 2 in"
    return isFinite(v) ? { type: "units", v, from, to } : null;
  }

  // Currency, only for what Startpage's own converter doesn't answer ("100 euros", "50 quid in dollars").
  const CURRENCIES = { AUD: "Australian dollar", BRL: "Brazilian real", CAD: "Canadian dollar", CHF: "Swiss franc", CNY: "Chinese yuan", CZK: "Czech koruna", DKK: "Danish krone",
    EUR: "Euro", GBP: "British pound", HKD: "Hong Kong dollar", HUF: "Hungarian forint", IDR: "Indonesian rupiah", ILS: "Israeli shekel", INR: "Indian rupee", ISK: "Icelandic króna",
    JPY: "Japanese yen", KRW: "South Korean won", MXN: "Mexican peso", MYR: "Malaysian ringgit", NOK: "Norwegian krone", NZD: "New Zealand dollar", PHP: "Philippine peso",
    PLN: "Polish złoty", RON: "Romanian leu", SEK: "Swedish krona", SGD: "Singapore dollar", THB: "Thai baht", TRY: "Turkish lira", USD: "US dollar", ZAR: "South African rand" };
  const CUR_WORDS = { "us dollar": "USD", "us dollars": "USD", "american dollars": "USD", dollar: "USD", dollars: "USD", bucks: "USD", "$": "USD", "us$": "USD",
    "canadian dollar": "CAD", "canadian dollars": "CAD", "c$": "CAD", loonie: "CAD", loonies: "CAD", euro: "EUR", euros: "EUR", "€": "EUR", pound: "GBP", pounds: "GBP", quid: "GBP",
    sterling: "GBP", "£": "GBP", yen: "JPY", "¥": "JPY", yuan: "CNY", rmb: "CNY", renminbi: "CNY", rupee: "INR", rupees: "INR", "₹": "INR", won: "KRW", franc: "CHF", francs: "CHF",
    "swiss franc": "CHF", "swiss francs": "CHF", peso: "MXN", pesos: "MXN", "mexican pesos": "MXN", "australian dollar": "AUD", "australian dollars": "AUD", "aussie dollars": "AUD",
    "new zealand dollar": "NZD", "new zealand dollars": "NZD", "hong kong dollar": "HKD", "hong kong dollars": "HKD", "singapore dollar": "SGD", "singapore dollars": "SGD",
    real: "BRL", reais: "BRL", krona: "SEK", kronor: "SEK", "danish krone": "DKK", krone: "NOK", kroner: "NOK", zloty: "PLN", baht: "THB", lira: "TRY", rand: "ZAR", shekel: "ILS",
    shekels: "ILS", ringgit: "MYR", rupiah: "IDR", forint: "HUF", koruna: "CZK", leu: "RON", lei: "RON", "philippine peso": "PHP", "philippine pesos": "PHP" };
  const curOf = (w) => { w = (w || "").trim(); return !w ? null : CURRENCIES[w.toUpperCase()] ? w.toUpperCase() : CUR_WORDS[w] || null; };
  function currency(t) {
    const m = t.match(/^(?:convert )?([$€£¥₹])?\s*(\d[\d,]*(?:\.\d+)?)\s*([$€£¥₹])?\s*([a-z$ ]{0,24}?)\s*(?:(?:to|in|into|=)\s+([a-z$€£¥₹ ]{1,24}))?$/);
    if (!m) return null;
    const from = curOf(m[1] || m[3] || m[4]);
    if (!from) return null;
    const amount = parseFloat(m[2].replace(/,/g, ""));
    let to = m[5] ? curOf(m[5]) : null;
    if (m[5] && !to) return null;
    const home = settings().home || localCurrency();
    if (!to) to = home === from ? (from === "USD" ? "EUR" : "USD") : home;
    return amount > 0 ? { type: "currency", amount, from, to } : null;
  }

  // Translation: Startpage's own translator only opens for searches that start with "translate". Other ways of asking
  // ("good morning in french", "en to fr good morning", "how do you say thanks in spanish", "parle francais english")
  // are sent to it as "translate <words> to <language>": straight away when the search is clear, otherwise as a button.
  const LANGS = { english: "English", french: "French", francais: "French", "français": "French", spanish: "Spanish", espanol: "Spanish", "español": "Spanish",
    german: "German", deutsch: "German", italian: "Italian", italiano: "Italian", portuguese: "Portuguese", portugues: "Portuguese", "português": "Portuguese",
    dutch: "Dutch", russian: "Russian", chinese: "Chinese", mandarin: "Chinese", cantonese: "Cantonese", japanese: "Japanese", korean: "Korean", arabic: "Arabic",
    hindi: "Hindi", turkish: "Turkish", polish: "Polish", swedish: "Swedish", norwegian: "Norwegian", danish: "Danish", finnish: "Finnish", greek: "Greek",
    hebrew: "Hebrew", ukrainian: "Ukrainian", czech: "Czech", hungarian: "Hungarian", romanian: "Romanian", vietnamese: "Vietnamese", thai: "Thai",
    indonesian: "Indonesian", malay: "Malay", tagalog: "Tagalog", filipino: "Filipino", persian: "Persian", farsi: "Persian", urdu: "Urdu", bengali: "Bengali",
    punjabi: "Punjabi", tamil: "Tamil", swahili: "Swahili", latin: "Latin", irish: "Irish", welsh: "Welsh", croatian: "Croatian", serbian: "Serbian",
    bulgarian: "Bulgarian", slovak: "Slovak", slovenian: "Slovenian", catalan: "Catalan", icelandic: "Icelandic" };
  const CODES = { en: "English", fr: "French", es: "Spanish", de: "German", it: "Italian", pt: "Portuguese", nl: "Dutch", ru: "Russian", zh: "Chinese",
    ja: "Japanese", ko: "Korean", ar: "Arabic", hi: "Hindi", tr: "Turkish", pl: "Polish", sv: "Swedish", uk: "Ukrainian", el: "Greek" };
  const LANG_RE = "(" + Object.keys(LANGS).sort((a, b) => b.length - a.length).join("|") + ")";
  // searches about a language rather than words to translate ("learn spanish", "movies in french", "french fries")
  const NOT_WORDS = new Set(("learn learning speak speaking lesson lessons course courses class classes book books movie movies film films show shows music song " +
    "songs news radio tv channel channels keyboard grammar dictionary alphabet numbers words phrases test exam app apps school schools food cuisine recipe " +
    "recipes culture people language languages translator translation version subtitles subtitle dub dubbed teacher tutor jobs job names history fries toast " +
    "bulldog press horn revolution literature restaurant restaurants").split(" "));
  function translation(raw) {
    const q = raw.replace(/\s+/g, " ").trim().replace(/[?!.]+$/, "");
    if (!SP || /^translat(e|or|ion)\b/i.test(q)) return null;              // Startpage's own box takes these
    const lang = (w) => LANGS[w.toLowerCase()] || null;
    const words = (x) => x.toLowerCase().split(" ");
    const plain = (x) => !words(x).some((w) => NOT_WORDS.has(w)) && !lang(x);
    const hit = (text, to, sure) => ({ type: "translate", text: text.trim(), to, sure });
    let m;
    // "english to french", "english to french good morning", "from english into french: good morning"
    if ((m = new RegExp("^(?:from )?" + LANG_RE + " (?:to|into|->|→) " + LANG_RE + "(?:[: ]+(.+))?$", "i").exec(q))) return hit(m[3] || "", lang(m[2]), !!m[3]);
    // "en to fr good morning", "en-fr good morning"
    if ((m = /^([a-z]{2}) ?(?:to|->|→|-|\/) ?([a-z]{2})[: ]+(.+)$/i.exec(q)) && CODES[m[1].toLowerCase()] && CODES[m[2].toLowerCase()]) return hit(m[3], CODES[m[2].toLowerCase()], true);
    // "how do you say thank you in spanish", "what is gracias in english", "what does merci mean in english"
    if ((m = new RegExp("^(?:how (?:do (?:you|i)|to|would (?:you|i)|can i) say|what (?:is|does|do)) (.+?)(?: mean)? in " + LANG_RE + "$", "i").exec(q))) return hit(m[1], lang(m[2]), true);
    // "good morning in french": clear when short; a button when a bit longer
    if ((m = new RegExp("^(.+?) in " + LANG_RE + "$", "i").exec(q)) && plain(m[1])) {
      const n = words(m[1]).length;
      if (n <= 6) return hit(m[1], lang(m[2]), n <= 4);
    }
    // "parle francais english": words, then the language to put them in (always a button: it could be a normal search)
    if ((m = new RegExp("^(.+?) " + LANG_RE + "$", "i").exec(q)) && plain(m[1]) && words(m[1]).length <= 6) return hit(m[1], lang(m[2]), false);
    return null;
  }
  // Sends the search to Startpage's translator through Startpage's own search form, so your search settings (POST)
  // still apply. Remembered per tab, so going Back to this page never sends you forward again.
  const navType = () => { try { return performance.getEntriesByType("navigation")[0].type; } catch (e) { return ""; } };
  const trKey = (q) => "sp-quick-translate:" + q;
  function canAutoTranslate(q) {
    if (navType() === "back_forward") return false;
    try { return !sessionStorage.getItem(trKey(q)); } catch (e) { return true; }
  }
  function toTranslator(hit, q) {
    const box = $("#q"), form = $("#search");
    if (!box || !form) return false;
    try { sessionStorage.setItem(trKey(q), "1"); } catch (e) { /* storage blocked */ }
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(box, hit.text ? "translate " + hit.text + " to " + hit.to : "translate");
    box.dispatchEvent(new Event("input", { bubbles: true }));
    if (form.requestSubmit) form.requestSubmit(); else form.submit();
    return true;
  }

  // The words the cards listen for, to fix misspelt ones (see "typos in keywords"): the detectors' own words, the
  // currency words and the language names.
  let quickVocab = null;
  const vocab = () => quickVocab || (quickVocab = new Set((/*VOCAB*/"timer countdown pomodoro minute minutes hour hours second seconds flip toss coin heads tails roll dice random number generator integer between pick speed test speedtest internet wifi network broadband connection bandwidth download upload measure check fast track tracking trace parcel package shipment delivery purolator fedex usps canada post colour color picker convert translate translation meter meters metre metres kilometer kilometers kilometre kilometres centimeter centimeters millimeter millimeters inch inches feet foot yard yards mile miles kilogram kilograms gram grams ounce ounces pound pounds stone liter liters litre litres milliliter milliliters gallon gallons quart quarts pint pints teaspoon teaspoons tablespoon tablespoons celsius fahrenheit kelvin knots"/*/VOCAB*/ +
    " " + Object.keys(CUR_WORDS).join(" ") + " " + Object.keys(LANGS).join(" ")).split(/\s+/).filter((w) => /^[a-z]{3,}$/.test(w))));
  function detect(raw) {
    const t = raw.toLowerCase().replace(/\s+/g, " ").trim(), s = settings();
    if (!t || t.split(" ").length > 9) return null;
    const find = (r, x) => parcel(r, x) || colour(x) || random(x) || speedTest(x) || timer(x) || units(x) || currency(x) || translation(r);
    let hit = find(raw, t);
    if (!hit) { const f = fixWords(t, vocab()); if (f && (hit = find(f, f))) hit.fixed = f; }    // a misspelt keyword
    if (!hit) return null;
    const on = { parcel: s.parcel, colour: s.colour, random: s.random, timer: s.timer, units: s.units, currency: s.currency, speed: s.speed, translate: s.translate }[hit.type];
    if (!on) return null;
    if ((hit.type === "timer" || hit.type === "currency" || hit.type === "units") && startpageAnswered()) return null;
    return hit;
  }

  // ---------------------------------------------------------------- UI
  const CSS = `
:host { all: initial; display: block; margin: 0 0 18px; color: inherit; color-scheme: light;
  --acc: var(--sp-accent, #3f51c8); --mut: var(--sp-muted, #5f6368); --onacc: var(--sp-bg, #ffffff); --up: #1b7f5e; }
:host([data-dark]) { color-scheme: dark; --acc: var(--sp-accent, #8ab4f8); --mut: var(--sp-muted, #9aa0a6); --onacc: var(--sp-bg, #202124); --up: #4fd1a5; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
.card { font: 14px/1.45 var(--sp-font, "Segoe UI", system-ui, sans-serif); color: var(--sp-ink, inherit); border: 1px solid var(--sp-line-strong, rgba(127,127,127,.28)); border-radius: 16px; background: var(--sp-surface, rgba(127,127,127,.05)); overflow: hidden; font-variant-numeric: tabular-nums; }
.head { display: flex; align-items: center; gap: 10px; padding: 12px 12px 4px 16px; }
.head .ic { width: 18px; height: 18px; color: var(--acc); flex: none; }
.head h2 { margin: 0; font-size: 14px; font-weight: 600; flex: 1; min-width: 0; }
.head h2 .fix { font-weight: 400; color: var(--mut); overflow-wrap: anywhere; }
.sug { font-size: 17px; margin: 2px 0 12px; overflow-wrap: anywhere; }
.icon { all: unset; cursor: pointer; width: 28px; height: 28px; border-radius: 999px; display: inline-grid; place-items: center; color: var(--sp-ink-2, inherit); flex: none; }
.icon:hover, .icon[aria-expanded="true"] { background: var(--sp-surface-2, rgba(127,127,127,.14)); color: var(--sp-ink, inherit); }
.icon svg { width: 16px; height: 16px; }
.body { padding: 6px 16px 16px; }
.muted { color: var(--mut); font-size: 12.5px; }
.big { font-size: 34px; font-weight: 600; line-height: 1.15; letter-spacing: -.01em; }
.row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.b { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; padding: 6px 14px; border-radius: 999px; font: 600 13px var(--sp-font, sans-serif); color: var(--sp-ink, inherit); border: 1px solid var(--sp-line-strong, rgba(127,127,127,.3)); text-decoration: none; }
.b:hover { border-color: var(--acc); }
.b.pri { background: var(--acc); border-color: var(--acc); color: var(--onacc); }
.b svg { width: 14px; height: 14px; }
.icon:focus-visible, .b:focus-visible, input:focus-visible, select:focus-visible, .opts button:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }
input[type=number], input[type=text], select { font: 15px var(--sp-font, sans-serif); color: var(--sp-ink, inherit); background: var(--sp-field, transparent); border: 1px solid var(--sp-line-strong, rgba(127,127,127,.3)); border-radius: 10px; padding: 7px 10px; min-width: 0; }
select option { background: var(--sp-surface, Canvas); color: var(--sp-ink, CanvasText); }
/* timer */
.clock { font-size: 44px; font-weight: 600; letter-spacing: -.02em; line-height: 1.1; }
.track { height: 4px; border-radius: 4px; background: var(--sp-surface-2, rgba(127,127,127,.15)); overflow: hidden; margin: 10px 0 8px; }
.track i { display: block; height: 100%; width: 0; background: var(--acc); transition: width .25s linear; }
.card.done .clock, .card.done .track i { color: #ff5c5c; background-color: #ff5c5c; }
.card.done .clock { background: none; }
.tsub { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
/* parcel */
.num { font: 600 17px var(--sp-mono, Consolas, monospace); letter-spacing: .03em; word-break: break-all; margin-bottom: 4px; }
/* colour */
.cgrid { display: grid; grid-template-columns: 96px minmax(0, 1fr); gap: 16px; align-items: start; }
.sw { width: 96px; height: 96px; border-radius: 14px; box-shadow: inset 0 0 0 1px rgba(127,127,127,.35); display: grid; place-items: center; font: 600 22px var(--sp-font, sans-serif); position: relative; overflow: hidden; }
.sw input { position: absolute; inset: 0; opacity: 0; cursor: pointer; width: 100%; height: 100%; border: 0; padding: 0; }
.vals { display: grid; gap: 6px; }
.val { display: grid; grid-template-columns: 36px minmax(0, 1fr) auto; gap: 8px; align-items: center; }
.val b { font: 600 11px var(--sp-font, sans-serif); letter-spacing: .06em; color: var(--mut); }
.val code { font: 14px var(--sp-mono, Consolas, monospace); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@container (max-width: 400px) { .cgrid { grid-template-columns: 72px minmax(0, 1fr); gap: 12px; } .sw { width: 72px; height: 72px; font-size: 18px; } .val code { font-size: 12.5px; white-space: normal; overflow-wrap: anywhere; } }
/* random */
.coin { width: 72px; height: 72px; border-radius: 50%; display: grid; place-items: center; font: 700 28px var(--sp-font, sans-serif); color: #1a1406; background: radial-gradient(circle at 35% 30%, #ffe9a8, #e0a92e 70%); box-shadow: inset 0 0 0 3px rgba(0,0,0,.12); }
.coin.flip { animation: flip .5s ease-out; }
@keyframes flip { from { transform: rotateY(0) scale(.85); } to { transform: rotateY(720deg) scale(1); } }
.dice { display: flex; flex-wrap: wrap; gap: 8px; }
.die { min-width: 52px; height: 52px; padding: 0 8px; border-radius: 12px; display: grid; place-items: center; font: 600 24px var(--sp-font, sans-serif); background: var(--sp-surface-2, rgba(127,127,127,.15)); box-shadow: inset 0 0 0 1px var(--sp-line-strong, rgba(127,127,127,.25)); }
.die.pip { font-size: 40px; line-height: 1; }
.rgrid { display: flex; gap: 18px; align-items: center; flex-wrap: wrap; margin-bottom: 12px; }
.range { display: flex; gap: 8px; align-items: center; }
.range input { width: 92px; }
/* currency */
.conv { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px 8px; align-items: center; margin: 12px 0 8px; max-width: 460px; }
.side { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr); gap: 6px; }
.side input { width: 100%; }
.conv .swap { grid-row: 1 / span 2; grid-column: 2; }
/* speed test */
.sgrid { display: grid; grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); gap: 12px 18px; margin: 4px 0 12px; }
.stat b { display: block; font: 600 11px var(--sp-font, sans-serif); letter-spacing: .06em; text-transform: uppercase; color: var(--mut); }
.stat .v { font-size: 30px; font-weight: 600; line-height: 1.2; letter-spacing: -.01em; }
.stat .u { font-size: 13px; font-weight: 400; color: var(--sp-ink-2, inherit); margin-left: 4px; }
.stat.small .v { font-size: 20px; }
.stat.now .v { color: var(--acc); }
.sline { margin-bottom: 12px; }
.sbox { display: grid; grid-template-columns: 230px minmax(0, 1fr); gap: 8px 22px; align-items: center; margin-bottom: 8px; }
.sbox .sgrid { grid-template-columns: repeat(2, minmax(110px, max-content)); gap: 14px 44px; margin: 0; }
.gauge { position: relative; width: 230px; }
.gauge svg { display: block; width: 100%; height: auto; overflow: visible; }
.gtrack, .gfill { fill: none; stroke-width: 12; stroke-linecap: round; }
.gtrack { stroke: var(--sp-surface-2, rgba(127,127,127,.18)); }
.gfill { stroke: var(--gc, var(--acc)); transition: stroke-dasharray .3s ease-out; }
.gtick { font: 600 9.5px var(--sp-font, sans-serif); fill: var(--mut); text-anchor: middle; dominant-baseline: middle; }
.needle { stroke: var(--sp-ink, currentColor); stroke-width: 3; stroke-linecap: round; transform-origin: 100px 100px; transition: transform .3s ease-out; }
.hub { fill: var(--sp-ink, currentColor); }
.gread { position: absolute; left: 0; right: 0; bottom: 2px; text-align: center; line-height: 1.15; }
.gread .gv { font-size: 26px; font-weight: 600; letter-spacing: -.01em; }
.gread .gu { font-size: 12px; color: var(--sp-ink-2, inherit); margin-left: 3px; }
.gread .gl { display: block; font: 600 11px var(--sp-font, sans-serif); letter-spacing: .06em; text-transform: uppercase; color: var(--gc, var(--mut)); }
.gauge.up { --gc: var(--up); }
.stat.now.upv .v { color: var(--up); }
.nogauge .gauge { display: none; }
.nogauge .sbox { grid-template-columns: minmax(0, 1fr); }
.nogauge .sbox .sgrid { grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); margin: 4px 0 12px; }
@container (max-width: 520px) { .sbox { grid-template-columns: minmax(0, 1fr); justify-items: center; } .sbox .sgrid { width: 100%; } }
/* options */
.opts { display: grid; gap: 9px; padding: 10px 16px 12px; border-top: 1px solid var(--sp-line, rgba(127,127,127,.2)); border-bottom: 1px solid var(--sp-line, rgba(127,127,127,.2)); font-size: 13px; color: var(--sp-ink-2, inherit); }
.opts label, .opts .orow { display: flex; align-items: center; justify-content: space-between; gap: 14px; }
.opts input[type=checkbox] { appearance: none; -webkit-appearance: none; flex: none; width: 36px; height: 20px; margin: 0; border-radius: 999px; position: relative; cursor: pointer; background: var(--sp-line-strong, rgba(127,127,127,.4)); transition: background .15s; }
.opts input[type=checkbox]::after { content: ""; position: absolute; top: 3px; left: 3px; width: 14px; height: 14px; border-radius: 50%; background: var(--sp-ink, #fff); transition: transform .15s; }
.opts input[type=checkbox]:checked { background: var(--acc); }
.opts input[type=checkbox]:checked::after { transform: translateX(16px); background: var(--sp-bg, #fff); }
.opts select { font-size: 13px; padding: 4px 8px; }
.opts .off { font-size: 12px; color: var(--mut); }
@media (prefers-reduced-motion: reduce) { .coin.flip { animation: none; } .track i { transition: none; } }
`;
  const ICON = {
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    timer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2h5M12 2v3"/></svg>',
    parcel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/></svg>',
    colour: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.9 1.2-1.8l-.4-.9c-.5-1 .2-2.3 1.4-2.3H17a4 4 0 0 0 4-4c0-5-4-9-9-9Z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10.5" cy="7" r="1.2"/><circle cx="15" cy="7.5" r="1.2"/></svg>',
    random: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><circle cx="8.5" cy="8.5" r="1.2" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/></svg>',
    units: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="8" width="19" height="8" rx="1.5"/><path d="M6.5 8v3M10.5 8v4M14.5 8v3M18.5 8v4"/></svg>',
    currency: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 7h11l-3-3M17 17H6l3 3"/></svg>',
    translate: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h10M8 3v2M5 5c.6 3.4 2.8 6.2 6 7.6M11 5c-.5 3.6-2.6 6.6-7 8.6"/><path d="m12 21 4.5-10 4.5 10M13.6 17.5h5.8"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>',
    suggest: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8"/><path d="M8 10.5h5"/></svg>',
    speed: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 18a9 9 0 1 1 15 0"/><path d="m12 13 4-5"/><circle cx="12" cy="13" r="1.4" fill="currentColor"/></svg>',
    swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/></svg>',
  };

  // Above the web results: before Startpage's list, or at the top of SearXNG's (its results page is a grid)
  function resultsSlot() {
    if (SP) { const l = $(".w-gl"); return l && l.parentNode ? [l.parentNode, l] : null; }
    const u = $("#urls"); return u ? [u, u.firstChild] : null;
  }
  // SearXNG without the Blackout theme: line the box up with the text of the results (they have their own padding)
  // (a search that found nothing: with the edge of SearXNG's "no results" box instead)
  function alignToResults(el) {
    const u = document.querySelector("#urls");
    if (SP || !el || !u) return;
    const r = document.querySelector("#urls > .result, #urls > [class*='template_group_'] > .result");
    const box = r || Array.from(u.children).find((c) => !/^(sp-|spt-)/.test(c.id || "") && c.getClientRects().length);
    const cs = box ? getComputedStyle(box) : null;
    const x = !box ? 8 : Math.max(0, Math.round(box.getBoundingClientRect().left - u.getBoundingClientRect().left + (r ? parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth) : 0)));
    el.style.marginLeft = el.style.marginRight = x + "px";
  }
  let host = null, root = null, current = null, optsOpen = false;
  function mount() {
    if (host && host.isConnected) return true;
    if (!resultsSlot()) return false;
    host = document.createElement("div"); host.id = "sp-quick-widget";
    // light or dark page, for the colours used when no theme sets them (the same test as the other scripts)
    // (body, then html, then any full-page wrapper; nothing painted means the browser canvas, dark only if the page asks)
    const dark = (() => { const rgb = (e) => (getComputedStyle(e).backgroundColor.match(/[\d.]+/g) || []).map(Number); for (const e of [document.body, document.documentElement, ...document.elementsFromPoint(innerWidth / 2, innerHeight - 2).reverse()]) { const c = rgb(e); if (c.length >= 3 && c[3] !== 0) return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] < 128; } const cs = getComputedStyle(document.documentElement).colorScheme || ""; return /dark/.test(cs) && (!/light/.test(cs) || matchMedia("(prefers-color-scheme: dark)").matches); })();
    if (dark) host.setAttribute("data-dark", "");
    root = host.attachShadow({ mode: "closed" });
    root.innerHTML = "<style>" + CSS + '</style><section class="card" style="container-type: inline-size"></section>';
    place();
    if (!SP) window.addEventListener("resize", () => alignToResults(host));
    new MutationObserver(() => { if (host && !host.isConnected) requestAnimationFrame(place); }).observe(document.documentElement, { childList: true, subtree: true });
    return true;
  }
  function place() {
    if (!host || host.isConnected) return;
    const ai = document.getElementById("sp-instant-answer");                // sit above the Instant Answer
    if (ai && ai.isConnected) { ai.parentNode.insertBefore(host, ai); alignToResults(host); return; }
    const at = resultsSlot();
    if (at) { at[0].insertBefore(host, at[1]); alignToResults(host); }
  }
  const card = () => root.querySelector(".card");
  let cleanup = null;
  function remove() { if (cleanup) { cleanup(); cleanup = null; } if (host) { host.remove(); host = null; } }

  const TITLES = { timer: "Timer", parcel: "Track a parcel", colour: "Colour", currency: "Currency", random: "Random", speed: "Internet speed", units: "Units", suggest: "Did you mean", translate: "Translate" };
  function shell(hit, title) {
    if (cleanup) { cleanup(); cleanup = null; }
    card().classList.remove("done");
    card().setAttribute("aria-label", title);
    card().innerHTML =
      '<div class="head">' + ICON[hit.type].replace("<svg", '<svg class="ic"') + "<h2></h2>" +
      '<button class="icon gear" type="button" title="Quick answer options" aria-label="Quick answer options" aria-expanded="false">' + ICON.gear + "</button>" +
      '<button class="icon x" type="button" title="Hide for this search" aria-label="Hide for this search">' + ICON.close + "</button></div>" +
      '<div class="opts" role="group" aria-label="Quick answer options" hidden></div><div class="body"></div>';
    root.querySelector("h2").textContent = title;
    if (hit.fixed) { const n = document.createElement("span"); n.className = "fix"; n.textContent = " · for “" + hit.fixed + "”"; root.querySelector("h2").append(n); }
    root.querySelector(".x").addEventListener("click", remove);
    wireOptions();
    return root.querySelector(".body");
  }
  function wireOptions() {
    const btn = root.querySelector(".gear"), box = root.querySelector(".opts"), s = settings();
    box.innerHTML = [["timer", "Timer (“5 minute timer”)"], ["sound", "Alarm sound when a timer ends"], ["parcel", "Parcel tracking buttons"], ["colour", "Colour preview"],
      ["random", "Coin flip, dice, random number"], ["currency", "Currency (when " + SITE + " has no converter)"], ["units", "Units (“5 km in miles”, “350 f to c”)"],
      ["speed", "Internet speed test (runs only when you click Start)"], ["gauge", "…with a speedometer"],
      ["suggest", "“Did you mean” when a search finds almost nothing"]].concat(SP ? [
      ["translate", "Translation searches → Startpage's translator"], ["translateAuto", "…straight away when the search is clear (otherwise a button)"]] : []).map(([k, l]) =>
      '<label><span>' + l + '</span><input type="checkbox" data-opt="' + k + '"' + (s[k] ? " checked" : "") + "></label>").join("") +
      '<div class="orow"><span>Your currency (for “100 euros”)</span><select data-opt="home" aria-label="Your currency">' +
      Object.keys(CURRENCIES).map((c) => '<option value="' + c + '"' + (c === (s.home || localCurrency()) ? " selected" : "") + ">" + c + " · " + esc(CURRENCIES[c]) + "</option>").join("") + "</select></div>" +
      '<div class="orow off"><span>Turn back on later: Violentmonkey icon → Quick answers on/off</span><button type="button" class="b offbtn">Turn quick answers off</button></div>';
    const show = (open) => { optsOpen = open; box.hidden = !open; btn.setAttribute("aria-expanded", String(open)); };
    show(optsOpen);
    btn.addEventListener("click", () => show(box.hidden));
    box.querySelectorAll("[data-opt]").forEach((el) => el.addEventListener("change", () => {
      const st = settings(); st[el.dataset.opt] = el.type === "checkbox" ? el.checked : el.value; saveSettings(st);
      if (el.dataset.opt === "gauge") card().classList.toggle("nogauge", !el.checked);   // at once, even mid-test
      else if (el.dataset.opt !== "sound") start(true);                  // re-read the search with the new options
    }));
    box.querySelector(".offbtn").addEventListener("click", () => { const st = settings(); st.enabled = false; saveSettings(st); optsOpen = false; remove(); });
  }
  const copyBtn = (text, label) => '<button class="icon cp" type="button" data-copy="' + esc(text) + '" title="Copy ' + esc(label) + '" aria-label="Copy ' + esc(label) + '">' + ICON.copy + "</button>";
  function wireCopy(scope) {
    scope.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", () => {
      navigator.clipboard.writeText(b.dataset.copy).then(() => { b.title = "Copied"; }).catch(() => {});
    }));
  }
  const rnd = (n) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };   // fair: crypto, not Math.random

  // ---------------------------------------------------------------- cards
  function showParcel(hit) {
    const body = shell(hit, "Track a parcel");
    body.innerHTML = '<div class="num"></div>' +
      (hit.amazon ? '<p class="muted">This is an Amazon tracking ID. Amazon only shows it inside your account: Your Orders → Track package.</p>'
        : '<p class="muted" style="margin:0 0 10px">' + (hit.list.length > 1 ? "Opens the carrier's own tracking page. Nothing is sent until you click." : "") + "</p>" +
          '<div class="row">' + hit.list.map((k, i) => '<a class="b' + (i === 0 ? " pri" : "") + '" rel="noreferrer" href="' + esc(CARRIERS[k][1](encodeURIComponent(hit.n))) + '">' + esc(CARRIERS[k][0]) + "</a>").join("") +
          copyBtn(hit.n, "tracking number") + "</div>");
    body.querySelector(".num").textContent = hit.n;
    wireCopy(body);
  }

  function showColour(hit) {
    const body = shell(hit, hit.picker ? "Colour picker" : "Colour");
    body.innerHTML = '<div class="cgrid"><label class="sw" title="Pick another colour">Aa<input type="color" aria-label="Pick another colour"></label><div class="vals">' +
      ["HEX", "RGB", "HSL"].map((k) => '<div class="val"><b>' + k + '</b><code data-k="' + k + '"></code>' + copyBtn("", k) + "</div>").join("") +
      '<span class="muted tip"></span></div></div>';
    body.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", () => navigator.clipboard.writeText(b.dataset.copy).then(() => { b.title = "Copied"; }).catch(() => {})));
    // Updated in place, so the colour picker stays open while you drag.
    const paint = (rgb) => {
      const hex = toHex(rgb), hsl = rgbToHsl(rgb), lum = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
      const vals = { HEX: hex, RGB: "rgb(" + rgb.join(", ") + ")", HSL: "hsl(" + hsl[0] + ", " + hsl[1] + "%, " + hsl[2] + "%)" };
      const sw = body.querySelector(".sw"); sw.style.background = hex; sw.style.color = lum > 0.55 ? "#111" : "#fff";
      const input = body.querySelector("input[type=color]"); if (input.value !== hex) input.value = hex;
      body.querySelectorAll(".val").forEach((row) => { const k = row.querySelector("code").dataset.k; row.querySelector("code").textContent = vals[k]; row.querySelector("[data-copy]").dataset.copy = vals[k]; });
      body.querySelector(".tip").textContent = "Text on it reads best in " + (lum > 0.55 ? "black" : "white") + ". Click the swatch to pick another colour.";
    };
    body.querySelector("input[type=color]").addEventListener("input", (e) => { const h = e.target.value; paint([1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))); });
    paint(hit.rgb);
  }

  const PIPS = ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
  function showRandom(hit) {
    const body = shell(hit, hit.kind === "coin" ? "Coin flip" : hit.kind === "dice" ? (hit.n > 1 ? hit.n + " dice" : "Dice") + (hit.sides !== 6 ? " · d" + hit.sides : "") : "Random number");
    if (hit.kind === "coin") {
      const go = () => { const heads = rnd(2) === 0; body.innerHTML = '<div class="rgrid"><div class="coin flip" aria-hidden="true">' + (heads ? "H" : "T") + '</div><div class="big">' + (heads ? "Heads" : "Tails") + '</div></div><div class="row"><button class="b pri again" type="button">Flip again</button></div>'; body.querySelector(".again").addEventListener("click", go); };
      go();
    } else if (hit.kind === "dice") {
      const go = () => {
        const rolls = Array.from({ length: hit.n }, () => rnd(hit.sides) + 1), sum = rolls.reduce((a, b) => a + b, 0);
        body.innerHTML = '<div class="rgrid"><div class="dice">' + rolls.map((r) => hit.sides === 6 ? '<span class="die pip" title="' + r + '">' + PIPS[r - 1] + "</span>" : '<span class="die">' + r + "</span>").join("") + "</div>" +
          (hit.n > 1 ? '<div><div class="muted">Total</div><div class="big">' + sum + "</div></div>" : "") + '</div><div class="row"><button class="b pri again" type="button">Roll again</button></div>';
        body.querySelector(".again").addEventListener("click", go);
      };
      go();
    } else {
      const go = (lo, hi) => {
        const v = lo + rnd(hi - lo + 1);
        body.innerHTML = '<div class="rgrid"><div class="big">' + v + '</div></div><div class="row"><div class="range"><input type="number" aria-label="Lowest" value="' + lo + '"><span class="muted">to</span><input type="number" aria-label="Highest" value="' + hi + '"></div><button class="b pri again" type="button">Generate</button></div>';
        body.querySelector(".again").addEventListener("click", () => { let [a, b] = Array.from(body.querySelectorAll("input")).map((i) => Math.round(+i.value)); if (!isFinite(a) || !isFinite(b)) return; if (a > b) [a, b] = [b, a]; go(a, b); });
      };
      go(hit.lo, hit.hi);
    }
  }

  // Timer: starts right away, like Google. The alarm needs one click on the page first (browsers block sound
  // on pages you haven't touched); the card says so when that's still needed.
  let audio = null;
  function primeAudio() { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === "suspended") audio.resume(); } catch (e) { audio = null; } }
  function beep() {
    if (!audio || audio.state !== "running") return;
    const t0 = audio.currentTime + 0.05;
    [0, 0.18, 0.36].forEach((d) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = "sine"; o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.3, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.15);
      o.connect(g); g.connect(audio.destination); o.start(t0 + d); o.stop(t0 + d + 0.16);
    });
  }
  const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0"); };
  function showTimer(hit) {
    const body = shell(hit, hit.label || "Timer");
    const st = { total: hit.ms, endAt: Date.now() + hit.ms, left: hit.ms, paused: false, done: false };
    const title0 = document.title;
    body.innerHTML = '<div class="clock" role="timer"></div><div class="track"><i></i></div><div class="tsub"><span class="muted ends"></span><span class="muted snd" hidden>Click anywhere on the page once so the alarm can sound.</span></div>' +
      '<div class="row"><button class="b pri pause" type="button">Pause</button><button class="b plus" type="button">+1 min</button><button class="b reset" type="button">Reset</button></div>';
    const q = (c) => body.querySelector(c);
    let ring = 0, flash = 0;
    const stopAlarm = () => { clearInterval(ring); clearInterval(flash); ring = flash = 0; document.title = title0; card().classList.remove("done"); };
    const tick = () => {
      const now = Date.now(), left = st.paused || st.done ? st.left : st.endAt - now;
      if (!st.done && !st.paused && left <= 0) return finish();
      q(".clock").textContent = fmt(left);
      q(".track i").style.width = (100 * (1 - left / st.total)).toFixed(2) + "%";
      q(".ends").textContent = st.done ? "Time's up" : st.paused ? "Paused" : "Ends at " + new Date(st.endAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      q(".snd").hidden = !(settings().sound && !st.done && (!audio || audio.state !== "running"));
      if (!st.done) document.title = fmt(left) + " · " + (hit.label || "Timer");
    };
    const finish = () => {
      st.done = true; st.left = 0; card().classList.add("done");
      q(".pause").textContent = "Stop alarm";
      tick();
      if (settings().sound) { let n = 0; beep(); ring = setInterval(() => { beep(); if (++n >= 19) clearInterval(ring); }, 1500); }
      let on = false; flash = setInterval(() => { document.title = (on = !on) ? "Time's up!" : title0; }, 800);
    };
    q(".pause").addEventListener("click", () => {
      if (st.done) { stopAlarm(); q(".pause").textContent = "Done"; q(".pause").disabled = true; return; }
      if (!st.paused) { st.left = st.endAt - Date.now(); st.paused = true; q(".pause").textContent = "Resume"; }
      else { st.endAt = Date.now() + st.left; st.paused = false; q(".pause").textContent = "Pause"; }
      tick();
    });
    q(".plus").addEventListener("click", () => {
      if (st.done) { stopAlarm(); st.done = false; st.total = 60e3; st.endAt = Date.now() + 60e3; q(".pause").textContent = "Pause"; q(".pause").disabled = false; }
      else if (st.paused) { st.left += 60e3; st.total += 60e3; } else { st.endAt += 60e3; st.total += 60e3; }
      tick();
    });
    q(".reset").addEventListener("click", () => { stopAlarm(); Object.assign(st, { total: hit.ms, endAt: Date.now() + hit.ms, left: hit.ms, paused: false, done: false }); q(".pause").textContent = "Pause"; q(".pause").disabled = false; tick(); });
    const onGesture = () => { primeAudio(); tick(); };
    document.addEventListener("pointerdown", onGesture, true); document.addEventListener("keydown", onGesture, true);
    const iv = setInterval(tick, 250);
    primeAudio(); tick();
    cleanup = () => { clearInterval(iv); stopAlarm(); document.removeEventListener("pointerdown", onGesture, true); document.removeEventListener("keydown", onGesture, true); };
  }

  // Speed test: Cloudflare's speed test service, the one behind speed.cloudflare.com. Latency from small requests,
  // then download and upload with growing sizes until one transfer takes over a second, then a few more of that size;
  // the result is the 90th percentile of those transfers, as Cloudflare's own page reports it. At most about 15 s per
  // direction, roughly 60 MB down and 30 MB up on a fast line. Starts only when you click.
  const SPEED = "https://speed.cloudflare.com/";
  const mbps = (bytes, ms) => (bytes * 8) / (ms / 1000) / 1e6;
  const pct = (list, p) => { const a = list.slice().sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : 0; };
  const fmtMbps = (v) => (v >= 99.95 ? Math.round(v) : v >= 10 ? v.toFixed(1) : v.toFixed(2));
  function xfer(up, bytes, onProgress, keep) {
    return new Promise((resolve, reject) => {
      const t0 = performance.now();
      keep.req = GM_xmlhttpRequest({
        method: up ? "POST" : "GET", url: SPEED + (up ? "__up" : "__down?bytes=" + bytes), anonymous: true, timeout: 30000,
        data: up ? new Blob([new Uint8Array(bytes)]) : undefined, headers: up ? { "Content-Type": "application/octet-stream" } : {},
        responseType: up ? undefined : "arraybuffer",
        onprogress: (e) => { if (!up && onProgress && e && e.loaded) onProgress(e.loaded, performance.now() - t0); },
        // live upload progress where the add-on reports it (Violentmonkey does); otherwise the last finished transfer shows
        upload: { onprogress: (e) => { if (up && onProgress && e && e.loaded) onProgress(e.loaded, performance.now() - t0); } },
        onload: (r) => {
          if (r.status >= 400) return reject(new Error("HTTP " + r.status));
          const colo = /^cf-ray:\s*\S+-([A-Z]{3})\s*$/im.exec(r.responseHeaders || "");
          resolve({ ms: performance.now() - t0, colo: colo ? colo[1] : "" });
        },
        onerror: () => reject(new Error("offline")), ontimeout: () => reject(new Error("slow")), onabort: () => reject(new Error("stopped")),
      });
    });
  }
  async function speedRun(st, paint) {
    const keep = st.keep;
    // latency: the fastest of a few empty requests is the connection, the spread between them the jitter
    const pings = [];
    for (let i = 0; i < 8 && !st.stop; i++) { const r = await xfer(false, 0, null, keep); pings.push(r.ms); st.colo = st.colo || r.colo; }
    st.ping = pct(pings, 0.5);
    st.jitter = pings.length > 1 ? pings.slice(1).reduce((n, v, i) => n + Math.abs(v - pings[i]), 0) / (pings.length - 1) : 0;
    paint();
    for (const up of [false, true]) {
      const sizes = up ? [1e5, 1e6, 5e6, 1e7, 2e7] : [1e5, 1e6, 1e7, 2.5e7, 5e7];
      const samples = [], t0 = performance.now();
      let i = 0, atSize = 0;
      st.phase = up ? "up" : "down";
      while (!st.stop && performance.now() - t0 < 15000) {
        const size = sizes[i];
        const r = await xfer(up, size, (loaded, ms) => { if (ms > 200) { st.now = mbps(loaded, ms); paint(); } }, keep);
        if (r.ms > 150) samples.push(mbps(size, r.ms));
        st[st.phase] = pct(samples.length ? samples : [mbps(size, r.ms)], 0.9); st.now = 0; paint();
        if (r.ms < 1000 && i < sizes.length - 1) { i++; continue; }        // too quick to measure well: go bigger
        if (++atSize >= 4) break;
      }
    }
    st.phase = "done";
  }
  function showSpeed(hit) {
    const body = shell(hit, TITLES.speed);
    const intro = '<p class="muted sline">Measures your connection with Cloudflare’s speed test (speed.cloudflare.com). Nothing is sent until you click Start. ' +
      "A test moves up to about 80 MB on a fast line, so mind a metered connection.</p>";
    let st = null;
    const stat = (k, label, v, unit, small) => '<div class="stat' + (small ? " small" : "") + (st.phase === k && !st.err ? " now" + (k === "up" ? " upv" : "") : "") + '"><b>' + label + '</b><span class="v">' + v + '</span><span class="u">' + unit + "</span></div>";
    // Speedometer: 0 to 1000 Mbps on a log scale over a 240° arc; the needle follows the live speed.
    const G_MAX = 1000, gFrac = (v) => Math.max(0, Math.min(1, Math.log10(1 + v) / Math.log10(1 + G_MAX)));
    const gPoint = (f, r) => { const a = (150 + 240 * f) * Math.PI / 180; return [100 + r * Math.cos(a), 100 + r * Math.sin(a)]; };
    const GAUGE = '<div class="gauge"><svg viewBox="0 0 200 170" role="img" aria-label="Speedometer"><path class="gtrack" pathLength="100" d="M30.72 140 A80 80 0 1 1 169.28 140"/>' +
      '<path class="gfill" pathLength="100" d="M30.72 140 A80 80 0 1 1 169.28 140" stroke-dasharray="0 100"/>' +
      [0, 5, 10, 50, 100, 250, 500, 1000].map((v) => { const [x, y] = gPoint(gFrac(v), 58); return '<text class="gtick" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '">' + (v >= 1000 ? "1G" : v) + "</text>"; }).join("") +
      '<line class="needle" x1="100" y1="100" x2="168" y2="100"/><circle class="hub" cx="100" cy="100" r="5"/></svg>' +
      '<div class="gread"><span class="gv">0</span><span class="gu">Mbps</span><span class="gl">Ready</span></div></div>';
    const paintGauge = () => {
      const g = body.querySelector(".gauge"); if (!g) return;
      const k = st.phase === "up" ? "up" : st.phase === "done" || st.err ? (st.up != null ? "up" : "down") : "down";
      const running = !st.err && (st.phase === "down" || st.phase === "up");
      const v = running ? (st.now || st[st.phase] || 0) : st.phase === "done" ? st[k] || 0 : 0, f = gFrac(v);   // done: rests on the result shown
      g.classList.toggle("up", st.phase === "up" || (st.phase === "done" && k === "up"));
      g.querySelector(".gfill").setAttribute("stroke-dasharray", (f * 100).toFixed(2) + " 100");
      g.querySelector(".needle").style.transform = "rotate(" + (150 + 240 * f).toFixed(1) + "deg)";
      g.querySelector(".gv").textContent = running ? fmtMbps(v) : st.phase === "ping" && !st.err ? "…" : st[k] != null ? fmtMbps(st[k]) : "–";
      g.querySelector(".gl").textContent = st.err ? "Stopped" : { ping: "Latency", down: "Download", up: "Upload" }[st.phase] || "Done";
    };
    const paint = () => {
      const live = (k) => (st.phase === k && st.now ? fmtMbps(st.now) : st[k] != null ? fmtMbps(st[k]) : "–");
      body.querySelector(".sgrid").innerHTML = stat("down", "Download", live("down"), "Mbps") + stat("up", "Upload", live("up"), "Mbps") +
        stat("ping", "Latency", st.ping != null ? Math.round(st.ping) : "–", "ms", true) + stat("jitter", "Jitter", st.jitter != null ? Math.round(st.jitter) : "–", "ms", true);
      paintGauge();
      body.querySelector(".state").textContent = st.err ? "The test stopped: " + st.err + "." : { ping: "Measuring latency…", down: "Testing download…", up: "Testing upload…",
        done: "Done" + (st.colo ? " · Cloudflare server " + st.colo : "") + " · " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) }[st.phase] || "";
    };
    const idle = () => {
      body.innerHTML = intro + '<div class="row"><button class="b pri go" type="button">' + ICON.speed + "Start test</button></div>";
      body.querySelector(".go").addEventListener("click", start);
    };
    const start = () => {
      st = { phase: "ping", now: 0, keep: {}, stop: false };
      card().classList.toggle("nogauge", !settings().gauge);
      body.innerHTML = '<div class="sbox">' + GAUGE + '<div class="sgrid"></div></div><p class="muted sline state" role="status"></p><div class="row"><button class="b pri act" type="button">Stop</button></div>';
      const act = body.querySelector(".act"), me = st;
      act.addEventListener("click", () => { if (me.phase === "done" || me.err) start(); else { me.stop = true; try { me.keep.req && me.keep.req.abort(); } catch (e) { /* gone */ } } });
      paint();
      speedRun(me, paint).catch((e) => { me.err = e.message === "stopped" || me.stop ? "you stopped it" : e.message === "offline" ? "Cloudflare's speed test couldn't be reached" : e.message; })
        .finally(() => { if (me.stop && !me.err) me.err = "you stopped it"; if (st === me) { paint(); act.textContent = "Run again"; } });
    };
    idle();
    cleanup = () => { if (st) { st.stop = true; try { st.keep.req && st.keep.req.abort(); } catch (e) { /* gone */ } } };
  }

  // Currency: one request for all of the day's rates (base EUR), cached 6 hours inside Violentmonkey.
  function rates() {
    const c = GM_getValue("rates", null);
    if (c && Date.now() - c.at < 6 * 3600e3) return Promise.resolve(c);
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: "GET", url: "https://api.frankfurter.dev/v1/latest", anonymous: true, timeout: 10000, headers: { Accept: "application/json" },
        onload: (r) => { try { const j = JSON.parse(r.responseText); if (!j.rates) throw new Error("bad"); const v = { at: Date.now(), date: j.date, rates: Object.assign({ EUR: 1 }, j.rates) }; GM_setValue("rates", v); resolve(v); } catch (e) { reject(e); } },
        onerror: () => reject(new Error("offline")), ontimeout: () => reject(new Error("offline")),
      });
    });
  }
  const money = (v) => { try { return Number.isInteger(v) ? v.toLocaleString() : v.toLocaleString(undefined, { maximumFractionDigits: v >= 100 ? 2 : v >= 1 ? 4 : 6, minimumFractionDigits: v >= 100 ? 2 : 0 }); } catch (e) { return String(v); } };
  const num = (v) => { const a = Math.abs(v); try { return v.toLocaleString(undefined, { maximumFractionDigits: a >= 1000 ? 1 : a >= 100 ? 2 : a >= 1 ? 3 : 5 }); } catch (e) { return String(v); } };
  function showUnits(hit) {
    const body = shell(hit, TITLES.units), kind = kindOf(hit.from);
    const opts = (sel) => Object.entries(UNITS[kind]).map(([u, [, name]]) => '<option value="' + esc(u) + '"' + (u === sel ? " selected" : "") + ">" + esc(u) + " · " + esc(name) + "</option>").join("");
    body.innerHTML = '<div class="muted line1"></div><div class="big line2" aria-live="polite"></div><div class="muted line3"></div>' +
      '<div class="conv"><div class="side"><input type="number" class="a1" aria-label="Amount" step="any"><select class="c1" aria-label="From">' + opts(hit.from) + "</select></div>" +
      '<button class="icon swap" type="button" title="Swap" aria-label="Swap units">' + ICON.swap + "</button>" +
      '<div class="side"><input type="number" class="a2" aria-label="Converted amount" step="any"><select class="c2" aria-label="To">' + opts(hit.to) + "</select></div></div>";
    const q = (c) => body.querySelector(c);
    const paint = (side) => {
      const f = q(".c1").value, t = q(".c2").value;
      if (side === 2) { const b = parseFloat(q(".a2").value); if (isFinite(b)) q(".a1").value = +convertUnits(b, t, f).toPrecision(10); }
      const a = parseFloat(q(".a1").value), r = isFinite(a) ? convertUnits(a, f, t) : NaN;
      if (side !== 2) q(".a2").value = isFinite(r) ? +r.toPrecision(10) : "";
      q(".line1").textContent = isFinite(a) ? num(a) + " " + UNITS[kind][f][1] + " equals" : "";
      q(".line2").textContent = isFinite(r) ? num(r) + " " + t : "–";
      // feet: also in feet and inches
      q(".line3").textContent = t === "ft" && isFinite(r) && r > 0 ? Math.floor(r) + " ft " + num(Math.round((r - Math.floor(r)) * 12 * 10) / 10) + " in" : "";
    };
    q(".a1").value = +hit.v.toPrecision(10);
    q(".a1").addEventListener("input", () => paint(1)); q(".a2").addEventListener("input", () => paint(2));
    q(".c1").addEventListener("change", () => paint(1)); q(".c2").addEventListener("change", () => paint(1));
    q(".swap").addEventListener("click", () => { const x = q(".c1").value; q(".c1").value = q(".c2").value; q(".c2").value = x; paint(1); });
    paint(1);
  }
  function showCurrency(hit) {
    const body = shell(hit, "Currency");
    body.innerHTML = '<p class="muted">Loading today’s rates…</p>';
    rates().then((R) => {
      const opts = (sel) => Object.keys(CURRENCIES).map((c) => '<option value="' + c + '"' + (c === sel ? " selected" : "") + ">" + c + " · " + esc(CURRENCIES[c]) + "</option>").join("");
      body.innerHTML = '<div class="muted line1"></div><div class="big line2"></div>' +
        '<div class="conv"><div class="side"><input type="number" class="a1" aria-label="Amount" step="any"><select class="c1" aria-label="From">' + opts(hit.from) + "</select></div>" +
        '<button class="icon swap" type="button" title="Swap" aria-label="Swap currencies">' + ICON.swap + "</button>" +
        '<div class="side"><input type="number" class="a2" aria-label="Converted amount" step="any"><select class="c2" aria-label="To">' + opts(hit.to) + "</select></div></div>" +
        '<div class="muted foot"></div>';
      const q = (c) => body.querySelector(c), rate = (a, b) => R.rates[b] / R.rates[a];
      const paint = (from) => {
        const c1 = q(".c1").value, c2 = q(".c2").value, r = rate(c1, c2);
        if (from === 2) q(".a1").value = +(+q(".a2").value / r).toFixed(4); else q(".a2").value = +(+q(".a1").value * r).toFixed(4);
        const a1 = +q(".a1").value, a2 = +q(".a2").value;
        q(".line1").textContent = money(a1) + " " + CURRENCIES[c1] + " equals";
        q(".line2").textContent = money(a2) + " " + CURRENCIES[c2];
        q(".foot").textContent = "1 " + c1 + " = " + money(r) + " " + c2 + " · European Central Bank rate, " + new Date(R.date + "T12:00:00Z").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) + " · Data: Frankfurter";
      };
      q(".a1").value = hit.amount;
      q(".a1").addEventListener("input", () => paint(1)); q(".a2").addEventListener("input", () => paint(2));
      q(".c1").addEventListener("change", () => paint(1)); q(".c2").addEventListener("change", () => paint(1));
      q(".swap").addEventListener("click", () => { const a = q(".c1").value; q(".c1").value = q(".c2").value; q(".c2").value = a; paint(1); });
      paint(1);
    }).catch(() => { body.innerHTML = '<p class="muted">Couldn’t load exchange rates right now. Try again in a minute.</p>'; });
  }

  function showTranslate(hit) {
    const body = shell(hit, TITLES.translate), q = getQuery();
    body.innerHTML = hit.text
      ? "<p>Translate <b>“" + esc(hit.text) + "”</b> to " + esc(hit.to) + " with Startpage’s translator?</p><div class=\"row\"><button class=\"b pri\" type=\"button\">Translate</button></div>"
      : "<p>Startpage’s translator opens for searches that start with “translate”.</p><div class=\"row\"><button class=\"b pri\" type=\"button\">Open the translator</button></div>";
    body.querySelector("button").addEventListener("click", () => toTranslator(hit, q));
  }

  // ---------------------------------------------------------------- start
  function start(again) {
    const s = settings();
    if (!s.enabled) { remove(); return; }
    if (getCategory() !== "web") return;
    const hit = detect(getQuery());
    if (!hit) { if (again) remove(); suggestSoon(); return; }
    if (!again && hit.type === "translate" && hit.sure && !hit.fixed && s.translateAuto && canAutoTranslate(getQuery()) && toTranslator(hit, getQuery())) return;
    if (!mount()) return;
    current = hit;
    ({ parcel: showParcel, colour: showColour, random: showRandom, timer: showTimer, currency: showCurrency, units: showUnits, speed: showSpeed, suggest: showSuggest, translate: showTranslate })[hit.type](hit);
    // Startpage draws its own converter/timer a moment after the page loads; if one turns up, this card goes.
    if (hit.type === "timer" || hit.type === "currency") [600, 1500, 3500].forEach((ms) => setTimeout(() => { if (current === hit && startpageAnswered()) { current = null; remove(); } }, ms));
  }

  // ---------------------------------------------------------------- "Did you mean" for searches that find almost nothing
  // Only when the page has fewer than 3 results and the search engine shows no correction of its own. The spelling
  // comes from the engine's own suggestions (the search already went there): Startpage's, or the SearXNG instance's
  // autocomplete (the service picked in its preferences; none when it's off). Else from the keyword fixer.
  const resultCount = () => document.querySelectorAll(SP ? ".w-gl > .result:not(.h)" : "#urls .result").length;
  const ownCorrection = () => !!document.querySelector(SP ? ".ss-gl-result" : "#corrections");
  function suggestions(q) {
    const form = $("#search");
    let url;   // (a page whose address isn't a web address, like the demo's frame, gets no suggestions rather than an error)
    try { url = SP ? new URL("/suggestions?format=opensearch", location.href) : new URL(((form && form.getAttribute("action")) || "search").replace(/search\/?$/, "autocompleter"), location.href); }
    catch (e) { return Promise.resolve([]); }
    url.searchParams.set("q", q);
    return fetch(url.href, { credentials: "same-origin", headers: SP ? { Accept: "application/json" } : { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" } })
      .then((r) => (r.ok ? r.json() : [])).then((j) => (Array.isArray(j) && Array.isArray(j[1]) ? j[1] : Array.isArray(j) ? j : (j && j.suggestions) || []).map((x) => String(x && (x.text || x.phrase || x.value) || x)))
      .catch(() => []);
  }
  // The suggestion that is a spelling of the search: close to it, but not the same
  function closest(q, list) {
    const a = q.toLowerCase().replace(/\s+/g, " ").trim();
    let best = "", score = 0.34;
    for (const s of list) {
      const b = String(s).toLowerCase().replace(/\s+/g, " ").trim();
      if (!b || b === a) continue;
      const max = Math.ceil(Math.max(a.length, b.length) * score), d = editDistance(a, b, max), r = d / Math.max(a.length, b.length);
      if (d <= max && r < score) { score = r; best = b; }
    }
    return best;
  }
  function suggestSoon() {
    const st = settings(), q = getQuery();
    if (!st.enabled || !st.suggest || !q || q.length < 4 || resultCount() >= 3 || ownCorrection()) return;
    suggestions(q).then((list) => {
      const best = closest(q, list) || fixWords(q.toLowerCase().replace(/\s+/g, " ").trim(), vocab()) || "";
      if (!best || current || getQuery() !== q || !mount()) return;
      current = { type: "suggest", text: best, q };
      showSuggest(current);
    });
  }
  function showSuggest(hit) {
    const body = shell(hit, TITLES.suggest);
    body.innerHTML = '<p class="sug">Did you mean <b></b>?</p><div class="row"><button class="b pri" type="button">Search for it</button></div>' +
      '<p class="muted" style="margin:10px 0 0">Almost nothing was found for “<span></span>”.</p>';
    body.querySelector(".sug b").textContent = hit.text;
    body.querySelector(".muted span").textContent = hit.q;
    body.querySelector("button").addEventListener("click", () => searchFor(hit.text));
  }
  // A new search through the page's own search form, so your search settings still apply
  function searchFor(text) {
    const box = $("#q"), form = $("#search");
    if (!box || !form) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(box, text);
    box.dispatchEvent(new Event("input", { bubbles: true }));
    if (form.requestSubmit) form.requestSubmit(); else form.submit();
  }

  // A clear translation search goes to Startpage's translator straight away, without waiting for the results to finish.
  (function translateEarly() {
    const st = settings(), q = getQuery();
    if (!st.enabled || !st.translate || !st.translateAuto || !q || getCategory() !== "web") return;
    const hit = detect(q);
    if (hit && hit.type === "translate" && hit.sure && !hit.fixed && canAutoTranslate(q)) toTranslator(hit, q);
  })();

  GM_registerMenuCommand("Quick answers on/off", () => { const s = settings(); s.enabled = !s.enabled; saveSettings(s); if (s.enabled) start(true); else remove(); });
  let tries = 0;
  // (a search that found nothing has an empty list: no need to wait for results that won't come)
  const wait = () => { if ($(SP ? ".w-gl .result" : "#urls .result") || $(SP ? ".w-gl" : "#urls") || tries++ > 40) start(false); else setTimeout(wait, 100); };
  if (document.readyState === "complete") setTimeout(wait, 50);
  else window.addEventListener("load", () => setTimeout(wait, 50), { once: true });
})();
