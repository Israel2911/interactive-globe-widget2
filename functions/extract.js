// Course-list extraction for the curriculum alignment tool (server-side, so the parsing rules stay private).
// Turns brochure / programme-structure text into a clean list of courses with codes, titles,
// credits and the year or semester they sit in. Rule-based: no paid AI service. Nothing is stored.

const dns = require("dns").promises;
const net = require("net");
const axios = require("axios");
const path = require("path");
let pdfjsP = null; // Mozilla pdf.js, loaded on first use
const FONTS = path.join(path.dirname(require.resolve("pdfjs-dist/package.json")), "standard_fonts") + path.sep;

const MAX_BYTES = 12 * 1024 * 1024;      // uploads
const MAX_LINK_BYTES = 40 * 1024 * 1024; // linked PDFs (image-heavy brochures)

// Course codes seen in partner documents: BUSI 285, BG 2001, CEN101, BBA1101, 221-411, 3405251, MKT-201.
const CODE = "(?:[A-Z]{2,5}[ -]?\\d{3,4}[A-Z]?|\\d{3}-\\d{3}|\\d{7})";
const CODE_RE = new RegExp("^(" + CODE + ")\\b");
const CODE_ANY = new RegExp("(?:(?<![A-Za-z])([A-Z]{2,5}[ -]?\\d{3,4}[A-Z]?)|(?<![A-Za-z0-9])(\\d{3}-\\d{3}|\\d{7}))(?=\\s)", "g");
// Credits at the end of a line: 3 | 3 credits | 3 cr | 3 s.h. | 3(3-0-6) | 3 (2 – 2 – 6) | (3)
const TAIL_CREDITS = /\s*\(?\b(\d(?:\.\d)?)\b\)?\s*(?:\(\s*\d+\s*-\s*\d+\s*-\s*\d+\s*\))?\s*(?:credits?|credit hours?|cr\.?|s\.\s?h\.?|sem(?:ester)?\.? hours?|units?|ects)?\.?\s*$/i;
const LEAD_CREDITS = /^\(\s*(\d(?:\.\d)?)\s*\)\s*/; // BUSI 101 (3) Introduction to Business
const TERM_RE = /\b(?:(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th)\s+(year|semester|term|trimester)|(year|semester|term|trimester|level)\s+(\d|one|two|three|four|five|i{1,3}|iv|v))\b/i;
const SECTION_RE = /^(general education|core|major|minor|required|elective|free elective|foundation|specialization|specialisation|concentration|professional|compulsory|common|cognate|language|english|mathematics|science)[\w\s&,/()-]{0,60}$/i;
const SKIP_RE = /^(total|course code|code|course title|title|credits?|page|choose|select|students|note|prerequisite|co-requisite|description)\b/i;

const clean = s => String(s || "")
  .replace(/[‐-―−]/g, "-")
  .replace(/[ \t]/g, " ")
  .replace(/[ ]{2,}/g, " ")
  .trim();

function termKey(line) {
  const m = line.match(TERM_RE);
  if (!m) return null;
  return clean(m[0]).replace(/\b\w/g, c => c.toUpperCase());
}

// Two-column layouts put two courses on one line ("BG 2001 English IV 3FIN 2700 Money ...").
function splitColumns(line) {
  const idx = [];
  let m;
  CODE_ANY.lastIndex = 0;
  while ((m = CODE_ANY.exec(line))) if (m.index > 0) idx.push(m.index);
  if (!idx.length) return [line];
  const parts = [];
  let start = 0;
  for (const i of idx) {
    const before = line.slice(start, i);
    // Only split when the text before the next code already looks like a full course (code + words).
    const b = before.trim(), afterCode = b.replace(CODE_RE, "").trim();
    if (CODE_RE.test(b) && (/[A-Za-z]{3}/.test(afterCode) || /^\(?\d(\.\d)?\)?$/.test(afterCode))) { parts.push(before); start = i; }
  }
  parts.push(line.slice(start));
  return parts.map(clean).filter(Boolean);
}

function titleOk(t) {
  if (!t || t.length < 3 || t.length > 110) return false;
  if (!/[A-Za-z]{3}/.test(t)) return false;
  if (/^(and|or|of|from|to)\b/i.test(t)) return false;
  if ((t.match(new RegExp(CODE, "g")) || []).length > 1) return false; // a list of codes, not a title
  return true;
}

