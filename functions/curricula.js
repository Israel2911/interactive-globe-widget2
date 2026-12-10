// Curricula of GEA partner programs used by the curriculum alignment tool (pilot).
// Module lists come from each program's published programme structure (sources below).
// "national" modules are Malaysian compulsory subjects (MPU) that are not part of articulation.

const NATIONAL = /bahasa|moral|islamic|malaysian studies|co-curriculum|global classroom|open elective|select one/i;

const PROGRAMS = [
  {
    id: "luct-bba",
    university: "Limkokwing University",
    country: "Malaysia",
    name: "Bachelor of Business Administration (Hons)",
    level: "Bachelor",
    years: 3,
    source: "https://www.limkokwing.net/m/courses_details_amp/bachelor-of-business-hons-in-business-administration",
    checked: "2026-12-10",
    modules: [
      ["Intro to Management", 1], ["Business Accounting", 1], ["Business Mathematics", 1], ["Computer Application for Business", 1], ["Academic English", 1], ["Bahasa Malaysia A/B", 1],
      ["Operational Management", 2], ["Principles of Marketing", 2], ["Microeconomics", 2], ["Business Statistics", 2], ["Communication Theory & Study Skills", 2], ["Moral/Islamic Studies", 2],
      ["Human Resource Management", 3], ["Fundamental of Entrepreneurship", 3], ["Introduction to Finance", 3], ["Macroeconomics", 3], ["Business Law", 3], ["Web Design for Business", 3],
      ["Organisational Behaviour", 4], ["Managerial Accounting", 4], ["Business Communication Skills", 4], ["Quantitative Methods", 4], ["Malaysian Studies", 4],
      ["Service Operations Management", 5], ["Consumer Behaviour", 5], ["Corporate Law", 5], ["Electronic Commerce", 5], ["Management Information Systems", 5], ["Open Elective 1", 5],
      ["Knowledge Management", 6], ["Strategic Management", 6], ["Project Management for Business", 6], ["Professional Ethics for Business", 6], ["Corporate Finance", 6], ["Open Elective 2", 6],
    ],
  },
  {
    id: "luct-bsc-it",
    university: "Limkokwing University",
    country: "Malaysia",
    name: "Bachelor of Science (Hons) in Information Technology",
    level: "Bachelor",
    years: 3,
    source: "https://limkokwing.net/m/courses_details/bachelor-of-science-hons-in-information-technology",
    checked: "2026-12-10",
    modules: [
      ["Communication Theory & Study Skills", 1], ["Fundamentals of Computer Systems", 1], ["Digital Design Fundamentals", 1], ["C++ Programming 1", 1], ["Creative Studies", 1], ["Co-Curriculum 1", 1], ["Malaysian Studies", 1],
      ["JAVA Programming 1", 2], ["Intro to Information Systems", 2], ["Multimedia Authoring", 2], ["Database System", 2], ["C++ Programming 2", 2], ["Multimedia Technology", 2], ["Co-Curriculum 2", 2], ["Moral/Islamic Studies", 2],
      ["Business Communication Skills", 3], ["Computer Architecture", 3], ["JAVA Programming 2", 3], ["E-Commerce Theories & Practices", 3], ["Management Information Systems", 3], ["Discrete Mathematics", 3], ["Bahasa Kebangsaan A/B", 3], ["Co-Curriculum 3", 3],
      ["Data Communication & Networking", 4], ["Web Programming with JAVA", 4], ["Interactive Multimedia", 4], ["System Development Methods & Tools", 4], ["Information Technology Law", 4], ["Human Computer Interaction", 4], ["Global Classroom", 4],
      ["Major Project 1", 5], ["Software Project Management", 5], ["Data Structure & Algorithm Analysis", 5], ["Ethics & Professional Conduct", 5], ["Distributed System", 5], ["Database Design & Management", 5], ["Practical Internship", 5],
      ["Operating System", 6], ["Computer Network", 6], ["Artificial Intelligence", 6], ["Major Project 2", 6], ["Knowledge Management", 6],
    ],
  },
];

function programs() {
  return PROGRAMS.map(p => ({
    ...p,
    modules: p.modules.map(([title, semester]) => ({ title, semester, national: NATIONAL.test(title) })),
  }));
}

module.exports = { programs };
