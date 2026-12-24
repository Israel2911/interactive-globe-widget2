// functions/index.js

const { onRequest } = require("firebase-functions/v2/https");
const logger = require("firebase-functions/logger");

const express = require("express");
const axios = require("axios");
const session = require("express-session");
const cookieParser = require("cookie-parser");
const multer = require("multer");
const url = require("url");
const jwt = require("jsonwebtoken");
const cors = require("cors");
const fs = require("fs");

// In‑memory notifications store
const pendingNotifications = {};

const wixAccountId = process.env.WIX_ACCOUNT_ID;
const wixApiKey = process.env.WIX_API_KEY;

// Shared with Wix (Secrets Manager: GLOBE_JWT_SECRET). Set via functions/.env at deploy.
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error("JWT_SECRET is not set");

const app = express();

// === CRITICAL FIX: Trust proxy for Functions / Cloud Run ===
app.set("trust proxy", 1);

// === CORS (same as server.js) ===
app.use(
  cors({
    origin: [
      "https://rajaratnams.wixsite.com",
      "https://interactive-globe-widget.web.app",
      "https://interactive-globe-widget.firebaseapp.com",
      "https://www.globaleducarealliance.com",
      "https://globaleducarealliance-com.filesusr.com",
    ],
    credentials: true,
  })
);

// ADD THIS BLOCK DIRECTLY UNDER THE CORS CALL
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (
    origin === "https://www.globaleducarealliance.com" ||
    origin === "https://globaleducarealliance-com.filesusr.com"
  ) {
    res.header("Access-Control-Allow-Origin", origin);
    res.header("Access-Control-Allow-Credentials", "true");
    res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.header("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  }
  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }
  next();
});

// === MIDDLEWARE SETUP ===
app.use(express.json({ limit: "16mb" }));
app.use(cookieParser());

// === SESSION SETUP ===
app.use(
  session({
    secret: JWT_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: true,
      httpOnly: true,
      sameSite: "none",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    },
  })
);


// === STATIC FILES (will serve from functions dir) ===
app.use(
  express.static(".", {
    setHeaders: (res, path) => {
      if (path.endsWith(".js")) {
        res.setHeader("Content-Type", "application/javascript");
      }
      res.setHeader("Cache-Control", "no-cache");
    },
  })
);

// === NO-CACHE MIDDLEWARE ===
const noCache = (req, res, next) => {
  res.set({
    "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    Pragma: "no-cache",
    Expires: "0",
    "Surrogate-Control": "no-store",
  });
  next();
};

// === URL ENCRYPTION HELPERS ===
function encryptUrl(realUrl, additionalData = {}) {
  if (!realUrl || realUrl === "#") return realUrl;

  const token = jwt.sign(
    {
      realUrl: realUrl,
      ...additionalData,
      timestamp: Date.now(),
    },
    JWT_SECRET,
    { expiresIn: "1h" }
  );

  return `/api/link/${token}`;
}

function encryptLinksInObject(obj) {
  if (!obj) return obj;

  const encrypted = { ...obj };

  if (encrypted.programLink) {
    encrypted.programLink = encryptUrl(encrypted.programLink, {
      university: encrypted.university,
      programName: encrypted.programName,
      type: "program",
    });
  }
  if (encrypted.applyLink) {
    encrypted.applyLink = encryptUrl(encrypted.applyLink, {
      university: encrypted.university,
      type: "apply",
    });
  }
  if (encrypted.erasmusLink) {
    encrypted.erasmusLink = encryptUrl(encrypted.erasmusLink, {
      university: encrypted.university,
      type: "erasmus",
    });
  }
  if (encrypted.researchLink) {
    encrypted.researchLink = encryptUrl(encrypted.researchLink, {
      university: encrypted.university,
      type: "research",
    });
  }

  return encrypted;
}

// === DATA ARRAYS & CONFIGS (copied exactly from server.js) ===
const shown = arr => { const v = arr.filter(x => x && !x.hidden); while (v.length < arr.length) v.push(null); return v; };

