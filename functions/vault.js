// Course vault (prototype): programs and courses from partner documents, read with the same server-side
// extractor as the alignment tool. Seeded from public programme documents; institutions will add theirs by opt-in.
const { programs } = require("./curricula");
const { extract } = require("./extract");
const { normalise, similarity } = require("./align");

const SOURCES = [
  { id: "bu-bba", university: "Bangkok University", country: "Thailand", system: "us",
    url: "https://contents.bu.ac.th/contents/files/uploads/department-20251204033640.pdf", pick: 0 },
  { id: "tyndale-bba", university: "Tyndale University", country: "Canada", system: "us",
    url: "https://www.tyndale.ca/sites/default/files/programs/2026-08/Tyndale-University-Program-Requirements-Business-Administration-2026-2027.pdf", pick: 0 },
];
const TTL = 24 * 3600 * 1000;
let cache = null, cachedAt = 0, loading = null;

async function load() {
  if (cache && Date.now() - cachedAt < TTL) return cache;
  if (loading) return loading;
  loading = (async () => {
    const out = programs().map(p => ({
      id: p.id, university: p.university, country: p.country, name: p.name, level: "Undergraduate", system: "mqa",
      source: p.source, courses: p.modules.filter(m => !m.national).map((m, i) => ({ id: `${p.id}:${i}`, code: "", title: m.title, credits: null, term: `Semester ${m.semester}` })),
    }));
    const read = await Promise.allSettled(SOURCES.map(s => extract({ url: s.url })));
    read.forEach((r, i) => {
      const s = SOURCES[i];
      if (r.status !== "fulfilled" || !r.value.programs || !r.value.programs.length) return;
      const p = r.value.programs[s.pick] || r.value.programs[0];
      out.push({ id: s.id, university: s.university, country: s.country, name: p.name.replace(/\s+Program(me)?$/i, "").replace(/^BBA Requirements$/i, "Bachelor of Business Administration"),
        level: p.level || "Undergraduate", system: s.system, source: s.url,
        courses: p.courses.filter(c => c.title).map((c, j) => ({ id: `${s.id}:${j}`, code: c.code, title: c.title, credits: c.credits, term: c.term })) });
    });
    cache = out; cachedAt = Date.now(); loading = null;
    return out;
  })().catch(e => { loading = null; throw e; });
  return loading;
}

// For each gap title, the closest vault courses (excluding the target program and courses already chosen).
async function suggest(gaps, opts) {
  const vault = await load();
  const exclude = new Set(opts.exclude || []);
  const all = [];
  vault.forEach(p => { if (p.id === opts.targetId) return; p.courses.forEach(c => { if (!exclude.has(c.id)) all.push({ ...c, program: p.name, university: p.university, programId: p.id, system: p.system, set: normalise(c.title) }); }); });
  return (Array.isArray(gaps) ? gaps : []).slice(0, 60).map(g => {
    const gs = normalise(String(g.title || ""));
    const hits = all.map(c => ({ c, s: similarity(gs, c.set) })).filter(x => x.s >= 0.3).sort((a, b) => b.s - a.s).slice(0, 3)
      .map(({ c, s }) => ({ id: c.id, code: c.code, title: c.title, credits: c.credits, university: c.university, program: c.program, system: c.system, score: Math.round(s * 100) }));
    return { gap: g.title, credits: g.credits ?? null, options: hits };
  });
}

module.exports = { load, suggest };
