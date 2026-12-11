// Curriculum alignment engine (server-side, so the matching method stays private).
// Compares a partner's course list with one GEA partner program, module by module.
// Indicative only: the receiving university decides credit transfer.

const { programs } = require("./curricula");

// Words that carry no subject meaning in course titles.
const STOP = new Set("a an and the of to in for with on at by intro introduction introductory fundamental fundamentals principles principle basic basics foundation foundations essentials theory theories practice practices skills skill course module unit subject i ii iii iv 1 2 3 4 5 6 hons part level advanced applied general business".split(" "));

// Synonym groups: every word in a group maps to the group's key.
const GROUPS = {
  accounting: "accounting accountancy accounts bookkeeping",
  marketing: "marketing advertising branding",
  microeconomics: "microeconomics micro",
  macroeconomics: "macroeconomics macro",
  economics: "economics economy economic",
  statistics: "statistics stats statistical probability",
  quantitative: "quantitative quantitative-methods analytics",
  mathematics: "mathematics maths math calculus algebra mathematical",
  management: "management managing manager administration admin",
  hr: "hr hrm human resource resources people personnel",
  finance: "finance financial banking investment",
  law: "law legal",
  corporate: "corporate company",
  entrepreneurship: "entrepreneurship entrepreneurial startup startups venture innovation",
  communication: "communication communications communicating",
  english: "english writing composition rhetoric academic",
  ethics: "ethics ethical professionalism conduct",
  ecommerce: "ecommerce e-commerce electronic-commerce online-business digital-business",
  is: "mis information-systems information-system",
  knowledge: "knowledge",
  strategy: "strategic strategy strategies",
  project: "project projects",
  operations: "operations operational operation production supply logistics",
  service: "service services",
  consumer: "consumer consumers buyer customer",
  organisation: "organisation organization organisational organizational behaviour behavior",
  computer: "computer computers computing",
  programming: "programming coding code programs program software",
  java: "java",
  cpp: "c++ cpp c",
  python: "python",
  web: "web internet website websites html",
  database: "database databases sql db data-management",
  network: "network networks networking communications-networks",
  architecture: "architecture organisation-of-computers",
  multimedia: "multimedia media interactive animation authoring",
  design: "design designing",
  hci: "hci human-computer interaction usability ux",
  os: "os operating-system operating systems",
  ai: "ai artificial intelligence machine learning ml",
  algorithms: "algorithm algorithms data-structures structure structures",
  discrete: "discrete",
  distributed: "distributed parallel cloud",
  systems: "system systems",
  development: "development developing analysis lifecycle sdlc methods tools",
  internship: "internship placement practicum industrial attachment work-integrated",
  capstone: "capstone thesis dissertation major-project final-year",
  business: "business commerce",
  apps: "apps application applications office microsoft excel word productivity",
};
const CANON = {};
for (const [key, words] of Object.entries(GROUPS)) for (const w of words.split(" ")) CANON[w] = key;

function normalise(title) {
  let t = String(title || "").toLowerCase()
    .replace(/\([^)]*(\d|hons|credit)[^)]*\)/g, " ") // (3 credits), (Hons) — keep words like (Java)
    .replace(/[()]/g, " ")
    .replace(/financial accounting|accounting principles/g, "accounting")
    .replace(/financial management|corporate finance/g, "finance corporate")
    .replace(/web development|web design and development/g, "web programming")
    .replace(/(microsoft )?office applications?|computer applications?|spreadsheets?/g, "apps")
    .replace(/\b[a-z]{2,5}\s?\d{3,4}[a-z]?\b/g, " ") // course codes like BUS101, CS 210
    .replace(/e-commerce|electronic commerce/g, "ecommerce")
    .replace(/human[- ]computer interaction/g, "hci")
    .replace(/information systems?/g, "information-systems")
    .replace(/operating systems?/g, "operating-system")
    .replace(/artificial intelligence|machine learning/g, "ai")
    .replace(/data structures?/g, "data-structures")
    .replace(/major project|final year project|capstone project/g, "major-project")
    .replace(/quantitative methods?/g, "quantitative-methods")
    .replace(/[^a-z0-9+\-\s]/g, " ");
  const toks = t.split(/\s+/).filter(Boolean).filter(w => !STOP.has(w));
  return new Set(toks.map(w => CANON[w] || CANON[w.replace(/s$/, "")] || w.replace(/(ing|s)$/, "")));
}

function similarity(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0; for (const x of a) if (b.has(x)) inter++;
  if (!inter) return 0;
  const jacc = inter / (a.size + b.size - inter);
  const cover = inter / Math.min(a.size, b.size); // short titles fully contained count strongly
  return Math.min(1, 0.55 * jacc + 0.45 * cover);
}

