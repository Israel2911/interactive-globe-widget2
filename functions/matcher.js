// REAL Engine guided matcher. No AI model: transparent rules over the REAL Engine data
// (functions/knowledge/*.json, copied from public/insights/data at deploy) and GEA's partner list.
// Used by the guided advisor (/api/advisor/match) and the MCP connector (/api/mcp).

const fs = require("fs");
const path = require("path");

let K = null;
function knowledge() {
  if (K) return K;
  const dir = path.join(__dirname, "knowledge");
  K = {};
  try {
    for (const f of fs.readdirSync(dir)) {
      if (f.endsWith(".json")) { try { K[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); } catch (e) { /* skip */ } }
    }
  } catch (e) { /* none */ }
  return K;
}

// Facts restated as numbers so they can be compared. Each line mirrors the sourced text in
// study_work.json / guided.json ("after" and "during" fields).
const WORK = {
  Canada:           { postMonths: 36, open: true,  term: "24 h/week off campus" },
  "United Kingdom": { postMonths: 18, open: true,  term: "20 h/week (degree level)" },
  Germany:          { postMonths: 18, open: true,  term: "140 full days a year" },
  "United States":  { postMonths: 12, open: false, term: "on campus 20 h/week" },
  Malaysia:         { postMonths: 12, open: false, term: "semester breaks only" },
  Singapore:        { postMonths: 12, open: false, term: "16 h/week" },
  Thailand:         { postMonths: 12, open: false, term: "none" },
  Vietnam:          { postMonths: 0,  open: false, term: "no set rules yet" },
  Indonesia:        { postMonths: 0,  open: false, term: "none" },
  Philippines:      { postMonths: 0,  open: false, term: "none" },
};
const REGION = {
  Canada: "Americas", "United States": "Americas", "United Kingdom": "Europe", Germany: "Europe",
  Malaysia: "Southeast Asia", Singapore: "Southeast Asia", Thailand: "Southeast Asia",
  Vietnam: "Southeast Asia", Indonesia: "Southeast Asia", Philippines: "Southeast Asia",
};
// "Closer to home": destinations in or next to the student's region.
const NEAR = {
  "Southeast Asia": ["Southeast Asia"],
  "South Asia": ["Southeast Asia"],
  "East Asia": ["Southeast Asia"],
  "Middle East": ["Southeast Asia", "Europe"],
  Africa: ["Europe", "Southeast Asia"],
  Europe: ["Europe"],
  Americas: ["Americas"],
};
// Partner list keys -> destination names.
const PARTNER_KEY = { Canada: "Canada", UK: "United Kingdom", USA: "United States", Europe: "Germany", Malaysia: "Malaysia", Thailand: "Thailand", Singapore: "Singapore" };

const BUDGET_MAX = { lt10: 10000, "10to20": 20000, "20to35": 35000, "35plus": Infinity };
const IELTS = { none: 0, lt5_5: 5.0, "6": 6.0, "7": 7.0 };
const LEVELS = ["foundation", "bachelor", "master", "exchange"];
const FIELDS = ["business", "creative", "tech", "health", "any"];
const GOALS = ["work", "cost", "close", "short"];

const toUSD = (amount, cur, fx) => (amount == null ? null : Math.round(amount * ((fx && fx[cur]) || 1)));

function destinations() {
  const k = knowledge();
  const g = k.guided || {};
  const fx = (g.fx && g.fx.toUSD) || {};
  const living = Object.fromEntries((g.living || []).map(l => [l.country, l]));
  const base = (k.study_work || []).map(c => ({
    country: c.country, region: REGION[c.country], route: c.route, opportunity: c.opportunity,
    during: c.during, after: c.after, plan: c.plan || [], sources: c.sources || [], checked: (g.checked || ""),
  }));
  const extra = (g.extraCountries || []).map(c => ({
    country: c.country, region: REGION[c.country], route: "Full degree", opportunity: "",
    during: c.during, after: c.after, plan: c.plan || [], sources: c.sources || [], checked: c.checked,
  }));
  return [...base, ...extra].map(d => {
    const l = living[d.country];
    return { ...d, living: l ? { ...l, usd: toUSD(l.amount, l.currency, fx) } : null };
  });
}

function partnerRows(contentByCountry) {
  const rows = [];
  for (const [key, list] of Object.entries(contentByCountry || {})) {
    for (const p of list || []) {
      if (!p || !p.university) continue;
      rows.push({ key, destination: PARTNER_KEY[key] || key, university: p.university, program: String(p.programName || "").replace(/\s+/g, " ").trim(), programPage: p.programLink || "" });
    }
  }
  return rows;
}

