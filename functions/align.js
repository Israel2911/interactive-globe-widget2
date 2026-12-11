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

function programList() {
  return programs().map(p => ({ id: p.id, name: p.name, university: p.university, country: p.country, level: p.level, source: p.source, checked: p.checked, modules: p.modules.filter(m => !m.national).map(m => ({ title: m.title, semester: m.semester })) }));
}

module.exports = { align, programList };
