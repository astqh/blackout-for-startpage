// Unit checks for Quick answers' parsers (timer, units, colour, random, parcel, currency) and Tweaks' cleanUrl,
// taken straight from the scripts' source and run in node.
const { src, reporter } = require("./lib");
const { check, done } = reporter();
const s = src("scripts/quick.user.js");
const from = (start, end) => { const i = s.indexOf(start); if (i < 0) throw new Error("not found: " + start); return s.slice(i, s.indexOf(end, i)); };
const Q = new Function(
  "const settings = () => ({ home: 'CAD' }), localCurrency = () => 'CAD', REGION_ = () => 'CA';\n" +
  from("  const CARRIERS = {", "  // Coin, dice, random numbers.") + from("  function random(t) {", "  // Speed test:") +
  from("  function timer(t) {", "  // Translation:") + "\nreturn { parcel, colour, random, timer, units, convertUnits, currency };")();
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// timer
for (const [q, ms] of [["5 minute timer", 300e3], ["timer 1h30m", 5400e3], ["set a timer for 10 minutes", 600e3], ["timer 1:30", 90e3], ["pomodoro", 1500e3],
  ["10 sec timer", 10e3], ["timer 90", 5400e3], ["2 and a half minute timer", 150e3], ["2 hours and a half timer", 9000e3], ["1 hour and a half timer", 5400e3], ["timer 1 minute and a half", 90e3], ["timer", null], ["egg timer recipes", null], ["25 hour timer", null]])
  check("timer(" + q + ")", ((Q.timer(q) || {}).ms || null) === ms, JSON.stringify(Q.timer(q)));
// units
const U = (q) => { const r = Q.units(q); return r && [Math.round(Q.convertUnits(r.v, r.from, r.to) * 1000) / 1000, r.to]; };
for (const [q, want] of [["5 km in miles", [3.107, "mi"]], ["180 lb to kg", [81.647, "kg"]], ["-40 c to f", [-40, "°F"]], ["6 ft 2 in to cm", [187.96, "cm"]],
  ["1,5 km in m", [1500, "m"]], ["1,000 km in miles", [621.371, "mi"]], ["12,500 ft to m", [3810, "m"]], ["1,000,000 g to kg", [1000, "kg"]],
  ["2.5 cups in ml", [591.471, "ml"]], ["5 km", null], ["5 kg to miles", null]])
  check("units(" + q + ") → " + JSON.stringify(want), eq(U(q), want), JSON.stringify(U(q)));
// colour
for (const [q, rgb] of [["#a3c4ff", [163, 196, 255]], ["#fff", [255, 255, 255]], ["rgb(163, 196, 255)", [163, 196, 255]], ["hsl(0, 100%, 50%)", [255, 0, 0]],
  ["hex a3c4ff", [163, 196, 255]], ["rgb(300, 0, 0)", null], ["#a3c4ff shoes", null], ["facade", null]])
  check("colour(" + q + ")", eq((Q.colour(q) || {}).rgb || null, rgb), JSON.stringify(Q.colour(q)));
// random
for (const [q, want] of [["flip a coin", "coin"], ["roll 2d6", "dice:2:6"], ["roll d20", "dice:1:20"], ["d3", null], ["random number between 1 and 100", "number:1:100"], ["random number 50", "number:1:50"]]) {
  const r = Q.random(q); const got = r ? [r.kind, r.n || r.lo, r.sides || r.hi].filter((x) => x != null).join(":") : null;
  check("random(" + q + ")", got === want, got);
}
// parcel
for (const [q, carrier] of [["1Z999AA10123456784", "ups"], ["track 123456789012", "fedex"], ["RR123456789CA", "canadapost"], ["123456789012", null], ["TBA123456789012", "amazon"]]) {
  const r = Q.parcel(q, q.toLowerCase()); const got = r ? (r.amazon ? "amazon" : r.list[0]) : null;
  check("parcel(" + q + ")", got === carrier, JSON.stringify(r));
}
// currency
for (const [q, want] of [["100 euros", [100, "EUR", "CAD"]], ["50 quid in dollars", [50, "GBP", "USD"]], ["1,000 yen", [1000, "JPY", "CAD"]], ["$20", [20, "USD", "CAD"]], ["100 cad", [100, "CAD", "USD"]], ["100 apples", null]]) {
  const r = Q.currency(q); check("currency(" + q + ")", eq(r && [r.amount, r.from, r.to], want), JSON.stringify(r));
}
// clean links (Tweaks)
const t = src("scripts/tweaks.user.js");
const C = new Function(t.slice(t.indexOf("  const TRACKING = "), t.indexOf("  function cleanLinks()")) + "\nreturn cleanUrl;")();
for (const [u, want] of [["https://a.com/p?utm_source=x&id=7&fbclid=y", "https://a.com/p?id=7"], ["https://a.com/p?id=7", "https://a.com/p?id=7"],
  ["https://a.com/?utm_medium=e", "https://a.com/"], ["https://a.com/p?q=%E0%A4%A&gclid=1", "https://a.com/p?q=%E0%A4%A"], ["not a url", "not a url"]])
  check("cleanUrl(" + u + ")", C(u) === want, C(u));
done();