function parseLine(line) {
  const m = line.match(CODE_RE);
  if (!m) return null;
  const code = m[1].replace(/\s+/g, " ").replace(/^([A-Z]+)(\d)/, "$1 $2");
  let rest = line.slice(m[0].length).replace(/^\s*[-–:|.]\s*/, "").trim();
  let credits = null;
  if (/^_{2,}|^_ _/.test(rest)) return null; // blank form line: "BUSI __________ 3"
  const lead = rest.match(LEAD_CREDITS);
  if (lead) { credits = Number(lead[1]); rest = rest.slice(lead[0].length); }
  else {
    // Checklist style: "BUSI 111 3" or "FNDN 102 3 Normally taken before year three." -> code and credits, no title.
    const bare = rest.match(/^(\d(?:\.\d)?)(?:\s+(?:s\.\s?h\.?|credits?|cr\.?))?(?:\s|$)/i);
    if (bare) { const n = Number(bare[1]); return n > 0 && n <= 12 ? { code, title: null, credits: n } : null; }
  }
  const tail = rest.match(TAIL_CREDITS);
  if (tail && tail.index > 2) { if (credits == null) credits = Number(tail[1]); rest = rest.slice(0, tail.index); }
  else if (credits == null) {
    // "Introduction to New Ventures 3 of the prerequisites (if any)": credits, then unrelated text.
    const mid = rest.match(/^(.*?[A-Za-z)])\s+(\d(?:\.\d)?)(?:\s*\(\s*\d+\s*-\s*\d+\s*-\s*\d+\s*\))?(?=\s+(?:[a-z(]|\d|-)|\s*$)/);
    if (mid) { credits = Number(mid[2]); rest = mid[1]; }
  }
  const title = clean(rest.replace(/\([A-Z .&]{3,}\)\s*$/, "").replace(/[\s,;:.-]+$/, "")); // drop "(INTER BUS LAW)" abbreviations
  if (!titleOk(title)) return null;
  if (credits != null && (credits <= 0 || credits > 12)) credits = null;
  return { code, title, credits };
}