const europeContent = [
  { university: "Lund University", logo: "https://static.wixstatic.com/shapes/d77f36_7c40326685644bb5a448805013b27d08.svg", erasmusLink: "https://www.lunduniversity.lu.se/international-opportunities/exchange-studies", programName: "Degree-Seeking", programLink: "https://www.lunduniversity.lu.se/admissions/study-lund-university/what-can-i-study", applyLink: "https://rajaratnams.wixsite.com/global-educare-allia/applicationform2?partner=Lund" },
  { university: "Lund University", logo: "https://static.wixstatic.com/shapes/d77f36_7c40326685644bb5a448805013b27d08.svg", erasmusLink: "https://www.lunduniversity.lu.se/international-opportunities/exchange-studies", programName: "Exchange &\nSummer", programLink: "https://www.lunduniversity.lu.se/international-opportunities/exchange-studies", applyLink: "https://rajaratnams.wixsite.com/global-educare-allia/applicationform2?partner=Lund" },
  { university: "Stockholm University", logo: "https://static.wixstatic.com/media/d77f36_4f1b767555074fa3a2f381fff1b372d0~mv2.jpeg", erasmusLink: "https://www.su.se/english/education/exchange-students/", programName: "Degree-Seeking", programLink: "https://www.su.se/english/education/top-reasons-to-choose-su/our-courses-and-programmes", applyLink: "https://rajaratnams.wixsite.com/global-educare-allia/applicationform2?partner=Stockholm" },
  { university: "Stockholm University", logo: "https://static.wixstatic.com/media/d77f36_4f1b767555074fa3a2f381fff1b372d0~mv2.jpeg", erasmusLink: "https://www.su.se/english/education/exchange-students/", programName: "Exchange", programLink: "https://www.su.se/english/education/exchange-students/", applyLink: "https://rajaratnams.wixsite.com/global-educare-allia/applicationform2?partner=Stockholm" },
  { university: "Uppsala University", logo: "https://static.wixstatic.com/media/d77f36_0971a88e7f7e43128b59d4477aa4ded7~mv2.jpg", erasmusLink: "https://www.uu.se/en/study/exchange-studies", programName: "Master's", programLink: "https://www.uu.se/en/study/masters-studies/masters-programmes", applyLink: "https://rajaratnams.wixsite.com/global-educare-allia/applicationform2?partner=Uppsala" },
  { university: "Uppsala University", logo: "https://static.wixstatic.com/media/d77f36_0971a88e7f7e43128b59d4477aa4ded7~mv2.jpg", erasmusLink: "https://www.uu.se/en/study/exchange-studies", programName: "Exchange", programLink: "https://www.uu.se/en/study/exchange-studies", applyLink: "https://rajaratnams.wixsite.com/global-educare-allia/applicationform2?partner=Uppsala" },
  { hidden: true, hiddenReason: "Contact from 2025, not followed up for about a year; Sunny to email before switching on (20 Dec 2026)", university: "University of Passau", logo: "https://static.wixstatic.com/shapes/d77f36_467b1d2eed4042eab43fdff25124915b.svg", erasmusLink: "https://www.uni-passau.de/en/incoming-exchange-students", programName: "Degree-Seeking", programLink: "https://www.uni-passau.de/en/international/coming-to-passau/coming-to-passau-as-degree-seeking-student", applyLink: "https://www.globaleducarealliance.com/6?partner=Passau", researchLink: "https://www.uni-passau.de/en/international/going-abroad/research-and-teaching-sta" },
  { hidden: true, hiddenReason: "Contact from 2025, not followed up for about a year; Sunny to email before switching on (20 Dec 2026)", university: "University of Passau", logo: "https://static.wixstatic.com/shapes/d77f36_467b1d2eed4042eab43fdff25124915b.svg", erasmusLink: "https://www.uni-passau.de/en/incoming-exchange-students", programName: "Exchange", programLink: "https://www.uni-passau.de/en/incoming-exchange-students", applyLink: "https://www.globaleducarealliance.com/6?partner=Passau", researchLink: "https://www.uni-passau.de/en/international/going-abroad/research-and-teaching-sta" },
  null,
  null,
  { hidden: true, hiddenReason: "Contact from 2025, not followed up for about a year; Sunny to email before switching on (20 Dec 2026)", university: "ICES", logo: "https://static.wixstatic.com/media/d77f36_c11cec0bd94f4ab7a1b611cecb9e90cb~mv2.png", erasmusLink: "https://ices.fr/linternational/erasmus/", programName: "Full Degree", programLink: "https://ices-university.com/studies/", applyLink: "https://www.globaleducarealliance.com/6?partner=ICES" },
  { hidden: true, hiddenReason: "Contact from 2025, not followed up for about a year; Sunny to email before switching on (20 Dec 2026)", university: "ICES", logo: "https://static.wixstatic.com/media/d77f36_c11cec0bd94f4ab7a1b611cecb9e90cb~mv2.png", erasmusLink: "https://ices.fr/linternational/erasmus/", programName: "Mobility", programLink: "https://ices-university.com/mobility/incoming/", applyLink: "https://www.globaleducarealliance.com/6?partner=ICES" },
  null,
  null,
  { hidden: true, hiddenReason: "Contact from 2025, not followed up for about a year; Sunny to email before switching on (20 Dec 2026)", university: "Université Catholique de Lille", logo: "https://static.wixstatic.com/media/d77f36_009f964ce876419f9391e6a604f9257c~mv2.png", erasmusLink: "https://www.univ-catholille.fr/en/exchange-programs-academic-calendars", programName: "Exchange", programLink: "https://www.univ-catholille.fr/en/exchange-programs-academic-calendars", applyLink: "https://www.globaleducarealliance.com/6?partner=Lille", researchLink: "https://www.univ-catholille.fr/en/research-presentation/" },
  { hidden: true, hiddenReason: "Contact from 2025, not followed up for about a year; Sunny to email before switching on (20 Dec 2026)", university: "Université Catholique de Lille", logo: "https://static.wixstatic.com/media/d77f36_009f964ce876419f9391e6a604f9257c~mv2.png", erasmusLink: "https://www.univ-catholille.fr/en/exchange-programs-academic-calendars", programName: "Summer Program", programLink: "https://www.univ-catholille.fr/en/lille-programs/lille-european-summer-program/", applyLink: "https://www.globaleducarealliance.com/6?partner=Lille", researchLink: "https://www.univ-catholille.fr/en/research-presentation/" },
  null,
  null,
  { hidden: true, hiddenReason: "Contact from 2025, not followed up for about a year; Sunny to email before switching on (20 Dec 2026)", university: "IRCOM", logo: "https://static.wixstatic.com/media/d77f36_592f23b64ee44211abcb87444198e26a~mv2.jpg", erasmusLink: "https://www.ircom.fr/partir/", programName: "Master\nHumanitarian", programLink: "https://www.ircom.fr/formations/master-humanitaire/", applyLink: "https://www.globaleducarealliance.com/6?partner=IRCOM", researchLink: "https://www.ircom.fr/laborem/" },
  { hidden: true, hiddenReason: "Contact from 2025, not followed up for about a year; Sunny to email before switching on (20 Dec 2026)", university: "IRCOM", logo: "https://static.wixstatic.com/media/d77f36_592f23b64ee44211abcb87444198e26a~mv2.jpg", erasmusLink: "https://www.ircom.fr/partir/", programName: "Mobility", programLink: "https://www.ircom.fr/partir/", applyLink: "https://www.globaleducarealliance.com/6?partner=IRCOM", researchLink: "https://www.ircom.fr/laborem/" },
  null,
  { hidden: true, hiddenReason: "Contact from 2025, not followed up for about a year; Sunny to email before switching on (20 Dec 2026)", university: "KATHO-NRW", logo: "https://static.wixstatic.com/shapes/d77f36_b6a110be4758449f8537733a427f2dba.svg", erasmusLink: "https://katho-nrw.de/en/international/erasmus", programName: "Int'l Studies", programLink: "https://katho-nrw.de/en/international/international-studies", applyLink: "https://www.globaleducarealliance.com/6?partner=KATHO-NRW", researchLink: "https://katho-nrw.de/en/international/international-research" },
  { hidden: true, hiddenReason: "Contact from 2025, not followed up for about a year; Sunny to email before switching on (20 Dec 2026)", university: "KATHO-NRW", logo: "https://static.wixstatic.com/shapes/d77f36_b6a110be4758449f8537733a427f2dba.svg", erasmusLink: "https://katho-nrw.de/en/international/erasmus", programName: "Study Abroad", programLink: "https://katho-nrw.de/en/international/international-studies/students-at-the-catholic-university-of-applied-sciences-studying-abroad", applyLink: "https://www.globaleducarealliance.com/6?partner=KATHO-NRW", researchLink: "https://www.univ-catholille.fr/en/research-presentation/" },
  { hidden: true, hiddenReason: "Contact from 2025, not followed up for about a year; Sunny to email before switching on (20 Dec 2026)", university: "TSI", logo: "https://static.wixstatic.com/media/d77f36_1992247272bb4d55a3cac5060abec418~mv2.jpeg", erasmusLink: "https://tsi.lv/future-students/international/", programName: "Int'l Students", programLink: "https://tsi.lv/future-students/international/", applyLink: "https://www.globaleducarealliance.com/6?partner=TSI" },
  { hidden: true, hiddenReason: "Contact from 2025, not followed up for about a year; Sunny to email before switching on (20 Dec 2026)", university: "TSI", logo: "https://static.wixstatic.com/media/d77f36_1992247272bb4d55a3cac5060abec418~mv2.jpeg", erasmusLink: "https://tsi.lv/future-students/international/", programName: "Innovation", programLink: "https://tsi.lv/research/innovation-knowledge-transfer/", applyLink: "https://www.globaleducarealliance.com/6?partner=TSI" },
  { hidden: true, hiddenReason: "Contact from 2025, not followed up for about a year; Sunny to email before switching on (20 Dec 2026)", university: "INSEEC", logo: "https://static.wixstatic.com/media/d77f36_66d4c88c4ebb4b7da6cacaed57178165~mv2.webp", erasmusLink: "https://www.inseec.com/en/erasmus/", programName: "Exchanges", programLink: "https://www.inseec.com/en/academic-exchanges/", applyLink: "https://www.globaleducarealliance.com/6?partner=INSEEC" },
  null
];