function programLevel(name) {
  const n = name.toLowerCase();
  if (/exchange|mobility|semester|summer|short|abroad/.test(n)) return "exchange";
  if (/mba|master|msc|\bma\b|postgrad/.test(n)) return "master";
  if (/foundation|pre-?u/.test(n)) return "foundation";
  if (/bba|bachelor|bsn|undergrad|bsc|\bba\b/.test(n)) return "bachelor";
  return "any";
}
function programField(name) {
  const n = name.toLowerCase();
  if (/nurs|bsn|\bmsn\b|health|medic/.test(n)) return "health";
  if (/media|creative|design|arts?\b|fashion|film/.test(n)) return "creative";
  if (/tech|comput|engineer|\bit\b|data|science/.test(n)) return "tech";
  if (/business|bba|mba|management|commerce/.test(n)) return "business";
  return "any";
}

function luctMatches(level, field, ielts) {
  const progs = knowledge().luct_programs || [];
  const facField = (f) => /Business/.test(f) ? "business" : /Creative Technology/.test(f) ? "tech" : /Creative/.test(f) ? "creative" : /Engineering/.test(f) ? "tech" : "any";
  const lvl = { foundation: "Foundation", bachelor: "Bachelor", master: "Master" }[level];
  return progs
    .filter(p => (!lvl || p.level === lvl || (level === "bachelor" && p.level === "Foundation")) && (field === "any" || facField(p.faculty) === field || facField(p.faculty) === "any" || (field === "tech" && /Engineering|Technology/.test(p.faculty))))
    .slice(0, 4)
    .map(p => {
      const need = Number(p.ielts);
      const status = !ielts ? "test needed" : ielts >= need ? "meets listed IELTS" : ielts + 0.5 >= need ? "close: English support may be needed" : "below listed IELTS";
      return {
        program: p.program, level: p.level, duration: p.duration, ieltsListed: need, englishStatus: status,
        entry: p.green, alternativeEntry: p.amber, ifBelow: p.blue,
        tuitionFullProgramMYR: p.tuition_with_sst, withScholarshipMYR: p.tuition_after_50, scholarshipConfirmed: !!p.scholarship_confirmed,
        intakes: p.intakes, source: p.source,
      };
    });
}

function clean(a) {
  const pick = (v, list, d) => (list.includes(v) ? v : d);
  return {
    level: pick(a.level, LEVELS, "bachelor"),
    field: pick(a.field, FIELDS, "any"),
    budget: pick(a.budget, Object.keys(BUDGET_MAX), "20to35"),
    goal: pick(a.goal, GOALS, "work"),
    ielts: pick(String(a.ielts), Object.keys(IELTS), "none"),
    home: pick(a.home, Object.keys(NEAR), ""),
  };
}

