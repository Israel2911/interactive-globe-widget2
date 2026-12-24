// GEA Live rooms: lobby, breakout chat and Q&A, kept in Firestore. Clients never touch the database;
// every read and write goes through these routes (rate limits, length checks, flags, kill switch).
// The host agent answers common questions from the approved answer bank (no paid AI), and hands
// everything else to a GEA advisor.
const admin = require("firebase-admin");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

if (!admin.apps.length) admin.initializeApp();
const db = () => admin.firestore();

const ROOMS = [
  { id: "main", name: "Main session: Study in Malaysia and LUCT", desc: "Live Q&A during the session", lang: "English", group: "Session" },
  { id: "south-asia", name: "South Asia", desc: "India, Sri Lanka, Nepal, Maldives, Pakistan, Bangladesh", lang: "English", group: "Breakout" },
  { id: "southeast-asia", name: "Southeast Asia", desc: "Indonesia, Myanmar, Vietnam, Philippines, Cambodia, Thailand", lang: "English", group: "Breakout" },
  { id: "china", name: "中国学生 · China", desc: "Mandarin chat", lang: "中文", group: "Breakout" },
  { id: "africa-middle-east", name: "Africa and Middle East", desc: "Nigeria, Kenya, Uganda, Botswana, Ghana, Sudan, Egypt", lang: "English", group: "Breakout" },
  { id: "educators", name: "Educators lounge", desc: "University leaders, international offices and admissions teams", lang: "English", group: "Educators" },
  { id: "workshop", name: "Workshop room", desc: "Hands-on workshops and group discussion", lang: "English", group: "Workshop" },
];
// Session slots (UTC). A room is "live" during a slot; otherwise it stays open for questions.
const SLOTS = [
  { label: "GEA Live #1 · Asia", start: "2027-01-08T12:00:00Z", end: "2027-01-08T12:45:00Z", rooms: ["main", "south-asia", "southeast-asia", "china", "educators"] },
  { label: "GEA Live #1 · Africa and Middle East", start: "2027-01-08T17:00:00Z", end: "2027-01-08T17:45:00Z", rooms: ["main", "africa-middle-east", "educators"] },
];
// Partner slot per room (filled once a partner signs up; empty means none shown).
const LUCT_AD = {
  partner: "Limkokwing University of Creative Technology",
  logo: "https://static.wixstatic.com/media/d77f36_589e343b268d4b6992a715fe21c33435~mv2.jpg",
  image: "https://static.wixstatic.com/media/d77f36_2fbeba6c8bca415c9a4bb8b4f876db51~mv2.webp",
  headline: "Design, multimedia and communication degrees in Cyberjaya",
  text: "Undergraduate and postgraduate programmes with industry placements, about 35 minutes from Kuala Lumpur.",
  ask: "Are scholarships available at LUCT?",
  askLabel: "Ask the host about scholarships",
  link: "/?advisor=1", linkLabel: "Find my study match",
};
const SPONSORS = { main: LUCT_AD, "south-asia": LUCT_AD, "southeast-asia": LUCT_AD, "africa-middle-east": LUCT_AD, workshop: LUCT_AD };

let bank = { answers: [] };
try {
  const p = [path.join(__dirname, "knowledge/answer_bank.json"), path.join(__dirname, "../public/insights/data/answer_bank.json")].find(f => fs.existsSync(f));
  if (p) bank = JSON.parse(fs.readFileSync(p, "utf8"));
} catch (e) { /* host falls back to hand-off */ }
const KEYS = {
  A1: ["marks", "grade", "gpa", "eligible", "requirement", "qualify", "entry", "enough"],
  A2: ["indian", "sri lank", "cbse", "a/l", "a level", "class 12", "percentage", "hsc"],
  A3: ["cost", "fee", "tuition", "price", "expensive", "afford", "living", "budget", "how much"],
  A4: ["work while", "part-time", "part time", "job while", "work during"],
  A5: ["after graduat", "graduate pass", "after i graduate", "job after", "stay after", "work after"],
  A6: ["fit in", "community", "culture", "friends", "safe", "church", "food", "lonely"],
  A7: ["scholarship", "discount", "funding", "financial aid", "bursary"],
  A8: ["trust", "legit", "genuine", "real", "reliable"],
};
function hostAnswer(text) {
  const t = " " + text.toLowerCase() + " ";
  let best = null, score = 0;
  for (const [id, words] of Object.entries(KEYS)) {
    const s = words.reduce((n, w) => n + (t.includes(w) ? 1 : 0), 0);
    if (s > score) { score = s; best = id; }
  }
  const a = best && (bank.answers || []).find(x => x.id === best);
  return a ? a.answer : null;
}

const BLOCK = /\b(fuck|shit|bitch|bastard|porn|nude|casino|bet365|crypto ?giveaway|onlyfans)\b/i;
const LINK = /(https?:\/\/|www\.)\S+/gi;
const ALLOWED_HOSTS = /(globaleducarealliance\.com|interactive-globe-widget\.web\.app|limkokwing\.net|educationmalaysia\.gov\.my)/i;
const lastPost = new Map();