const newThailandContent = [
  { university: "Assumption University", logo: "https://static.wixstatic.com/media/d77f36_7dd03d8eefa54bc8a73c18f0a7f35230~mv2.png", programName: "Undergraduate Business (BBA)", programLink: "https://simba.au.edu/", applyLink: "https://www.globaleducarealliance.com/blank-8?partner=TWU" },
  { university: "Assumption University", logo: "https://static.wixstatic.com/media/d77f36_7dd03d8eefa54bc8a73c18f0a7f35230~mv2.png", programName: "Master of Business Administration (MBA)", programLink: "https://simba.au.edu/", applyLink: "https://www.globaleducarealliance.com/blank-8?partner=TWU" },
  { university: "Assumption University", logo: "https://static.wixstatic.com/media/d77f36_7dd03d8eefa54bc8a73c18f0a7f35230~mv2.png", programName: "Study Abroad / Exchange", programLink: "https://oia.au.edu/comingtoau", applyLink: "https://www.globaleducarealliance.com/blank-8?partner=TWU" },
  { university: "Bangkok University", logo: "https://static.wixstatic.com/media/d77f36_5d91110e0e094c799bb3647dbcbaa590~mv2.jpg", programName: "Innovative Media Production", programLink: "https://www.bu.ac.th/en/international-programs/innovative-media-production", applyLink: "https://www.globaleducarealliance.com/blank-8?partner=TWU" },
  { university: "Bangkok University", logo: "https://static.wixstatic.com/media/d77f36_5d91110e0e094c799bb3647dbcbaa590~mv2.jpg", programName: "Media & Communication", programLink: "https://www.bu.ac.th/en/international-programs/media-communication", applyLink: "https://www.globaleducarealliance.com/blank-8?partner=TWU" },
  { university: "Bangkok University", logo: "https://static.wixstatic.com/media/d77f36_5d91110e0e094c799bb3647dbcbaa590~mv2.jpg", programName: "Innovation Management (MBA)", programLink: "https://www.bu.ac.th/en/international-programs/mba-i", applyLink: "https://www.globaleducarealliance.com/blank-8?partner=TWU" },
  { university: "Siam University", logo: "https://static.wixstatic.com/media/d77f36_69fce6d5825e467a88fc02a01b416cf7~mv2.png", programName: "Bachelor of Business Admin. (BBA)", programLink: "https://inter.siam.edu/international-business-administration/", applyLink: "https://www.globaleducarealliance.com/blank-8?partner=TWU" },
  { university: "Siam University", logo: "https://static.wixstatic.com/media/d77f36_69fce6d5825e467a88fc02a01b416cf7~mv2.png", programName: "Master of Business Admin. (MBA)", programLink: "https://inter.siam.edu/international-masters-in-business-administration/", applyLink: "https://www.globaleducarealliance.com/blank-8?partner=TWU" },
  { university: "Siam University", logo: "https://static.wixstatic.com/media/d77f36_69fce6d5825e467a88fc02a01b416cf7~mv2.png", programName: "Semester Abroad / Exchange", programLink: "https://inter.siam.edu/international-masters-in-business-administration/", applyLink: "https://www.globaleducarealliance.com/blank-8?partner=TWU" },
  { university: "International Community School (ICS) Bangkok", logo: "https://images.squarespace-cdn.com/content/v1/67ca3cd75dafe72a1e9b1e77/d4d6f5c9-46f9-4a8e-b94f-76caa31b922d/ICS+Logo+500px+x+300px.png", programName: "International\nSchool Partner", programLink: "https://www.ics.ac.th/discover", applyLink: "https://www.globaleducarealliance.com/blank-8?partner=ICS" },
  null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null
];