function parseBlock(text) {
  const raw = clean(String(text || "").slice(0, 400000).replace(/\r/g, "")
    .replace(/-{4,}|_{6,}|={4,}/g, "\n") // ruled lines in printed study plans
    // A course code glued to the previous word or number ("completionMGT 3922", "3FIN 2700") starts a new line.
    .replace(/(?<=[a-z0-9)])(?=[A-Z]{2,5} ?\d{3,4}[A-Z]? [A-Z][a-z])/g, "\n")
    // So does a code in mid-line that is followed by a title.
    .replace(/ (?=[A-Z]{2,5} ?\d{3,4}[A-Z]? (?:[A-Z][a-z]|&))/g, "\n"));
  const lines = raw.split(/\n+/).map(clean).filter(Boolean);
  const courses = [];
  const seen = new Set();
  let term = null, section = null, year = null, sem = null;
  const ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, "1st": 1, "2nd": 2, "3rd": 3, "4th": 4, "5th": 5, one: 1, two: 2, three: 3, four: 4, five: 5, i: 1, ii: 2, iii: 3, iv: 4, v: 5 };
  const ordNum = (x) => (/^\d$/.test(x) ? Number(x) : ORD[String(x).toLowerCase()] || null);
  for (const line0 of lines) {
    if (line0.length < 70 && !CODE_RE.test(line0)) {
      const y = line0.match(/\b(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th)\s+year\b|\byear\s+(\d|one|two|three|four|five|i{1,3}|iv|v)\b/i);
      const se = line0.match(/\b(first|second|third|1st|2nd|3rd)\s+(?:semester|term|trimester)\b|\b(?:semester|term|trimester)\s+(\d|one|two|three|i{1,3})\b/i);
      if (y) { year = ordNum(y[1] || y[2]); sem = null; }
      if (se) sem = ordNum(se[1] || se[2]);
      if (y || se) term = [year && `Year ${year}`, sem && `Semester ${sem}`].filter(Boolean).join(" · ") || termKey(line0);
    }
    if (!CODE_RE.test(line0) && SECTION_RE.test(line0) && line0.length < 70) section = line0.replace(/\(?\d+\s*credits?\)?/i, "").trim();
    if (SKIP_RE.test(line0) && !CODE_RE.test(line0)) continue;
    if (/^(choose|select|any|or)\b/i.test(line0) || /\d{3}\s*,\s*\d{3}/.test(line0)) continue; // option lists, not the student's courses
    for (const part of splitColumns(line0)) {
      const c = parseLine(part);
      if (!c) continue;
      const key = c.code + "|" + String(c.title || "").toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      courses.push({ ...c, term, section });
    }
  }
  const head = lines.slice(0, 40).join("\n");
  const uniRe = /[A-Z][\w.'&-]*(?: [A-Z][\w.'&-]*){0,5} (?:University|College|Institute|Polytechnic)(?: of [A-Z][\w]+(?: [A-Z][\w]+)?)?|(?:University|College|Institute) of [A-Z][\w]+(?: [A-Z][\w]+)?/;
  const titled = head.split("\n").map(l => (l === l.toUpperCase() ? l.toLowerCase().replace(/\b\w/g, c => c.toUpperCase()).replace(/\bOf\b/g, "of") : l)).join("\n");
  const uni = (titled.match(uniRe) || raw.match(uniRe) || [])[0] || null;
  const program = (raw.match(/\b(Bachelor|Master|Diploma|Doctor|Associate|Certificate)\s+(?:of|in)\s+[A-Z][^\n]{3,90}/) || [])[0] || null;
  // A code that also appears with a title elsewhere keeps the titled entry only.
  const titledCodes = new Set(courses.filter(c => c.title).map(c => c.code));
  for (let i = courses.length - 1; i >= 0; i--) if (!courses[i].title && titledCodes.has(courses[i].code)) courses.splice(i, 1);
  const withCredits = courses.filter(c => c.credits != null);
  const named = courses.filter(c => c.title);
  // Level: from the program title first, then from course numbering (100-400 undergraduate, 500+ postgraduate).
  const progText = (raw.match(/\b(Bachelor|Master|Doctor|PhD|MBA|Diploma|Certificate|Associate|Foundation)\b/i) || [])[1] || "";
  const nums = courses.map(c => Number((c.code.match(/(\d{3,4})/) || [])[1])).filter(Boolean).map(n => (n >= 1000 ? Math.floor(n / 1000) * 100 : Math.floor(n / 100) * 100));
  const pgShare = nums.length ? nums.filter(n => n >= 500).length / nums.length : 0;
  const level = /master|doctor|phd|mba/i.test(progText) ? "Postgraduate" : /diploma|certificate|associate|foundation/i.test(progText) ? "Diploma / certificate" :
    /bachelor/i.test(progText) ? "Undergraduate" : nums.length >= 3 ? (pgShare > 0.5 ? "Postgraduate" : "Undergraduate") : null;
  // Is this a usable course list? Marketing brochures and code-only checklists are not.
  const missing = [];
  if (named.length < 3) missing.push("course names");
  if (named.length && withCredits.length / courses.length < 0.5) missing.push("credit weightage");
  if (!level) missing.push("level (undergraduate, postgraduate or diploma)");
  const quality = named.length < 3 ? "reject" : missing.length ? "partial" : "good";
  return {
    level,
    quality,
    missing,
    university: uni ? clean(uni) : null,
    program: program ? clean(program).replace(/\s*\(.*$/, "").slice(0, 100) : null,
    courses: courses.slice(0, 200),
    stats: {
      courses: courses.length,
      withCredits: withCredits.length,
      totalCredits: withCredits.reduce((s, c) => s + c.credits, 0),
      terms: [...new Set(courses.map(c => c.term).filter(Boolean))],
      withoutTitles: courses.filter(c => !c.title).length,
    },
  };
}

function htmlToText(html) {
  return String(html)
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|div|li|tr|h\d|br|section|article|td|th)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}

async function textFromBuffer(buf, hint) {
  const isPdf = buf.slice(0, 5).toString("latin1") === "%PDF-" || /pdf/i.test(hint || "");
  if (isPdf) {
    const pdfjs = await (pdfjsP || (pdfjsP = import("pdfjs-dist/legacy/build/pdf.mjs")));
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), standardFontDataUrl: FONTS, isEvalSupported: false, disableFontFace: true, verbosity: 0 }).promise;
    const pages = Math.min(doc.numPages, 60);
    let text = "";
    for (let i = 1; i <= pages; i++) {
      const content = await (await doc.getPage(i)).getTextContent();
      // Rebuild lines from text positions: a new line whenever the baseline moves.
      let lastY = null;
      for (const it of content.items) {
        if (!("str" in it)) continue;
        const y = Math.round(it.transform[5]);
        if (lastY !== null) text += Math.abs(y - lastY) > 2 ? "\n" : (it.str.startsWith(" ") ? "" : " ");
        text += it.str; lastY = y;
      }
      text += "\n";
    }
    await doc.destroy();
    return { text, kind: "pdf", pages: doc.numPages };
  }
  const s = buf.toString("utf8");
  if (/<html|<body|<div|<table/i.test(s.slice(0, 5000))) return { text: htmlToText(s), kind: "html" };
  return { text: s, kind: "text" };
}