function match(answers, contentByCountry) {
  const a = clean(answers || {});
  const maxUSD = BUDGET_MAX[a.budget];
  const ielts = IELTS[a.ielts];
  const scored = destinations().map(d => {
    let s = 0; const why = []; const watch = [];
    const w = WORK[d.country] || { postMonths: 0, open: false, term: "" };
    const shortOnly = /short|semester|exchange/i.test(d.route) && !/full degree|graduate degree|degree/i.test(d.route);

    if (a.level === "exchange") { if (/semester|short|exchange/i.test(d.route)) { s += 2; why.push(`Offers ${d.route.toLowerCase()}.`); } }
    else if (shortOnly) { s -= 2; watch.push(`We suggest ${d.route.toLowerCase()} here rather than a full ${a.level === "master" ? "master's" : "degree"}.`); }
    else { s += 1; }

    if (a.goal === "work") {
      s += Math.min(3, w.postMonths / 12) + (w.open ? 0.5 : 0);
      if (w.postMonths) why.push(`Post-study: up to ${w.postMonths} months${w.open ? " of open work rights" : ""}.`);
      else watch.push("No post-study work visa; an employer must sponsor a permit.");
    }
    if (a.goal === "cost") {
      if (d.living && d.living.usd != null && d.living.usd <= 7000) { s += 2; why.push(`Lower living costs (${d.living.source}).`); }
      if (d.country === "Germany") { s += 1; why.push("Many public universities charge low or no tuition."); }
    }
    if (a.goal === "close" && a.home) {
      if ((NEAR[a.home] || []).includes(d.region)) { s += 2; why.push("Closer to home: shorter, cheaper travel."); }
    }
    if (a.goal === "short" && /short|semester/i.test(d.route)) { s += 2; why.push("Good for a short program or semester first."); }

    if (d.living && d.living.usd != null && maxUSD !== Infinity) {
      if (d.living.usd > maxUSD) { s -= 3; watch.push(`The visa's living-funds amount alone (about USD ${d.living.usd.toLocaleString("en-US")}) is above your budget, before tuition.`); }
      else if (d.living.usd > maxUSD * 0.75) { s -= 3; watch.push(`The visa's living-funds amount (about USD ${d.living.usd.toLocaleString("en-US")}) uses most of your budget, and tuition is extra.`); }
      else if (d.living.usd > maxUSD * 0.5) { s -= 1; watch.push("Living funds take half or more of your budget; tuition is extra."); }
    } else if (!d.living || d.living.usd == null) {
      watch.push("No official living-cost figure in our data; check the university's estimate.");
    }
    if (a.goal === "work" && d.country === "Malaysia") watch.push("Graduate Pass is open to 32 nationalities; check yours is listed.");
    return { d, s, why, watch, w };
  }).sort((x, y) => y.s - x.s);

  const partners = partnerRows(contentByCountry);
  // Only show destinations with at least one positive reason to fit; always show at least one.
  const fitting = scored.filter(x => x.s > 0 && x.why.length);
  const chosen = (fitting.length ? fitting : scored.slice(0, 1)).slice(0, 3);
  const top = chosen.map(({ d, why, watch, w }) => {
    const p = partners.filter(r => r.destination === d.country).map(r => {
      const lv = programLevel(r.program), fd = programField(r.program);
      const okLevel = lv === "any" || lv === a.level || (a.level === "bachelor" && lv === "foundation");
      const okField = a.field === "any" || fd === "any" || fd === a.field;
      return { ...r, exact: (lv === a.level ? 1 : 0) + (a.field !== "any" && fd === a.field ? 1 : 0), ok: okLevel && okField };
    }).filter(r => r.ok).sort((x, y) => y.exact - x.exact);
    const uniq = []; const seen = new Set();
    for (const r of p) { const k2 = r.university + "|" + r.program; if (!seen.has(k2)) { seen.add(k2); uniq.push(r); } }
    return {
      country: d.country, why, watch,
      workDuringStudy: d.during, afterStudy: d.after, planFor: d.plan,
      livingCost: d.living ? { what: d.living.what, amount: d.living.amount, currency: d.living.currency, approxUSD: d.living.usd, source: d.living.source, url: d.living.url } : null,
      partnerPrograms: uniq.slice(0, 4).map(r => ({ university: r.university, program: r.program, programPage: r.programPage, partner: true, closeMatch: r.exact > 0 })),
      luct: d.country === "Malaysia" ? luctMatches(a.level, a.field, ielts) : [],
      sources: d.sources.map(([name, url]) => ({ name, url })),
      checked: d.checked || "",
      termWork: w.term,
    };
  });

  const notes = [];
  // Light up at most two universities per destination, closest matches first.
  const highlight = [...new Set(top.flatMap(t => [...new Set(t.partnerPrograms.map(p => p.university))].slice(0, 2)).concat(top.some(t => t.luct.length) ? ["Limkokwing University"] : []))].slice(0, 6);
  if (top.length < 3) notes.push(`Only ${top.length === 1 ? "one destination" : "two destinations"} in our data clearly fit${top.length === 1 ? "s" : ""} these answers. Try a different budget or goal to compare more.`);
  const notesBase = [
    "General information from REAL Engine data, not immigration advice. Universities decide admissions; governments decide visas. Confirm rules with the official source before applying.",
    "GEA works with partner universities and Malaysia (including our Limkokwing pilot) is a focus for us. Partner programs are labelled.",
  ];
  notes.unshift(...notesBase);
  if (a.ielts === "none") notes.push("Most programs need an English test such as IELTS; plan to take one.");
  const g = knowledge().guided || {};
  if (g.fx) notes.push(g.fx.note);
  return { answers: a, results: top, highlight, notes };
}

function countryGuide(name) {
  const n = String(name || "").toLowerCase();
  return destinations().find(d => d.country.toLowerCase() === n || (n === "uk" && d.country === "United Kingdom") || (n === "usa" && d.country === "United States")) || null;
}

module.exports = { match, countryGuide, destinations, partnerRows, knowledge, LEVELS, FIELDS, GOALS, BUDGET_MAX, IELTS, NEAR };