const canadaContent = [
  { university: "Trinity Western University", logo: "https://static.wixstatic.com/media/d77f36_b14379dfcff54ffcad6ed7b604debd6f~mv2.png", programName: "BSN", programLink: "https://www.twu.ca/academics/school-nursing/nursing-bsn", applyLink: "https://www.globaleducarealliance.com/blank-8?partner=TWU" },
  { university: "Trinity Western University", logo: "https://static.wixstatic.com/media/d77f36_b14379dfcff54ffcad6ed7b604debd6f~mv2.png", programName: "MSN", programLink: "https://www.twu.ca/academics/school-nursing/nursing-msn", applyLink: "https://www.globaleducarealliance.com/blank-8?partner=TWU" },
  { university: "Trinity Western University", logo: "https://static.wixstatic.com/media/d77f36_b14379dfcff54ffcad6ed7b604debd6f~mv2.png", programName: "Biotechnology", programLink: "https://www.twu.ca/academics/faculty-natural-applied-sciences/biotechnology", applyLink: "https://www.globaleducarealliance.com/blank-8?partner=TWU" },
  { university: "Trinity Western University", logo: "https://static.wixstatic.com/media/d77f36_b14379dfcff54ffcad6ed7b604debd6f~mv2.png", programName: "Computing Science", programLink: "https://www.twu.ca/academics/faculty-natural-applied-sciences/computing-science", applyLink: "https://www.globaleducarealliance.com/blank-8?partner=TWU" },
  { university: "Trinity Western University", logo: "https://static.wixstatic.com/media/d77f36_b14379dfcff54ffcad6ed7b604debd6f~mv2.png", programName: "MA in Leadership", programLink: "https://www.twu.ca/academics/graduate-studies/leadership-ma", applyLink: "https://www.globaleducarealliance.com/blank-8?partner=TWU" },
  { university: "Trinity Western University", logo: "https://static.wixstatic.com/media/d77f36_b14379dfcff54ffcad6ed7b604debd6f~mv2.png", programName: "MBA", programLink: "https://www.twu.ca/academics/school-business/master-business-administration", applyLink: "https://www.globaleducarealliance.com/blank-8?partner=TWU" },
  { university: "Trinity Western University", logo: "https://static.wixstatic.com/media/d77f36_b14379dfcff54ffcad6ed7b604debd6f~mv2.png", programName: "BBA", programLink: "https://www.twu.ca/academics/school-business/bachelor-business-administration", applyLink: "https://www.globaleducarealliance.com/blank-8?partner=TWU" },
  { university: "Corpus Christi–St. Mark's", logo: "https://static.wixstatic.com/media/d77f36_a17547febaaf4de9bde31d80491ddad3~mv2.png", programName: "Running Start\nDual Credit", programLink: "https://corpuschristi.ca/", applyLink: "https://www.globaleducarealliance.com/blank-8?partner=CorpusChristi" },
  { university: "Corpus Christi–St. Mark's", logo: "https://static.wixstatic.com/media/d77f36_a17547febaaf4de9bde31d80491ddad3~mv2.png", programName: "English\nBridge", programLink: "https://corpuschristi.ca/", applyLink: "https://www.globaleducarealliance.com/blank-8?partner=CorpusChristi" },
  { university: "Corpus Christi–St. Mark's", logo: "https://static.wixstatic.com/media/d77f36_a17547febaaf4de9bde31d80491ddad3~mv2.png", programName: "UBC\nTransfer Year", programLink: "https://corpuschristi.ca/", applyLink: "https://www.globaleducarealliance.com/blank-8?partner=CorpusChristi" },
  { university: "Corpus Christi–St. Mark's", logo: "https://static.wixstatic.com/media/d77f36_a17547febaaf4de9bde31d80491ddad3~mv2.png", programName: "Associate\nof Arts", programLink: "https://corpuschristi.ca/", applyLink: "https://www.globaleducarealliance.com/blank-8?partner=CorpusChristi" }
];

const ukContent = [
  { university: "Cardiff University", logo: "https://static.wixstatic.com/media/d77f36_b277c95008c942e6877fff8631e8bc3a~mv2.avif", programName: "Business & Management", programLink: "https://www.cardiff.ac.uk/study/postgraduate/taught/courses", applyLink: "https://www.globaleducarealliance.com/6?partner=Cardiff" },
  { university: "Cardiff University", logo: "https://static.wixstatic.com/media/d77f36_b277c95008c942e6877fff8631e8bc3a~mv2.avif", programName: "Healthcare & Nursing", programLink: "https://www.cardiff.ac.uk/study/postgraduate/taught/courses", applyLink: "https://www.globaleducarealliance.com/6?partner=Cardiff" },
  { university: "Cardiff University", logo: "https://static.wixstatic.com/media/d77f36_b277c95008c942e6877fff8631e8bc3a~mv2.avif", programName: "Public Policy", programLink: "https://www.cardiff.ac.uk/study/postgraduate/taught/courses", applyLink: "https://www.globaleducarealliance.com/6?partner=Cardiff" },
  { university: "Liverpool Hope University", logo: "https://static.wixstatic.com/media/d77f36_a723456d47c74ab5a85d81c4e7030ff7~mv2.jpg", programName: "Education", programLink: "https://www.hope.ac.uk/postgraduate/postgraduatecourses/", applyLink: "https://www.globaleducarealliance.com/6?partner=LiverpoolHope" },
  { university: "Liverpool Hope University", logo: "https://static.wixstatic.com/media/d77f36_a723456d47c74ab5a85d81c4e7030ff7~mv2.jpg", programName: "Business", programLink: "https://www.hope.ac.uk/postgraduate/postgraduatecourses/", applyLink: "https://www.globaleducarealliance.com/6?partner=LiverpoolHope" },
  { university: "Nottingham Trent University", logo: "https://static.wixstatic.com/media/d77f36_86cb424c04934227905daf03395fc3b1~mv2.png", programName: "Global\nPartnerships", programLink: "https://www.ntu.ac.uk/", applyLink: "https://www.globaleducarealliance.com/6?partner=NTU" },
  { university: "University of Exeter", logo: "https://static.wixstatic.com/shapes/d77f36_ae3db739ffe74de88cd658a3878c5c9c.svg", programName: "Medicine", programLink: "https://www.exeter.ac.uk/undergraduate/courses/medicine/", applyLink: "https://www.globaleducarealliance.com/6?partner=Exeter" },
  { university: "University of Exeter", logo: "https://static.wixstatic.com/shapes/d77f36_ae3db739ffe74de88cd658a3878c5c9c.svg", programName: "Law", programLink: "https://www.exeter.ac.uk/undergraduate/courses/law/", applyLink: "https://www.globaleducarealliance.com/6?partner=Exeter" },
  { university: "UK Students Abroad", logo: "https://static.wixstatic.com/media/d77f36_0be7efbfceee4b359a597935c2851fd3~mv2.jpg", programName: "Study in SG", programLink: "https://www.globaleducarealliance.com/blank-16", applyLink: "https://www.globaleducarealliance.com/blank-26" },
  null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null
];

// Entries with hidden: true stay on file but are not shown to anyone (e.g. a partner whose MOU isn't signed yet).
// Remove "hidden: true" from an entry to switch it back on.