// Split pasted text into course lines; pick up a credit value like "3 credits" or "(4 cr)".
function parseCourses(input) {
  const lines = (Array.isArray(input) ? input : String(input || "").split(/\r?\n|;/))
    .map(s => String(s).trim()).filter(s => s.length > 2).slice(0, 120);
  return lines.map(raw => {
    const m = raw.match(/(\d+(?:\.\d+)?)\s*(?:credits?|cr|ects|units?)\b/i);
    return { raw: raw.slice(0, 160), credits: m ? Number(m[1]) : null, set: normalise(raw) };
  });
}

function align(programId, coursesInput) {
  const prog = programs().find(p => p.id === programId);
  if (!prog) return { error: "Unknown program." };
  const courses = parseCourses(coursesInput);
  if (!courses.length) return { error: "Add at least one course." };
  const mods = prog.modules.filter(m => !m.national).map(m => ({ ...m, set: normalise(m.title) }));

  // Score every pair, then assign greedily so each course counts for at most one module.
  const pairs = [];
  mods.forEach((m, mi) => courses.forEach((c, ci) => { const s = similarity(m.set, c.set); if (s > 0) pairs.push({ mi, ci, s }); }));
  pairs.sort((x, y) => y.s - x.s);
  const usedM = new Set(), usedC = new Set(), best = {};
  for (const p of pairs) { if (usedM.has(p.mi) || usedC.has(p.ci)) continue; if (p.s < 0.3) break; usedM.add(p.mi); usedC.add(p.ci); best[p.mi] = p; }

  const rows = mods.map((m, mi) => {
    const p = best[mi];
    const band = !p ? "gap" : p.s >= 0.6 ? "strong" : "partial";
    return { module: m.title, semester: m.semester, band, score: p ? Math.round(p.s * 100) : 0, matchedCourse: p ? courses[p.ci].raw : null, matchedCredits: p ? courses[p.ci].credits : null };
  });
  const strong = rows.filter(r => r.band === "strong").length;
  const partial = rows.filter(r => r.band === "partial").length;
  const coverage = Math.round(((strong + 0.5 * partial) / mods.length) * 100);
  // Rough semester-level placement: how many of the first semesters' modules are covered.
  const perSem = {};
  rows.forEach(r => { perSem[r.semester] = perSem[r.semester] || { total: 0, covered: 0 }; perSem[r.semester].total++; if (r.band === "strong") perSem[r.semester].covered++; });
  let advancedSemesters = 0;
  for (const s of Object.keys(perSem).map(Number).sort((a, b) => a - b)) { if (perSem[s].covered / perSem[s].total >= 0.75) advancedSemesters++; else break; }

  return {
    program: { id: prog.id, name: prog.name, university: prog.university, country: prog.country, source: prog.source, checked: prog.checked, modulesCompared: mods.length },
    summary: { coverage, strong, partial, gaps: rows.length - strong - partial, possibleAdvancedStandingSemesters: advancedSemesters,
      credits: (() => {
        const sum = (list) => list.reduce((s, x) => s + (x || 0), 0);
        const known = courses.filter(c => c.credits != null);
        return {
          submitted: sum(known.map(c => c.credits)),
          coursesWithCredits: known.length,
          strong: sum(rows.filter(r => r.band === "strong").map(r => r.matchedCredits)),
          partial: sum(rows.filter(r => r.band === "partial").map(r => r.matchedCredits)),
        };
      })() },
    rows,
    unmatchedCourses: courses.filter((c, ci) => !usedC.has(ci)).map(c => c.raw),
    note: "Indicative only. The receiving university assesses credit transfer from full syllabi, learning outcomes and grades. Malaysian national compulsory subjects (MPU) are excluded from the comparison.",
  };
}

// ---- Two-university comparison: A = sending side, B = receiving side.
// Credit systems are converted to US-style semester credits (approximate) before counting.
const CREDIT_FACTOR = { us: 1, ects: 0.5, cats: 0.25, mqa: 1 };
const LEVEL_RANK = { "Diploma / certificate": 1, Undergraduate: 2, Postgraduate: 3 };

function termOrder(term) {
  if (!term) return null;
  const words = { one: 1, two: 2, three: 3, four: 4, five: 5, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, i: 1, ii: 2, iii: 3, iv: 4, v: 5 };
  const num = (x) => (x == null ? null : /^\d/.test(x) ? parseInt(x, 10) : words[String(x).toLowerCase()] || null);
  const y = term.match(/year\s*(\d|one|two|three|four|five)|(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th)\s+year/i);
  const sm = term.match(/(?:semester|term|trimester)\s*(\d|one|two|three|i{1,3})|(first|second|third|1st|2nd|3rd)\s+(?:semester|term|trimester)/i);
  const yr = y ? num(y[1] || y[2]) : null, se = sm ? num(sm[1] || sm[2]) : null;
  if (yr && se) return (yr - 1) * 2 + se;
  if (yr) return (yr - 1) * 2 + 1;
  return se || null;
}