// Only fetch public web addresses (no internal or private networks).
async function assertPublicUrl(u) {
  let url;
  try { url = new URL(u); } catch (e) { throw new Error("That link isn't a valid web address."); }
  if (!/^https?:$/.test(url.protocol)) throw new Error("Use an http or https link.");
  const host = url.hostname;
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  for (const { address } of addrs) {
    if (/^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1|fc|fd|fe80)/i.test(address)) throw new Error("That address can't be fetched.");
  }
  return url.toString();
}

async function fetchUrl(u) {
  const url = await assertPublicUrl(u);
  const res = await axios.get(url, { responseType: "arraybuffer", maxContentLength: MAX_LINK_BYTES, timeout: 20000, maxRedirects: 4,
    headers: { "User-Agent": "Mozilla/5.0 (compatible; REAL-Engine/1.0; +https://interactive-globe-widget.web.app/align/)" } });
  return textFromBuffer(Buffer.from(res.data), res.headers["content-type"]);
}

async function extract(body) {
  let src;
  if (body.url) src = await fetchUrl(String(body.url).trim());
  else if (body.file) {
    const b64 = String(body.file).replace(/^data:[^,]*,/, "");
    const buf = Buffer.from(b64, "base64");
    if (!buf.length) throw new Error("The file was empty.");
    if (buf.length > MAX_BYTES) throw new Error("Files up to 12 MB, please. For bigger brochures, paste a link instead.");
    src = await textFromBuffer(buf, body.mime || body.filename);
  } else if (body.text) src = { text: String(body.text).slice(0, 400000), kind: body.ocr ? "image" : "text" };
  else throw new Error("Upload a file, paste a link or paste text.");
  const parsed = parseCourseText(src.text);
  if (!parsed.university && body.url) { try { parsed.source_site = new URL(body.url).hostname.replace(/^www\./, ""); } catch (e) {} }
  return { source: { kind: src.kind, pages: src.pages || null, characters: (src.text || "").length }, ...parsed, ...(body.debug === "raw-text" && body.url ? { rawText: String(src.text).slice(0, 12000) } : {}) };
}

// A document can hold several programs (a catalogue or faculty brochure): split on program headings
// and read each one on its own, with its own level.
const PROGRAM_HEAD = /^(?:(?:the\s+)?(?:bachelor|master|doctor|graduate diploma|postgraduate diploma|advanced diploma|diploma|graduate certificate|certificate|associate)\s+(?:of|in)\s+[A-Z][^\n]{2,110}|(?:MBA|BBA|BSc|BA|MSc|MA|BEng|BBus)\b[^\n]{0,90}|(?:bachelor|master)'?s?\s+(?:degree\s+)?(?:program(?:me)?)?\s+in\s+[A-Z][^\n]{2,90})$/i;
function parseCourseText(text) {
  const all = parseBlock(text);
  const lines = String(text || "").replace(/\r/g, "").split(/\n/);
  const blocks = [];
  let cur = { head: null, lines: [] };
  // Running page headers ("BBA(Bilingual)_V.69.2" on every page) are not program headings.
  const counts = {};
  for (const l of lines) { const t = clean(l); if (t) counts[t] = (counts[t] || 0) + 1; }
  for (const l of lines) {
    const t = clean(l);
    if (t.length < 130 && PROGRAM_HEAD.test(t) && !CODE_RE.test(t) && counts[t] < 3 && !/_v\.?\d|\bpage\b/i.test(t)) {
      if (cur.lines.some(x => CODE_RE.test(clean(x)))) blocks.push(cur);
      cur = { head: t, lines: [l] };
      continue;
    }
    cur.lines.push(l);
  }
  blocks.push(cur);
  let programs = blocks.map(b => {
    const r = parseBlock(b.lines.join("\n"));
    return { name: b.head ? clean(b.head).replace(/\s*\(.*$/, "").slice(0, 110) : (r.program || all.program || "Program"), level: r.level || all.level,
      quality: r.quality, missing: r.missing, courses: r.courses, stats: r.stats };
  }).filter(p => p.courses.filter(c => c.title).length >= 2);
  if (!programs.length) programs = [{ name: all.program || "Program", level: all.level, quality: all.quality, missing: all.missing, courses: all.courses, stats: all.stats }];
  return { ...all, programs: programs.slice(0, 40) };
}

module.exports = { extract, parseCourseText };