const usaContent = [
  { hidden: true, hiddenReason: "MOU in progress; switch on when signed (Sunny, 18 Dec 2026)", university: "St. Mary's University", logo: "https://static.wixstatic.com/media/d77f36_8fda624fd9634997a589119b22051ac8~mv2.png", programName: "STEM\nPrograms", programLink: "https://www.stmarytx.edu/academics/programs/computer-science/", applyLink: "https://www.globaleducarealliance.com/6?partner=StMarysUniversity" },
  { hidden: true, hiddenReason: "MOU in progress; switch on when signed (Sunny, 18 Dec 2026)", university: "St. Mary's University", logo: "https://static.wixstatic.com/media/d77f36_8fda624fd9634997a589119b22051ac8~mv2.png", programName: "Int'l Services", programLink: "https://www.stmarytx.edu/campuslife/international/", applyLink: "https://www.globaleducarealliance.com/6?partner=StMarysUniversity" },
  { hidden: true, hiddenReason: "No MOU yet; switch on when signed (Sunny, 18 Dec 2026)", university: "California Baptist University", logo: "https://static.wixstatic.com/shapes/d77f36_efa51305eeef47e2b02a13e35d17e251.svg", programName: "STEM\nDegrees", programLink: "https://calbaptist.edu/admissions-aid/international/stem", applyLink: "https://www.globaleducarealliance.com/6?partner=CaliforniaBaptistUniversity" },
  { hidden: true, hiddenReason: "No MOU yet; switch on when signed (Sunny, 18 Dec 2026)", university: "California Baptist University", logo: "https://static.wixstatic.com/shapes/d77f36_efa51305eeef47e2b02a13e35d17e251.svg", programName: "Int'l Exchange", programLink: "https://calbaptist.edu/admissions-aid/international/international-programs/", applyLink: "https://www.globaleducarealliance.com/6?partner=CaliforniaBaptistUniversity" },
  { university: "LeTourneau University", logo: "https://static.wixstatic.com/media/d77f36_2f89b58cab8349eabfafae4ee16e68a2~mv2.png", programName: "Aviation", programLink: "https://www.letu.edu/academics/aviation/index.html", applyLink: "https://www.globaleducarealliance.com/6?partner=LeTourneauUniversity" },
  { university: "LeTourneau University", logo: "https://static.wixstatic.com/media/d77f36_2f89b58cab8349eabfafae4ee16e68a2~mv2.png", programName: "Engineering", programLink: "https://www.letu.edu/academics/engineering/index.html", applyLink: "https://www.globaleducarealliance.com/6?partner=LeTourneauUniversity" },
  { university: "Trinity International University (TIU Global)", logo: "https://static.wixstatic.com/media/d77f36_877a03b93d3a4789bfefa6868dd2af60~mv2.png", programName: "Online\nDegrees", programLink: "https://catalog.tiu.edu/university/programs/", applyLink: "https://www.globaleducarealliance.com/6?partner=TIUGlobal" },
  { university: "Trinity International University (TIU Global)", logo: "https://static.wixstatic.com/media/d77f36_877a03b93d3a4789bfefa6868dd2af60~mv2.png", programName: "MA in\nLeadership", programLink: "https://catalog.tiu.edu/university/programs/", applyLink: "https://www.globaleducarealliance.com/6?partner=TIUGlobal" },
  null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null
];

const indiaContent = [
  { university: "Asia College of Journalism", logo: "https://static.wixstatic.com/media/d77f36_2cd674a2255f4d3f83d8b00721d6f477~mv2.png", programName: "Journalism", programLink: "https://www.asianmedia.org.in/bloomberg/", applyLink: "https://www.globaleducarealliance.com/6?partner=ACJ" },
  { university: "Women's Christian College", logo: "https://static.wixstatic.com/media/d77f36_2c637647ae7145749c1a7d3f74ec6f2e~mv2.jpg", programName: "Academic\nPrograms", programLink: "https://wcc.edu.in/programmes-offered/", applyLink: "https://www.globaleducarealliance.com/6?partner=WCC" },
  { university: "Stella Maris College", logo: "https://static.wixstatic.com/media/d77f36_e7d55cc621e54077b0205581f5323175~mv2.png", programName: "PG Prospectus", programLink: "https://stellamariscollege.edu.in/assets/documents/StellaMarisCollegeProspectus-PG_2025-2026.pdf", applyLink: "https://www.globaleducarealliance.com/6?partner=StellaMaris" },
  { university: "Stella Maris College", logo: "https://static.wixstatic.com/media/d77f36_e7d55cc621e54077b0205581f5323175~mv2.png", programName: "Exchange", programLink: "https://networkdemo.in/educationwp/", applyLink: "https://www.globaleducarealliance.com/6?partner=StellaMaris" },
  { university: "Symbiosis International University", logo: "https://static.wixstatic.com/media/d77f36_f89cf22ecc514a78b0dd8b34c656d4d9~mv2.png", programName: "Int'l\nAdmissions", programLink: "https://scie.ac.in/", applyLink: "https://www.globaleducarealliance.com/6?partner=Symbiosis" },
  { university: "Fergusson College", logo: "https://static.wixstatic.com/media/d77f36_60066c9c2c0242d39e0107a2f25eb185~mv2.png", programName: "Nursing", programLink: "https://desnursingcollege.edu.in/index.php", applyLink: "https://www.globaleducarealliance.com/6?partner=Fergusson" },
  { university: "Bishop Heber College", logo: "https://static.wixstatic.com/media/d77f36_21e0208f1bc248e5953eff9a0410bad8~mv2.jpeg", programName: "Int'l\nAdmissions", programLink: "https://bhc.edu.in/bhc/int_admisssion.php", applyLink: "https://www.globaleducarealliance.com/6?partner=BishopHeber" },
  { university: "St. Stephen's College", logo: "https://static.wixstatic.com/media/d77f36_e4e8e1e417874b01b46adf1aadc894be~mv2.png", programName: "Courses\nOffered", programLink: "https://www.ststephens.edu/courses-offered/", applyLink: "https://www.globaleducarealliance.com/6?partner=StStephens" },
  { university: "Christ University", logo: "https://static.wixstatic.com/media/d77f36_88239521c71f4ad8bcb8e986e7b14ac7~mv2.webp", programName: "Int'l\nAdmissions", programLink: "https://christuniversity.in/international-student-category", applyLink: "https://www.globaleducarealliance.com/6?partner=ChristUniversity" },
  { university: "Christ University", logo: "https://static.wixstatic.com/media/d77f36_88239521c71f4ad8bcb8e986e7b14ac7~mv2.webp", programName: "Study Abroad", programLink: "https://christuniversity.in/international-relations", applyLink: "https://www.globaleducarealliance.com/6?partner=ChristUniversity" },
  null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null
];