function compareLists(a, b, extras) {
  const clean = (side) => ({
    name: String(side.name || "").slice(0, 120), university: String(side.university || "").slice(0, 120),
    level: side.level || null, system: CREDIT_FACTOR[side.system] != null ? side.system : "us",
    courses: (Array.isArray(side.courses) ? side.courses : []).slice(0, 200).map(c => ({
      code: String(c.code || "").slice(0, 20), title: String(c.title || "").slice(0, 140),
      credits: c.credits == null || c.credits === "" ? null : Number(c.credits), term: c.term ? String(c.term).slice(0, 40) : null,
    })).filter(c => c.title.length > 2),
  });
  const A = clean(a || {}), B = clean(b || {});
  const X = (Array.isArray(extras) ? extras : []).slice(0, 4).map(clean).filter(x => x.courses.length);
  if (A.courses.length < 2 || B.courses.length < 2) return { error: "Each side needs at least two courses with names." };
  const conv = (cr, sys) => (cr == null || isNaN(cr) ? null : Math.round(cr * CREDIT_FACTOR[sys] * 10) / 10);
  const as = A.courses.map(c => ({ ...c, us: conv(c.credits, A.system), set: normalise(c.title) }));
  const bs = B.courses.map(c => ({ ...c, us: conv(c.credits, B.system), set: normalise(c.title), order: termOrder(c.term) }));

  const pairs = [];
  bs.forEach((m, mi) => as.forEach((c, ci) => { const s = similarity(m.set, c.set); if (s > 0) pairs.push({ mi, ci, s }); }));
  pairs.sort((x, y) => y.s - x.s);
  const usedM = new Set(), usedC = new Set(), best = {};
  for (const p of pairs) { if (usedM.has(p.mi) || usedC.has(p.ci)) continue; if (p.s < 0.3) break; usedM.add(p.mi); usedC.add(p.ci); best[p.mi] = p; }

  const rows = bs.map((m, mi) => {
    const p = best[mi], c = p ? as[p.ci] : null;
    return { b: { code: m.code, title: m.title, credits: m.credits, us: m.us, term: m.term, order: m.order },
      a: c ? { code: c.code, title: c.title, credits: c.credits, us: c.us } : null, by: c ? "A" : null,
      band: !p ? "gap" : p.s >= 0.6 ? "strong" : "partial", score: p ? Math.round(p.s * 100) : 0 };
  });
  const aOnly = { strong: rows.filter(r => r.band === "strong").length, partial: rows.filter(r => r.band === "partial").length };
  aOnly.coverage = Math.round(((aOnly.strong + 0.5 * aOnly.partial) / rows.length) * 100);

  // Additional partners (another university, or another department of the same university) fill what A leaves open.
  // A gap, or a partial match that a partner matches more strongly, goes to that partner.
  const partners = X.map((x, xi) => ({ key: String.fromCharCode(67 + xi), x, list: x.courses.map(c => ({ ...c, us: conv(c.credits, x.system), set: normalise(c.title) })), used: new Set() }));
  if (partners.length) {
    const cand = [];
    rows.forEach((r, mi) => { if (r.band === "strong") return; partners.forEach(pt => pt.list.forEach((c, ci) => { const sc = similarity(bs[mi].set, c.set); if (sc >= 0.3 && sc > (r.score / 100) + 0.05) cand.push({ mi, pt, ci, sc }); })); });
    cand.sort((x, y) => y.sc - x.sc);
    const done = new Set();
    for (const k of cand) {
      if (done.has(k.mi) || k.pt.used.has(k.ci)) continue;
      done.add(k.mi); k.pt.used.add(k.ci);
      const c = k.pt.list[k.ci], r = rows[k.mi];
      r.a = { code: c.code, title: c.title, credits: c.credits, us: c.us }; r.by = k.pt.key;
      r.band = k.sc >= 0.6 ? "strong" : "partial"; r.score = Math.round(k.sc * 100);
    }
  }
  const strong = rows.filter(r => r.band === "strong").length, partial = rows.filter(r => r.band === "partial").length;
  const coverage = Math.round(((strong + 0.5 * partial) / rows.length) * 100);
  const sum = (l) => Math.round(l.reduce((t, x) => t + (x || 0), 0) * 10) / 10;
  const credits = {
    aTotal: sum(as.map(c => c.us).concat(...partners.map(pt => pt.list.map(c => c.us)))), bTotal: sum(bs.map(c => c.us)),
    strong: sum(rows.filter(r => r.band === "strong").map(r => r.a.us)),
    partial: sum(rows.filter(r => r.band === "partial").map(r => r.a.us)),
    bCoveredStrong: sum(rows.filter(r => r.band === "strong").map(r => r.b.us)),
    converted: A.system !== "us" || B.system !== "us",
  };

  // Which of B's terms are covered (75%+ strong): basis for advanced-standing advice.
  const perTerm = {};
  rows.forEach(r => { if (r.b.order == null) return; const t = perTerm[r.b.order] || (perTerm[r.b.order] = { total: 0, covered: 0 }); t.total++; if (r.band === "strong") t.covered++; });
  let termsCovered = 0;
  for (const t of Object.keys(perTerm).map(Number).sort((x, y) => x - y)) { if (perTerm[t].covered / perTerm[t].total >= 0.75) termsCovered++; else break; }

  const la = LEVEL_RANK[A.level] || null, lb = LEVEL_RANK[B.level] || null;
  let pathway;
  const cv = partners.length ? aOnly.coverage : coverage; // the A-to-B verdict describes A alone
  if (la === 1 && lb === 2) pathway = termsCovered >= 2 ? `Diploma to degree: advanced standing of about ${Math.floor(termsCovered / 2)} year${termsCovered >= 4 ? "s" : ""} looks possible.` : cv >= 25 ? "Diploma to degree: some credit transfer is likely; full-year advanced standing needs more first-year coverage." : "Diploma to degree: limited overlap; a bridging or foundation route may suit better.";
  else if (la === 2 && lb === 3) pathway = cv >= 40 ? "Degree to postgraduate: strong foundation for entry; check specific prerequisites." : "Degree to postgraduate: entry may need bridging courses in the gap areas.";
  else if (la && lb && la === lb) pathway = termsCovered >= 4 ? "Same level: a 2+2 articulation looks viable." : cv >= 50 ? "Same level: strong overlap; a dual degree, 2+2 or semester exchange is worth exploring." : cv >= 25 ? "Same level: partial overlap; a semester exchange or credit-bearing short program fits best." : "Same level: limited overlap; consider short programs or curriculum co-design.";
  else if (la && lb && la > lb) pathway = "A is at a higher level than B: not a progression route. Useful for co-teaching, shared modules or staff exchange.";
  else pathway = cv >= 50 ? "Strong overlap between the two programs." : cv >= 25 ? "Partial overlap between the two programs." : "Limited overlap between the two programs.";

  const contributions = partners.map(pt => {
    const mine = rows.filter(r => r.by === pt.key);
    const sameUni = pt.x.university && [A.university, B.university].some(u => u && u.toLowerCase() === pt.x.university.toLowerCase());
    return { key: pt.key, name: pt.x.name, university: pt.x.university, level: pt.x.level, strong: mine.filter(r => r.band === "strong").length, partial: mine.filter(r => r.band === "partial").length, crossDepartment: !!sameUni };
  });
  const added = contributions.reduce((t, c) => t + c.strong + c.partial, 0);
  if (added) {
    const names = contributions.filter(c => c.strong + c.partial).map(c => c.crossDepartment ? `another department at ${c.university}` : (c.university || "the added partner")).join(" and ");
    pathway += ` Together with ${names}, coverage rises from ${aOnly.coverage}% to ${coverage}%: ${contributions.some(c => c.crossDepartment && c.strong + c.partial) && contributions.some(c => !c.crossDepartment && c.strong + c.partial) ? "a cross-department and tripartite arrangement" : contributions.some(c => c.crossDepartment && c.strong + c.partial) ? "a cross-department arrangement" : "a tripartite agreement"} could close ${added} gap${added > 1 ? "s" : ""}.`;
  }
  return {
    partners: contributions, aOnly,
    a: { name: A.name, university: A.university, level: A.level, system: A.system, courses: A.courses.length },
    b: { name: B.name, university: B.university, level: B.level, system: B.system, courses: B.courses.length },
    summary: { coverage, strong, partial, gaps: rows.length - strong - partial, termsCovered, credits,
      rating: coverage >= 60 ? "Strong fit" : coverage >= 30 ? "Moderate fit" : "Limited fit", pathway },
    rows,
    unmatched: as.filter((c, ci) => !usedC.has(ci)).map(c => ({ code: c.code, title: c.title, credits: c.credits })),
    note: "Indicative only. Credit conversion between systems is approximate. The receiving university decides credit transfer from full syllabi, learning outcomes and grades.",
  };
}

function programList() {
  return programs().map(p => ({ id: p.id, name: p.name, university: p.university, country: p.country, level: p.level, source: p.source, checked: p.checked, modules: p.modules.filter(m => !m.national).map(m => ({ title: m.title, semester: m.semester })) }));
}

module.exports = { align, programList, compareLists, termOrder, normalise, similarity };
