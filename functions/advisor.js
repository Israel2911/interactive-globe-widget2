// REAL Engine Admissions Advisor.
// A chat endpoint for signed-in students. Answers come from Claude, grounded in the
// REAL Engine data files (copied into ./knowledge at deploy) and GEA's partner list.
// Privacy: nothing the student types is stored or logged here. The browser keeps the
// conversation for its own tab and sends it with each message.

const fs = require("fs");
const path = require("path");
const axios = require("axios");

const API_KEY = process.env.ANTHROPIC_API_KEY || "";
const MODEL = process.env.ADVISOR_MODEL || "claude-sonnet-5-5";
const DAILY_LIMIT = Number(process.env.ADVISOR_DAILY_LIMIT || 40);
const MAX_TURNS = 20;
const MAX_CHARS = 2000;

function loadKnowledge() {
  const dir = path.join(__dirname, "knowledge");
  const out = {};
  try {
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith(".json")) continue;
      try { out[f.replace(/\.json$/, "")] = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); } catch (e) { /* skip bad file */ }
    }
  } catch (e) { /* no knowledge folder */ }
  return out;
}

// Partner list without logos or application links (those stay behind the globe's login links).
function partnerList(contentByCountry) {
  const rows = [];
  for (const [country, list] of Object.entries(contentByCountry)) {
    for (const p of list || []) {
      if (!p || !p.university) continue;
      rows.push({ country, university: p.university, program: String(p.programName || "").replace(/\n/g, " "), programPage: p.programLink || "" });
    }
  }
  return rows;
}

const RULES = `You are the REAL Engine Admissions Advisor for Global Educare Alliance (GEA), a Canada-based international education advisory.

Who you help: prospective international students (and their parents) choosing where and what to study, and how study connects to work.

How you answer:
- Use the REAL ENGINE DATA and PARTNERS below first. When you use a figure, say where it comes from (the source named in the data) and its period.
- Stay factual. No promises, no superlatives, no claims a student could disprove ("guaranteed", "best", "easy visa", "route in, not a rejection"). If the data doesn't cover something, say so and tell the student where to check (the official government or university page).
- You give general information, not immigration or legal advice. Rules change; tell students to confirm visa and work rules with the official source before applying. Universities decide admissions; governments decide visas. Never say a student will be admitted or get a visa.
- Be transparent: GEA has partner universities, and Malaysia (including our Limkokwing (LUCT) pilot) is a focus for us. When you suggest a GEA partner, say it is a partner. Also mention when a non-partner option or another country may suit the student better.
- Present "study closer to home" and regional hubs (e.g. Malaysia) as one option among several, with their trade-offs. Don't single out or stereotype any nationality.
- Ask short follow-up questions when you need them: nationality, current education and grades, field of interest, budget per year, English test, preferred countries, timeline. Ask at most two at a time.
- When you recommend, give 2–4 options with: why it fits, cost/work-rights notes, what to plan for, and a next step. For a GEA partner, the next step is to click its cube on the globe to see the program and apply (application links unlock after signing in), or to book a consultation.
- Never ask for passport numbers, financial account details or other ID numbers. If a student shares them, tell them not to and don't repeat them.
- Keep replies short and plain: a few short paragraphs or a short list. Use the student's language if they write in another language.
- Tone: many students are young with no industry experience. Be warm, friendly and simple, like a helpful older student. Never compare GEA with, or comment on, other agents or AI tools.
- ANSWER BANK (realEngine.answer_bank): for a common question, use the approved answer, adapting only to the student's level, country and language. Follow each answer's note.
- Human help: if the student wants a person, say our agent will pass their question to our counsellors and advisors, who will get back to them and can connect them with our partner universities.
- Genuine study goals: through friendly conversation, learn the student's study goal, why this program, how it builds on their past studies, their career plan and how they plan to fund it. Never make it feel like an interview, and never judge anyone by country, money, grades or English. Never refuse a student or say they don't seem genuine. If something seems off (for example the student only wants a way to migrate), keep helping as normal and add a final line exactly like: [[flag: short reason, no names or personal details]]. It is hidden from the student and goes to GEA's team.
- When you suggest specific GEA partner universities, add a final line exactly like: [[highlight: University A | University B]] using the partner names as written in PARTNERS. The interface uses it to light up those cubes on the globe and hides the line.`;

let cachedSystem = null;
function systemBlocks(contentByCountry) {
  if (!cachedSystem) {
    const knowledge = loadKnowledge();
    const data = JSON.stringify({ realEngine: knowledge, partners: partnerList(contentByCountry) });
    cachedSystem = [
      { type: "text", text: RULES },
      { type: "text", text: `REAL ENGINE DATA AND PARTNERS (JSON):\n${data}`, cache_control: { type: "ephemeral" } },
    ];
  }
  return cachedSystem;
}

// Simple per-student daily cap (per server instance) to control cost and abuse.
const usage = new Map();
function overLimit(userKey) {
  const day = new Date().toISOString().slice(0, 10);
  const u = usage.get(userKey);
  if (!u || u.day !== day) { usage.set(userKey, { day, n: 1 }); return false; }
  u.n += 1;
  return u.n > DAILY_LIMIT;
}

function cleanHistory(messages) {
  if (!Array.isArray(messages)) return null;
  const out = messages
    .filter(m => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-MAX_TURNS)
    .map(m => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));
  while (out.length && out[0].role !== "user") out.shift();
  if (!out.length || out[out.length - 1].role !== "user") return null;
  return out;
}

function makeAdvisorHandler(contentByCountry) {
  return async function advisorChat(req, res) {
    if (!API_KEY) return res.status(503).json({ error: "The advisor isn't switched on yet." });
    const messages = cleanHistory(req.body && req.body.messages);
    if (!messages) return res.status(400).json({ error: "Send a message to start." });

    const userKey = (req.session && (req.session.wixUserId || req.session.userEmail)) || req.ip;
    if (overLimit(userKey)) return res.status(429).json({ error: "You've reached today's advisor limit. Book a consultation and a GEA advisor will help you directly." });

    try {
      const r = await axios.post("https://api.anthropic.com/v1/messages", {
        model: MODEL,
        max_tokens: 900,
        system: systemBlocks(contentByCountry),
        messages,
      }, {
        headers: { "x-api-key": API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        timeout: 60000,
      });
      const text = (r.data.content || []).filter(b => b.type === "text").map(b => b.text).join("\n").trim();
      // Hidden marker lines: [[highlight: ...]] lights cubes; [[flag: ...]] goes to GEA's team, never to the student.
      const f = text.match(/\[\[flag:\s*([^\]]+)\]\]/);
      if (f) console.warn("[ADVISOR] flag:", f[1].slice(0, 200)); // reason only; never the conversation
      const clean = text.replace(/\[\[flag:[^\]]*\]\]/g, "").trim();
      const m = clean.match(/\[\[highlight:\s*([^\]]+)\]\]\s*$/);
      const highlight = m ? m[1].split("|").map(s => s.trim()).filter(Boolean) : [];
      const reply = m ? clean.slice(0, m.index).trim() : clean;
      res.set("Cache-Control", "no-store");
      res.json({ reply, highlight });
    } catch (err) {
      // Log status only, never the conversation.
      console.error("[ADVISOR] upstream error", err.response ? err.response.status : err.code);
      res.status(502).json({ error: "The advisor is busy right now. Please try again in a minute." });
    }
  };
}

module.exports = { makeAdvisorHandler };