const singaporeContent = [
  { university: "NUS", logo: "https://static.wixstatic.com/media/d77f36_80b489ce45dd4d2494ec43dce3d88a7b~mv2.jpg", programName: "Business\nSchool", programLink: "https://bschool.nus.edu.sg/", applyLink: "https://www.globaleducarealliance.com/6?partner=NUS" },
  { university: "NUS", logo: "https://static.wixstatic.com/media/d77f36_80b489ce45dd4d2494ec43dce3d88a7b~mv2.jpg", programName: "Nursing &\nMedicine", programLink: "https://medicine.nus.edu.sg/our-programmes/", applyLink: "https://www.globaleducarealliance.com/6?partner=NUS" },
  { university: "NUS", logo: "https://static.wixstatic.com/media/d77f36_80b489ce45dd4d2494ec43dce3d88a7b~mv2.jpg", programName: "Public Policy", programLink: "https://lkyspp.nus.edu.sg/", applyLink: "https://www.globaleducarealliance.com/6?partner=NUS" },
  { university: "SIM", logo: "https://static.wixstatic.com/media/d77f36_f2d0805ccb934e8da2019aaf23b16e6f~mv2.avif", programName: "IT &\nCompSci", programLink: "https://www.sim.edu.sg/degrees-diplomas/programmes/disciplines/it-computer-science", applyLink: "https://www.globaleducarealliance.com/6?partner=SIM" },
  { university: "SIM", logo: "https://static.wixstatic.com/media/d77f36_f2d0805ccb934e8da2019aaf23b16e6f~mv2.avif", programName: "Nursing", programLink: "https://www.sim.edu.sg/degrees-diplomas/programmes/disciplines/nursing", applyLink: "https://www.globaleducarealliance.com/6?partner=SIM" },
  { university: "Nanyang Institute of Management", logo: "https://static.wixstatic.com/media/d77f36_e219748ff80a417ea92e264199b7dfe3~mv2.png", programName: "Business", programLink: "https://nanyang.edu.sg/course/school-of-business/", applyLink: "https://www.globaleducarealliance.com/6?partner=NIM" },
  { university: "Nanyang Institute of Management", logo: "https://static.wixstatic.com/media/d77f36_e219748ff80a417ea92e264199b7dfe3~mv2.png", programName: "Hospitality", programLink: "https://nanyang.edu.sg/course/school-of-business/", applyLink: "https://www.globaleducarealliance.com/6?partner=NIM" },
  { university: "Nanyang Institute of Management", logo: "https://static.wixstatic.com/media/d77f36_e219748ff80a417ea92e264199b7dfe3~mv2.png", programName: "Digital Media\nDiploma", programLink: "https://nanyang.edu.sg/courses/advanced-diploma-in-digital-media-design-and-communication/", applyLink: "https://www.globaleducarealliance.com/6?partner=NIM" },
  null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null
];

const malaysiaContent = [
  {
    university: "Limkokwing University",
    logo: "https://static.wixstatic.com/media/d77f36_38c855c3d47448009fc7123812183cc0~mv2.png",
    programName: "Creative\nTech",
    programLink: "https://www.limkokwing.net/malaysia/academic/courses",
    applyLink: "https://www.globaleducarealliance.com/6?partner=Limkokwing",
  },
  {
    university: "Binary University",
    logo: "https://static.wixstatic.com/media/d77f36_38969a51e38148f294cade091aa0cbd8~mv2.png",
    programName: "MyBIG Grant",
    programLink: "https://binary.edu.my/big_main/",
    applyLink: "https://www.globaleducarealliance.com/6?partner=Binary",
  },
  {
    university: "Taylor's College",
    logo: "https://www.taylors.edu.my/content/dam/taylors-college/my/images/logos/taylors-college-logo.png",
    programName: "Explore All Programmes",
    programLink: "https://college.taylors.edu.my/en/study/explore-all-programmes.html",
    applyLink: "https://www.globaleducarealliance.com/blank-8?partner=Malaysia",
  },
  null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null
];

const countryPrograms = {
  India: ["UG", "PG", "Mobility", "Research"],
  Europe: ["UG", "PG", "Mobility", "Language", "Research"],
  UK: ["UG", "PG", "Mobility"],
  Singapore: ["UG", "PG", "Mobility", "Upskilling", "Diploma"],
  Malaysia: ["UG", "PG", "Diploma", "Mobility"],
  Canada: ["UG", "PG", "Diploma", "Mobility", "Upskilling"],
  Thailand: ["UG", "PG", "Diploma", "Mobility"],
  USA: ["UG", "PG", "Mobility"],
};

const countryConfigs = [
  { name: "India", lat: 22, lon: 78, color: 0xff9933 },
  { name: "Europe", lat: 48.8566, lon: 2.3522, color: 0x0000ff },
  { name: "UK", lat: 53, lon: -0.1276, color: 0x191970 },
  { name: "Singapore", lat: 1.35, lon: 103.8, color: 0xff0000 },
  { name: "Malaysia", lat: 4, lon: 102, color: 0x0000ff },
  { name: "Thailand", lat: 13.7563, lon: 100.5018, color: 0xffcc00 },
  { name: "Canada", lat: 56.1304, lon: -106.3468, color: 0xff0000 },
  { name: "USA", lat: 39.8283, lon: -98.5795, color: 0x003366 },
];

// === AUTH HELPERS ===
function requireAuth(req, res, next) {
  if (req.session && req.session.isLoggedIn) {
    console.log("[AUTH] Session authenticated:", req.session.userEmail);
    return next();
  }
  let token;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.slice(7);
  } else if (req.query.token) {
    token = req.query.token;
  }
  if (token) {
    try {
      const decoded = jwt.verify(
        token,
        JWT_SECRET
      );
      req.session = req.session || {};
      req.session.isLoggedIn = true;
      req.session.userEmail = decoded.email || decoded.userEmail;
      req.session.wixUserId = decoded.memberId || req.session.wixUserId;
      req.session.userName = (decoded.email || "").split("@")[0];
      req.session.authMethod = "jwt";
      console.log("[AUTH] JWT authenticated:", req.session.userEmail);
      return next();
    } catch (err) {
      console.error("[AUTH] JWT error:", err);
      return res.status(401).json({ error: "Invalid token" });
    }
  }
  console.log("[AUTH] Not authenticated");
  res.status(401).json({ error: "Authentication required" });
}

