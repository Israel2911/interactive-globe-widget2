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
  return { id, university: prog.university, name: prog.name, level: prog.level, required, partners, ...cfg };
}

module.exports = { plan };
