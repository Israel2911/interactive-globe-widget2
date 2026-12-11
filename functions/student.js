// Student planner (TEST ONLY, not for publication until a fee-information agreement is signed).
// Fee rules are kept server-side. Source: tyndale.ca/tuition/undergraduate (effective May 1, 2026 to April 30, 2027).
const vault = require("./vault");

const PLANS = {
  "tyndale-bba": {
    test: true,
    currency: "CAD",
    degreeCredits: 120, // test assumption: 4-year BBA
    maxCreditsPerSemester: 15,
    semesters: 8,
    source: "https://www.tyndale.ca/tuition/undergraduate",
    effective: "May 1, 2026 to April 30, 2027",
    fees: {
      perCourse3cr: 1770,
      perCreditByStudent: { canadian: 0, american: 23, international: 81 },
      firstYearFee: 350,
      healthPerYear: 645,
      intlEmergencyMedicalPerYear: 825,
      depositByStudent: { canadian: 300, american: 3000, international: 23500 },
    },
  },
};

async function plan(id) {
  const cfg = PLANS[id];
  if (!cfg) return null;
  const all = await vault.load();
  const prog = all.find(p => p.id === id);
  if (!prog) return null;
  const required = prog.courses.filter(c => c.credits != null);
  const partners = all.filter(p => p.id !== id && p.university !== prog.university)
    .map(p => ({ university: p.university, name: p.name, system: p.system, courses: p.courses }));
  const { fees, ...publicCfg } = cfg; // fee rules never leave the server
  return { id, university: prog.university, name: prog.name, level: prog.level, required, partners, ...publicCfg };
}

// Fee quote for a semester plan. sems: array of semesters, each an array of course credit values.
function quote(id, body) {
  const cfg = PLANS[id];
  if (!cfg) return null;
  const f = cfg.fees, st = ["canadian", "american", "international"].includes(body.studentType) ? body.studentType : "international";
  const scholarship = Math.max(0, Math.min(1e6, Number(body.scholarship) || 0));
  const sems = (Array.isArray(body.sems) ? body.sems : []).slice(0, 16)
    .map(s => (Array.isArray(s) ? s : []).slice(0, 8).map(c => Math.max(0, Math.min(6, Number(c) || 0))));
  const rows = sems.map((courses, i) => {
    const cr = courses.reduce((t, c) => t + c, 0);
    if (!cr) return { i, cr: 0, tuition: 0, other: 0, schol: 0, due: 0 };
    const tuition = cr / 3 * f.perCourse3cr + cr * (f.perCreditByStudent[st] || 0);
    let other = 0;
    if (i === 0 && cr >= 4) other += f.firstYearFee;
    if (i % 2 === 0 && courses.length >= 2) other += f.healthPerYear + (st === "international" ? f.intlEmergencyMedicalPerYear : 0);
    const schol = Math.min(tuition, scholarship / 2);
    return { i, cr, tuition: Math.round(tuition), other, schol: Math.round(schol), due: Math.round(tuition + other - schol) };
  });
  const active = rows.filter(r => r.cr);
  const total = active.reduce((a, r) => ({ cr: a.cr + r.cr, tuition: a.tuition + r.tuition, other: a.other + r.other, schol: a.schol + r.schol, due: a.due + r.due }), { cr: 0, tuition: 0, other: 0, schol: 0, due: 0 });
  return { currency: cfg.currency, studentType: st, rows, total, deposit: f.depositByStudent[st] || 0, firstSemester: active[0] ? active[0].due : 0, averagePerSemester: active.length ? Math.round(total.due / active.length) : 0 };
}

module.exports = { plan, quote };