// === HEALTH CHECK (root for cloud function) ===
app.get("/", (req, res) => {
  logger.info("Globe API health check", { structuredData: true });
  res.status(200).send("Globe API is up");
});

// === EXISTING AUTH/SSO ENDPOINTS ===

app.post("/api/verify-sso-token", noCache, async (req, res) => {
  const { token } = req.body;
  if (!token) {
    return res.status(400).json({ error: "SSO Token is missing." });
  }

  try {
    const wixVerificationUrl =
      "https://www.globaleducarealliance.com/_functions/verifySsoToken";
    const response = await axios.post(wixVerificationUrl, { token });
    if (response.data.verified) {
      const { member } = response.data;
      req.session.isLoggedIn = true;
      req.session.wixUserId = member.id;
      req.session.userEmail = member.email;
      req.session.userName = member.name;
      req.session.authMethod = "wix_sso";

      console.log(`SSO Success: Session created for ${member.email}`);
      return res.status(200).json({ isAuthenticated: true });
    } else {
      console.log("Wix rejected the SSO token.");
      return res.status(401).json({ error: "Invalid or expired SSO token." });
    }
  } catch (error) {
    console.error("SSO verification error:", error.response?.data || error.message);
    return res.status(500).json({ error: "Failed to verify SSO session." });
  }
});


app.get("/api/auth/status", noCache, (req, res) => {
  console.log("📊 Auth status check - Session ID:", req.sessionID);
  console.log("📊 Auth status check - Session:", req.session);
  console.log("📊 isLoggedIn:", req.session?.isLoggedIn);
  console.log("📊 userEmail:", req.session?.userEmail);

  if (req.session && req.session.isLoggedIn) {
    return res.json({
      isAuthenticated: true,
      user: {
        id: req.session.wixUserId,
        email: req.session.userEmail,
        name: req.session.userName,
      },
    });
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    try {
      const token = authHeader.slice(7);
      const decoded = jwt.verify(
        token,
        JWT_SECRET
      );
      return res.json({
        isAuthenticated: true,
        user: {
          id: decoded.email,
          email: decoded.email,
          name: (decoded.email || "").split("@")[0],
        },
      });
    } catch (err) {
      console.error("[SSO status check] JWT error:", err);
    }
  }

  res.json({ isAuthenticated: false, user: null });
});

// === PROTECTED STUDENT ENDPOINTS ===
app.get("/api/student/profile", requireAuth, (req, res) => {
  res.json({
    id: req.session.wixUserId,
    email: req.session.userEmail,
    name: req.session.userName,
  });
});

const upload = multer({
  dest: "uploads/",
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedTypes = /pdf|jpg|jpeg|png|doc|docx/;
    if (allowedTypes.test(file.originalname.toLowerCase())) {
      return cb(null, true);
    }
    cb(new Error("Only documents and images are allowed"));
  },
});

app.post(
  "/api/student/documents",
  requireAuth,
  upload.single("document"),
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }
    console.log(
      `Document uploaded for user ${req.session.wixUserId}: ${req.file.originalname}`
    );
    res.json({
      success: true,
      document: {
        id: req.file.filename,
        name: req.file.originalname,
        size: req.file.size,
      },
    });
  }
);

app.get("/api/student/applications", requireAuth, (req, res) => {
  res.json({
    applications: [],
    availableForms: [
      "University Application",
      "Scholarship Application",
      "Visa Documentation",
    ],
  });
});

// === GLOBE DATA ENDPOINT (CRITICAL FOR CUBE COLORS) ===
app.get("/api/globe-data", (req, res) => {
  const encryptedData = {
    europeContent: shown(europeContent).map(encryptLinksInObject),
    newThailandContent: newThailandContent.map(encryptLinksInObject),
    canadaContent: canadaContent.map(encryptLinksInObject),
    ukContent: ukContent.map(encryptLinksInObject),
    usaContent: shown(usaContent).map(encryptLinksInObject),
    indiaContent: indiaContent.map(encryptLinksInObject),
    singaporeContent: singaporeContent.map(encryptLinksInObject),
    malaysiaContent: malaysiaContent.map(encryptLinksInObject),
    countryPrograms,
    countryConfigs,
  };

  res.json(encryptedData);
});

// === LINK DECRYPTION / REDIRECT ===
app.get("/api/link/:token", requireAuth, (req, res) => {
  try {
    const decoded = jwt.verify(
      req.params.token,
      JWT_SECRET
    );
    console.log(
      `🔗 Link access: ${
        decoded.type || "unknown"
      } for ${decoded.university || "unknown university"} by ${
        req.session.userEmail
      }`
    );
    res.redirect(decoded.realUrl);
  } catch (error) {
    console.error("🚫 Invalid link token:", error.message);
    res.status(401).send("Link expired or invalid. Please try again.");
  }
});

// === CAROUSEL DATA ===
app.get("/api/carousel/data", (req, res) => {
  res.json([
    {
      category: "UG",
      img: "https://static.wixstatic.com/media/d77f36_deddd99f45db4a55953835f5d3926246~mv2.png",
      title: "Undergraduate",
      text: "Bachelor-level opportunities.",
    },
    {
      category: "PG",
      img: "https://static.wixstatic.com/media/d77f36_ae2a1e8b47514fb6b0a995be456a9eec~mv2.png",
      title: "Postgraduate",
      text: "Master's & advanced.",
    },
    {
      category: "Diploma",
      img: "https://static.wixstatic.com/media/d77f36_e8f60f4350304ee79afab3978a44e307~mv2.png",
      title: "Diploma",
      text: "Professional & foundation.",
    },
    {
      category: "Mobility",
      img: "https://static.wixstatic.com/media/d77f36_1118d15eee5a45f2a609c762d077857e~mv2.png",
      title: "Semester Abroad",
      text: "Exchange & mobility.",
    },
    {
      category: "Upskilling",
      img: "https://static.wixstatic.com/media/d77f36_d8d9655ba23f4849abba7d09ddb12092~mv2.png",
      title: "Upskilling",
      text: "Short-term training.",
    },
    {
      category: "Research",
      img: "https://static.wixstatic.com/media/d77f36_aa9eb498381d4adc897522e38301ae6f~mv2.jpg",
      title: "Research",
      text: "Opportunities & links.",
    },
  ]);
});