function hashIp(req) {
  const ip = (req.headers["x-forwarded-for"] || req.ip || "").split(",")[0].trim();
  return crypto.createHash("sha256").update("gea-rooms:" + ip).digest("hex").slice(0, 16);
}
function clean(s, max) { return String(s || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
function statusOf(id, now) {
  const live = SLOTS.find(s => s.rooms.includes(id) && now >= Date.parse(s.start) && now < Date.parse(s.end));
  const next = SLOTS.filter(s => s.rooms.includes(id) && Date.parse(s.start) > now).sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];
  return { live: !!live, liveLabel: live ? live.label : null, next: next ? { label: next.label, start: next.start } : null };
}
async function isOff() {
  if (process.env.ROOMS_OFF === "1") return true;
  try { const d = await db().doc("config/rooms").get(); return !!(d.exists && d.data().off); } catch (e) { return false; }
}
function pub(doc) {
  const m = doc.data();
  return { id: doc.id, name: m.name, country: m.country || "", text: m.text, kind: m.kind, host: !!m.host, ts: m.ts };
}

function register(app) {
  const noCache = (req, res, next) => { res.set("Cache-Control", "no-store"); next(); };

  app.get("/api/rooms", noCache, async (req, res) => {
    const now = Date.now();
    const since = now - 30 * 60 * 1000;
    const out = await Promise.all(ROOMS.map(async r => {
      let recent = 0;
      try { recent = (await db().collection("rooms").doc(r.id).collection("messages").where("ts", ">", since).count().get()).data().count; } catch (e) { recent = 0; }
      return { ...r, ...statusOf(r.id, now), recent, sponsor: SPONSORS[r.id] || null };
    }));
    res.json({ rooms: out, off: await isOff(), now });
  });

  app.get("/api/rooms/:id/messages", noCache, async (req, res) => {
    const room = ROOMS.find(r => r.id === req.params.id);
    if (!room) return res.status(404).json({ error: "No such room" });
    const since = Number(req.query.since) || 0;
    try {
      const snap = await db().collection("rooms").doc(room.id).collection("messages").orderBy("ts", "desc").limit(120).get();
      const msgs = snap.docs.filter(d => !d.data().hidden).slice(0, 80).map(pub).filter(m => m.ts > since).reverse();
      res.json({ messages: msgs, ...statusOf(room.id, Date.now()) });
    } catch (e) {
      res.status(500).json({ error: "Rooms are not available right now" });
    }
  });

  app.post("/api/rooms/:id/messages", noCache, async (req, res) => {
   try {
    const room = ROOMS.find(r => r.id === req.params.id);
    if (!room) return res.status(404).json({ error: "No such room" });
    if (await isOff()) return res.status(503).json({ error: "Chat is paused for a moment" });
    const who = hashIp(req);
    const now = Date.now();
    if (lastPost.has(who) && now - lastPost.get(who) < 3000) return res.status(429).json({ error: "Please wait a moment before sending again" });
    const name = clean(req.body && req.body.name, 40);
    const country = clean(req.body && req.body.country, 40);
    let text = clean(req.body && req.body.text, 500);
    const kind = (req.body && req.body.kind) === "question" ? "question" : "chat";
    if (!name || !text) return res.status(400).json({ error: "Add your name and a message" });
    if (BLOCK.test(name) || BLOCK.test(text)) return res.status(400).json({ error: "Please keep the chat friendly" });
    text = text.replace(LINK, m => (ALLOWED_HOSTS.test(m) ? m : "[link removed]"));
    lastPost.set(who, now);
    const col = db().collection("rooms").doc(room.id).collection("messages");
    await col.add({ name, country, text, kind, ts: now, hidden: false, flags: 0, flaggedBy: [], who });
    if (kind === "question") {
      const ans = hostAnswer(text);
      await col.add({
        name: "GEA host", country: "", host: true, kind: "chat", ts: now + 1, hidden: false, flags: 0, flaggedBy: [], who: "host",
        text: ans ? `@${name} ${ans}` : `@${name} Thanks for your question. A GEA advisor will answer it here soon.`,
        needsHuman: !ans, question: text,
      });
    }
    res.json({ ok: true });
   } catch (e) {
    console.error("rooms post failed", e);
    res.status(500).json({ error: "Could not send right now" });
   }
  });

  app.post("/api/rooms/:id/flag", noCache, async (req, res) => {
    const room = ROOMS.find(r => r.id === req.params.id);
    const mid = clean(req.body && req.body.id, 64);
    if (!room || !mid) return res.status(400).json({ error: "Bad request" });
    const who = hashIp(req);
    const ref = db().collection("rooms").doc(room.id).collection("messages").doc(mid);
    try {
      await db().runTransaction(async t => {
        const d = await t.get(ref);
        if (!d.exists || d.data().host) return;
        const by = d.data().flaggedBy || [];
        if (by.includes(who)) return;
        const flags = (d.data().flags || 0) + 1;
        t.update(ref, { flags, flaggedBy: by.concat(who), hidden: flags >= 3 });
      });
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: "Could not flag" }); }
  });
}

module.exports = { register, ROOMS, SLOTS, hostAnswer };