// === APPLICATION SUBMISSION / NOTIFICATIONS ===
app.post("/api/application-submitted", (req, res) => {
  // Only the Wix site can send these: it signs each notice with the shared secret.
  try {
    const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    const claim = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
    if (claim.type !== "application-submitted") throw new Error("wrong type");
    req.body = { userId: claim.userId, universityName: claim.universityName };
  } catch (e) {
    return res.status(401).send("Unauthorized.");
  }
  const { userId, universityName } = req.body;
  if (!userId || !universityName) {
    return res.status(400).send("Missing required fields.");
  }
  if (!pendingNotifications[userId]) {
    pendingNotifications[userId] = [];
  }
  pendingNotifications[userId].push({ universityName });
  console.log(`✅ Stored notification for user ${userId} for ${universityName}.`);
  res.status(200).send("Notification received.");
});

app.get("/api/applications/notifications", requireAuth, (req, res) => {
  const userId = req.session.wixUserId;
  if (pendingNotifications[userId] && pendingNotifications[userId].length > 0) {
    console.log(
      `📬 Delivering ${pendingNotifications[userId].length} notifications to user ${userId}.`
    );
    const notifications = pendingNotifications[userId];
    delete pendingNotifications[userId];
    res.status(200).json({ notifications });
  } else {
    res.status(200).json({ notifications: [] });
  }
});

// === REAL ENGINE ADMISSIONS ADVISOR (signed-in students only) ===
const { makeAdvisorHandler } = require("./advisor");
const PARTNER_CONTENT = {
  Europe: shown(europeContent), Thailand: newThailandContent, Canada: canadaContent, UK: ukContent,
  USA: shown(usaContent), India: indiaContent, Singapore: singaporeContent, Malaysia: malaysiaContent,
};
// Optional AI chat (off unless ANTHROPIC_API_KEY is set; not used by default).
app.post("/api/advisor/chat", noCache, requireAuth, makeAdvisorHandler(PARTNER_CONTENT));

// Guided advisor: free, rule-based matching on REAL Engine data. Public; nothing is stored.
const matcher = require("./matcher");
app.post("/api/advisor/match", (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json(matcher.match(req.body || {}, PARTNER_CONTENT));
});

// Curriculum alignment tool (matching runs here, server-side). Nothing submitted is stored.
const aligner = require("./align");
const extractor = require("./extract");
// Course extraction from an uploaded brochure, a link or pasted text. The file is read in memory and never stored.
const vault = require("./vault");
// Course vault (prototype) and gap suggestions for the program builder.
vault.load().catch(() => {}); // warm the cache on cold start
app.get("/api/vault", async (req, res) => {
  try { res.set("Cache-Control", "public, max-age=600"); res.json({ programs: await vault.load() }); }
  catch (e) { res.status(500).json({ error: "The course vault is loading. Please try again shortly." }); }
});
app.post("/api/vault/suggest", async (req, res) => {
  try { res.set("Cache-Control", "no-store"); res.json({ suggestions: await vault.suggest((req.body || {}).gaps, { targetId: (req.body || {}).targetId, exclude: (req.body || {}).exclude }) }); }
  catch (e) { res.status(500).json({ error: "Could not search the vault right now." }); }
});
const planner = require("./student");
// Planner endpoints need a Wix-issued token with scope "planner" (admins only while in testing).
function requirePlanner(req, res, next) {
  const h = req.headers.authorization || "";
  if (!h.startsWith("Bearer ")) return res.status(401).json({ error: "Please sign in to use the planner." });
  try {
    const d = jwt.verify(h.slice(7), JWT_SECRET);
    if (d.scope !== "planner") return res.status(403).json({ error: "The planner is not open to this account yet." });
    return next();
  } catch (e) { return res.status(401).json({ error: "Your sign-in has expired. Please open the planner again from the site." }); }
}
// Student planner (test only): program rules and fee data for one program.
app.get("/api/planner/plan/:id", requirePlanner, async (req, res) => {
  try { res.set("Cache-Control", "no-store"); res.set("X-Robots-Tag", "noindex"); const p = await planner.plan(String(req.params.id)); if (!p) return res.status(404).json({ error: "Program not available in the planner yet." }); res.json(p); }
  catch (e) { res.status(500).json({ error: "The planner is loading. Please try again shortly." }); }
});
app.post("/api/planner/quote/:id", requirePlanner, (req, res) => {
  res.set("Cache-Control", "no-store"); res.set("X-Robots-Tag", "noindex");
  const q = planner.quote(String(req.params.id), req.body || {});
  if (!q) return res.status(404).json({ error: "Program not available in the planner yet." });
  res.json(q);
});
app.post("/api/align/compare", (req, res) => {
  const out = aligner.compareLists((req.body || {}).a, (req.body || {}).b, (req.body || {}).extras);
  res.set("Cache-Control", "no-store");
  if (out.error) return res.status(400).json(out);
  res.json(out);
});
app.post("/api/align/extract", async (req, res) => {
  try {
    const out = await extractor.extract(req.body || {});
    res.set("Cache-Control", "no-store");
    res.json(out);
  } catch (e) {
    res.status(400).json({ error: e && e.message ? String(e.message).slice(0, 200) : "Couldn't read that file." });
  }
});
app.get("/api/align/programs", (req, res) => { res.set("Cache-Control", "public, max-age=600"); res.json({ programs: aligner.programList() }); });
app.post("/api/align", (req, res) => {
  res.set("Cache-Control", "no-store");
  const b = req.body || {};
  const out = aligner.align(String(b.programId || ""), typeof b.courses === "string" ? b.courses.slice(0, 20000) : b.courses);
  if (out.error) return res.status(400).json(out);
  res.json(out);
});

// REAL Engine MCP connector (read-only, public data).
require("./rooms").register(app);
const { mcpHandler } = require("./mcp");
app.post("/api/mcp", mcpHandler(PARTNER_CONTENT));
app.get("/api/mcp", (req, res) => res.status(405).set("Allow", "POST").json({ error: "Use POST (MCP Streamable HTTP)." }));
module.exports.PARTNER_CONTENT = PARTNER_CONTENT;
app.get("/api/advisor/status", (req, res) => res.json({ enabled: !!process.env.ANTHROPIC_API_KEY }));

// === EXTRA HEALTH ROUTE (optional) ===
app.get("/health", (req, res) => {
  res.json({
    status: "Secure Globe Widget backend running",
    timestamp: new Date().toISOString(),
  });
});

// Wrap Express app in Firebase HTTPS function
exports.globeApi = onRequest({ memory: "1GiB", timeoutSeconds: 120 }, app);
