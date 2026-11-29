/**
 * Fills the database with sample data so every page has something to show.
 *
 *   npm run seed            -> only runs on an empty database
 *   npm run seed -- --reset -> deletes ALL teachers, subjects, rooms, courses
 *                              and schedules first, then seeds
 *
 *   add --no-schedules to leave the timetable empty (e.g. to try Auto-schedule)
 *
 * Uses MONGODB_URI from .env.local (falls back to the local MongoDB server).
 * Documents are written in the same shape the app saves them.
 */
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Types;

// ---------------------------------------------------------------- connection
function readEnvLocal() {
  const file = path.join(process.cwd(), '.env.local');
  if (!fs.existsSync(file)) return {};
  return Object.fromEntries(
    fs
      .readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.trim() && !line.trim().startsWith('#'))
      .map((line) => {
        const i = line.indexOf('=');
        return [line.slice(0, i).trim(), line.slice(i + 1).trim()];
      })
  );
}
const MONGODB_URI =
  process.env.MONGODB_URI ||
  readEnvLocal().MONGODB_URI ||
  'mongodb://127.0.0.1:27017/cmi_scheduler_system';
const RESET = process.argv.includes('--reset');
const NO_SCHEDULES = process.argv.includes('--no-schedules');

// ---------------------------------------------------------------- helpers
const oid = () => new ObjectId();
let seed = 20261129;
// small deterministic RNG so every run produces the same data
function rand() {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
}
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
// minutes since midnight <-> "h:mm a" (the format schedules are stored in)
const toLabel = (m) => {
  const h24 = Math.floor(m / 60);
  const mm = String(m % 60).padStart(2, '0');
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${mm} ${suffix}`;
};
const hhmmToMin = (s) => {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
};

// ---------------------------------------------------------------- rooms
const rooms = [
  ...['103', '104', '105', '106', '107', '201', '202', '203'].map((n) => ({
    code: `cb${n}`,
    name: `College Bldg. Room ${n}`,
    type: ['college'],
    level: 'college',
  })),
  ...['204', '205', '206'].map((n) => ({
    code: `cl${n}`,
    name: `Computer Lab ${n}`,
    type: ['computer'],
    level: 'all',
  })),
  { code: 'hm207', name: 'HM Kitchen Lab 207', type: ['hm lab'], level: 'college' },
  { code: 'hm208', name: 'HM Dining Lab 208', type: ['hm lab'], level: 'college' },
  { code: 'spl1', name: 'Speech Laboratory', type: ['speech lab'], level: 'all' },
  ...['101', '102', '103', '105', '106', '107', '201', '202'].map((n) => ({
    code: `shs${n}`,
    name: `SHS Bldg. Room ${n}`,
    type: ['shs'],
    level: 'shs',
  })),
  { code: 'avr', name: 'Audio Visual Room', type: ['big room'], level: 'all' },
].map((r) => ({ _id: oid(), ...r, __v: 0 }));

// ---------------------------------------------------------------- teachers
// dept tags decide which subjects a teacher can be assigned to
const teacherSeed = [
  ['Maria', 'Santos', 'GE', 'full-time'],
  ['Jose', 'Reyes', 'GE', 'full-time'],
  ['Ana', 'Cruz', 'GE', 'part-time'],
  ['Mark', 'Bautista', 'GE', 'full-time'],
  ['Kristine', 'Ocampo', 'GE', 'part-time'],
  ['Paolo', 'Garcia', 'PE', 'full-time'],
  ['Liza', 'Mendoza', 'PE', 'part-time'],
  ['Ramon', 'Torres', 'NSTP', 'full-time'],
  ['Carlo', 'Villanueva', 'CS', 'full-time'],
  ['Jasmine', 'Aquino', 'CS', 'full-time'],
  ['Miguel', 'Ramos', 'CS', 'part-time'],
  ['Andrea', 'Castillo', 'CS', 'full-time'],
  ['Rafael', 'Navarro', 'CS', 'part-time'],
  ['Bea', 'Domingo', 'CS', 'full-time'],
  ['Vincent', 'Salazar', 'BA', 'full-time'],
  ['Grace', 'Fernandez', 'BA', 'full-time'],
  ['Dennis', 'Mercado', 'BA', 'part-time'],
  ['Patricia', 'Lopez', 'BA', 'full-time'],
  ['Antonio', 'Dela Cruz', 'HM', 'full-time'],
  ['Camille', 'Gonzales', 'HM', 'full-time'],
  ['Jerome', 'Pascual', 'HM', 'part-time'],
  ['Teresa', 'Rivera', 'ED', 'full-time'],
  ['Noel', 'Aguilar', 'ED', 'full-time'],
  ['Melissa', 'Lim', 'ED', 'part-time'],
  ['Arnel', 'Soriano', 'SHS-CORE', 'full-time'],
  ['Joy', 'Valdez', 'SHS-CORE', 'full-time'],
  ['Ricardo', 'Gutierrez', 'SHS-CORE', 'full-time'],
  ['Hazel', 'Morales', 'SHS-CORE', 'part-time'],
  ['Edwin', 'Flores', 'SHS-CORE', 'full-time'],
  ['Sheila', 'Tan', 'SHS-CORE', 'full-time'],
  ['Ronaldo', 'Manalo', 'SHS-PE', 'full-time'],
  ['Divina', 'Javier', 'SHS-STEM', 'full-time'],
  ['Alvin', 'Sarmiento', 'SHS-STEM', 'full-time'],
  ['Rhea', 'Panganiban', 'SHS-STEM', 'part-time'],
  ['Gilbert', 'Del Rosario', 'SHS-STEM', 'full-time'],
  ['Marites', 'Francisco', 'SHS-ABM', 'full-time'],
  ['Danilo', 'Ignacio', 'SHS-ABM', 'part-time'],
  ['Lorna', 'Esguerra', 'SHS-HUMSS', 'full-time'],
  ['Benjie', 'Robles', 'SHS-HUMSS', 'full-time'],
  ['Cecilia', 'Padilla', 'SHS-HUMSS', 'part-time'],
  ['Romeo', 'Lacson', 'SHS-GAS', 'full-time'],
  ['Aileen', 'Tolentino', 'SHS-GAS', 'full-time'],
  ['Francis', 'Umali', 'GE', 'full-time'],
  ['Nina', 'Cabrera', 'CS', 'full-time'],
  ['Oscar', 'Belmonte', 'SHS-CORE', 'full-time'],
];
// part-time availability patterns: [day, start, end]
const partTimePatterns = [
  [[1, '07:30', '12:00'], [3, '07:30', '12:00'], [5, '07:30', '12:00']],
  [[2, '13:00', '18:00'], [4, '13:00', '18:00']],
  [[6, '07:00', '17:00'], [7, '07:00', '17:00']],
  [[1, '13:00', '18:00'], [2, '13:00', '18:00'], [3, '13:00', '18:00']],
  [[4, '07:30', '17:00'], [5, '07:30', '17:00'], [6, '07:30', '12:00']],
];
const teachers = teacherSeed.map(([firstName, lastName, dept, type], i) => ({
  _id: oid(),
  firstName,
  lastName,
  image: '',
  teacherId: `${String(10 + Math.floor(i / 10)).padStart(2, '0')}-${String(
    1001 + i
  )}`,
  type,
  preferredDayTimes:
    type === 'part-time'
      ? partTimePatterns[i % partTimePatterns.length].map(
          ([day, start, end]) => ({ _id: oid(), day, start, end })
        )
      : [],
  assignedSubjects: [],
  __v: 0,
  _dept: dept,
}));
const teachersOf = (dept) => teachers.filter((t) => t._dept === dept);

// ---------------------------------------------------------------- subjects
// [code, name, units, semester, type, dept, roomKind]
const S = [];
const add = (code, name, units, semester, type, dept, roomKind = 'lecture') =>
  S.push({ code, name, units, semester, type, dept, roomKind });

// college general education
add('ge1', 'Understanding the Self', 3, '1', 'college', 'GE');
add('ge2', 'Readings in Philippine History', 3, '1', 'college', 'GE');
add('ge4', 'Mathematics in the Modern World', 3, '1', 'college', 'GE');
add('pe1', 'Physical Fitness', 2, '1', 'college', 'PE', 'big');
add('nstp1', 'National Service Training Program 1', 3, '1', 'college', 'NSTP', 'big');
add('ge3', 'The Contemporary World', 3, '2', 'college', 'GE');
add('ge5', 'Purposive Communication', 3, '2', 'college', 'GE', 'speech');
add('ge6', 'Art Appreciation', 3, '2', 'college', 'GE');
add('pe2', 'Rhythmic Activities', 2, '2', 'college', 'PE', 'big');
add('nstp2', 'National Service Training Program 2', 3, '2', 'college', 'NSTP', 'big');
add('ge7', 'Science, Technology and Society', 3, '1', 'college', 'GE');
add('ge8', 'Ethics', 3, '1', 'college', 'GE');
add('pe3', 'Individual and Dual Sports', 2, '1', 'college', 'PE', 'big');
add('ge9', 'Life and Works of Rizal', 3, '2', 'college', 'GE');
add('pe4', 'Team Sports', 2, '2', 'college', 'PE', 'big');

// majors: per course, per year: [sem1 a, sem1 b, sem2 a, sem2 b]
const majors = {
  bscs: { dept: 'CS', lab: 'computer', list: [
    ['Introduction to Computing', 'Computer Programming 1', 'Computer Programming 2', 'Discrete Structures 1'],
    ['Data Structures and Algorithms', 'Object-Oriented Programming', 'Information Management', 'Computer Architecture and Organization'],
    ['Operating Systems', 'Software Engineering 1', 'Automata Theory and Formal Languages', 'Networks and Communications'],
    ['CS Thesis Writing 1', 'Information Assurance and Security', 'CS Thesis Writing 2', 'Social Issues and Professional Practice'],
  ] },
  bsit: { dept: 'CS', lab: 'computer', list: [
    ['Fundamentals of Information Technology', 'IT Programming 1', 'IT Programming 2', 'Introduction to Human Computer Interaction'],
    ['IT Data Structures', 'Web Systems and Technologies 1', 'Fundamentals of Database Systems', 'Platform Technologies'],
    ['Systems Integration and Architecture', 'Networking 1', 'Networking 2', 'Capstone Project 1'],
    ['Capstone Project 2', 'Systems Administration and Maintenance', 'IT Practicum', 'IT Professional Issues'],
  ] },
  bsba: { dept: 'BA', lab: 'lecture', list: [
    ['Basic Microeconomics', 'Principles of Management', 'Business Law and Contracts', 'Financial Accounting'],
    ['Human Resource Management', 'Marketing Management', 'Operations Management', 'Business Statistics'],
    ['Strategic Management', 'Entrepreneurial Management', 'Business Research', 'International Business and Trade'],
    ['Feasibility Study', 'Income Taxation', 'Business Policy', 'BA On-the-Job Training'],
  ] },
  bshm: { dept: 'HM', lab: 'hm', list: [
    ['Introduction to Hospitality', 'Kitchen Essentials and Basic Food Preparation', 'Food and Beverage Service', 'Front Office Operations'],
    ['Housekeeping Operations', 'Applied Business Tools in Hospitality', 'Bar and Beverage Management', 'Tourism and Hospitality Planning'],
    ['Cost Control in Hospitality', 'Events Management', 'Quality Service Management', 'Research in Hospitality'],
    ['HM Practicum 1', 'Entrepreneurship in Tourism and Hospitality', 'HM Practicum 2', 'Multicultural Diversity in the Workplace'],
  ] },
  bsed: { dept: 'ED', lab: 'lecture', list: [
    ['The Child and Adolescent Learner', 'Facilitating Learner-Centered Teaching', 'Foundations of Special and Inclusive Education', 'The Teaching Profession'],
    ['Assessment in Learning 1', 'Technology for Teaching and Learning', 'Assessment in Learning 2', 'The Teacher and the School Curriculum'],
    ['Building and Enhancing New Literacies', 'Teaching English in the Elementary Grades', 'Survey of Philippine Literature', 'Research in Education'],
    ['Field Study 1', 'Field Study 2', 'Teaching Internship', 'Seminar in Education'],
  ] },
};
const courseSubjectCodes = {}; // courseKey -> year -> sem -> [codes]
for (const [course, { dept, lab, list }] of Object.entries(majors)) {
  courseSubjectCodes[course] = {};
  list.forEach((names, y) => {
    const year = y + 1;
    const codes = names.map((name, i) => {
      const sem = i < 2 ? '1' : '2';
      const code = `${course.slice(2)}${year}${i + 1}`; // e.g. cs11, it23
      // programming / lab-heavy majors meet in their lab, the rest in lecture rooms
      const roomKind = i % 2 === 1 || year === 1 ? lab : 'lecture';
      add(code, name, 3, sem, 'college', dept, roomKind);
      return { code, sem };
    });
    const ge = {
      1: { '1': ['ge1', 'ge2', 'ge4', 'pe1', 'nstp1'], '2': ['ge3', 'ge5', 'ge6', 'pe2', 'nstp2'] },
      2: { '1': ['ge7', 'ge8', 'pe3'], '2': ['ge9', 'pe4'] },
    }[year] || { '1': [], '2': [] };
    courseSubjectCodes[course][year] = {
      '1': [...ge['1'], ...codes.filter((c) => c.sem === '1').map((c) => c.code)],
      '2': [...ge['2'], ...codes.filter((c) => c.sem === '2').map((c) => c.code)],
    };
  });
}

// senior high school
add('oralcom', 'Oral Communication in Context', 3, '1', 'shs', 'SHS-CORE', 'speech');
add('kompan', 'Komunikasyon at Pananaliksik sa Wika at Kulturang Pilipino', 3, '1', 'shs', 'SHS-CORE');
add('genmath', 'General Mathematics', 3, '1', 'shs', 'SHS-CORE');
add('els', 'Earth and Life Science', 3, '1', 'shs', 'SHS-CORE');
add('perdev', 'Personal Development', 3, '1', 'shs', 'SHS-CORE');
add('pehealth1', 'Physical Education and Health 1', 2, '1', 'shs', 'SHS-PE', 'big');
add('readwrite', 'Reading and Writing Skills', 3, '2', 'shs', 'SHS-CORE');
add('pagbasa', 'Pagbasa at Pagsusuri ng Iba’t Ibang Teksto', 3, '2', 'shs', 'SHS-CORE');
add('statprob', 'Statistics and Probability', 3, '2', 'shs', 'SHS-CORE');
add('physci', 'Physical Science', 3, '2', 'shs', 'SHS-CORE');
add('pehealth2', 'Physical Education and Health 2', 2, '2', 'shs', 'SHS-PE', 'big');
add('21stlit', '21st Century Literature from the Philippines and the World', 3, '1', 'shs', 'SHS-CORE');
add('cpar', 'Contemporary Philippine Arts from the Regions', 3, '1', 'shs', 'SHS-CORE');
add('mil', 'Media and Information Literacy', 3, '1', 'shs', 'SHS-CORE', 'computer');
add('pehealth3', 'Physical Education and Health 3', 2, '1', 'shs', 'SHS-PE', 'big');
add('ucsp', 'Understanding Culture, Society and Politics', 3, '2', 'shs', 'SHS-CORE');
add('philo', 'Introduction to the Philosophy of the Human Person', 3, '2', 'shs', 'SHS-CORE');
add('pr2', 'Practical Research 2', 3, '2', 'shs', 'SHS-CORE');
add('pehealth4', 'Physical Education and Health 4', 2, '2', 'shs', 'SHS-PE', 'big');

const strands = {
  stem: { dept: 'SHS-STEM', list: [
    [['precal', 'Pre-Calculus'], ['bio1', 'General Biology 1'], ['bascal', 'Basic Calculus'], ['bio2', 'General Biology 2']],
    [['genchem1', 'General Chemistry 1'], ['genphys1', 'General Physics 1'], ['genchem2', 'General Chemistry 2'], ['genphys2', 'General Physics 2']],
  ] },
  abm: { dept: 'SHS-ABM', list: [
    [['orgman', 'Organization and Management'], ['busmath', 'Business Mathematics'], ['fabm1', 'Fundamentals of ABM 1'], ['busfin', 'Business Finance']],
    [['fabm2', 'Fundamentals of ABM 2'], ['appecon', 'Applied Economics'], ['buseth', 'Business Ethics and Social Responsibility'], ['princmkt', 'Principles of Marketing']],
  ] },
  humss: { dept: 'SHS-HUMSS', list: [
    [['crewrite', 'Creative Writing'], ['diss', 'Disciplines and Ideas in the Social Sciences'], ['philpol', 'Philippine Politics and Governance'], ['tnct', 'Trends, Networks and Critical Thinking']],
    [['cnf', 'Creative Nonfiction'], ['iwrbs', 'Intro to World Religions and Belief Systems'], ['cesc', 'Community Engagement, Solidarity and Citizenship'], ['dias', 'Disciplines and Ideas in the Applied Social Sciences']],
  ] },
  gas: { dept: 'SHS-GAS', list: [
    [['humss1', 'Humanities 1'], ['socsci1', 'Social Science 1'], ['humss2', 'Humanities 2'], ['appecon-g', 'Applied Economics (GAS)']],
    [['orgman-g', 'Organization and Management (GAS)'], ['drrr', 'Disaster Readiness and Risk Reduction'], ['entrep', 'Entrepreneurship'], ['workimm', 'Work Immersion']],
  ] },
};
const shsCore = {
  1: { '1': ['oralcom', 'kompan', 'genmath', 'els', 'perdev', 'pehealth1'], '2': ['readwrite', 'pagbasa', 'statprob', 'physci', 'pehealth2'] },
  2: { '1': ['21stlit', 'cpar', 'mil', 'pehealth3'], '2': ['ucsp', 'philo', 'pr2', 'pehealth4'] },
};
for (const [strand, { dept, list }] of Object.entries(strands)) {
  courseSubjectCodes[strand] = {};
  list.forEach((pairs, y) => {
    const year = y + 1;
    pairs.forEach(([code, name], i) =>
      add(code, name, 3, i < 2 ? '1' : '2', 'shs', dept, code === 'mil' ? 'computer' : 'lecture')
    );
    courseSubjectCodes[strand][year] = {
      '1': [...shsCore[year]['1'], pairs[0][0], pairs[1][0]],
      '2': [...shsCore[year]['2'], pairs[2][0], pairs[3][0]],
    };
  });
}

// ---------------------------------------------------------------- courses
const courseDefs = [
  ['bscs', 'Bachelor of Science in Computer Science', 'college', { 1: 3, 2: 2, 3: 2, 4: 1 }],
  ['bsit', 'Bachelor of Science in Information Technology', 'college', { 1: 2, 2: 2, 3: 1, 4: 1 }],
  ['bsba', 'Bachelor of Science in Business Administration', 'college', { 1: 2, 2: 1, 3: 1, 4: 1 }],
  ['bshm', 'Bachelor of Science in Hospitality Management', 'college', { 1: 2, 2: 1, 3: 1, 4: 1 }],
  ['bsed', 'Bachelor of Secondary Education', 'college', { 1: 1, 2: 1, 3: 1, 4: 1 }],
  ['stem', 'Science, Technology, Engineering and Mathematics', 'shs', { 1: 3, 2: 2 }],
  ['abm', 'Accountancy, Business and Management', 'shs', { 1: 2, 2: 1 }],
  ['humss', 'Humanities and Social Sciences', 'shs', { 1: 2, 2: 2 }],
  ['gas', 'General Academic Strand', 'shs', { 1: 1, 2: 1 }],
];
// ---------------------------------------------------------------- teacher loads
// Give every subject enough teachers for all the sections that take it,
// without loading any teacher past a realistic week, so the whole timetable
// can actually be scheduled. Loads are counted per semester.
const FULL_TIME_MAX = 21 * 60; // minutes of class a week
const PART_TIME_SHARE = 0.6; // of a part-timer's available Mon-Sat hours
const capacityOf = (teacher) => {
  if (teacher.type !== 'part-time') return FULL_TIME_MAX;
  const available = teacher.preferredDayTimes
    .filter((p) => p.day <= 6) // Auto-schedule's default school days are Mon-Sat
    .reduce((sum, p) => sum + hhmmToMin(p.end) - hhmmToMin(p.start), 0);
  return Math.floor((available * PART_TIME_SHARE) / 30) * 30;
};
// minutes of class each subject needs per week across all its sections
const demand = new Map();
for (const [code, , , sectionsPerYear] of courseDefs) {
  for (const [year, count] of Object.entries(sectionsPerYear)) {
    for (const sem of ['1', '2']) {
      for (const subjectCode of courseSubjectCodes[code][year][sem]) {
        const units = S.find((s) => s.code === subjectCode).units;
        demand.set(subjectCode, (demand.get(subjectCode) || 0) + units * 60 * count);
      }
    }
  }
}
const remaining = new Map(); // `${teacherId}:${semester}` -> minutes left
const left = (t, sem) => remaining.get(`${t._id}:${sem}`) ?? capacityOf(t);
const extraNames = shuffle([
  ['Rowena', 'Bernardo'], ['Joel', 'Santiago'], ['Marivic', 'De Guzman'], ['Arturo', 'Capistrano'],
  ['Lourdes', 'Macaraeg'], ['Efren', 'Dizon'], ['Rosalie', 'Agustin'], ['Nestor', 'Velasco'],
  ['Imelda', 'Quiambao'], ['Rodel', 'Pineda'], ['Charito', 'Samonte'], ['Ferdinand', 'Lagman'],
  ['Analyn', 'Buenaventura'], ['Reynaldo', 'Mallari'], ['Gemma', 'Evangelista'], ['Jonathan', 'Ilagan'],
  ['Kathleen', 'Saldivar'], ['Leonardo', 'Abrenica'], ['Myrna', 'Cortez'], ['Wilfredo', 'Tiongson'],
]);
function hireTeacher(dept) {
  const [firstName, lastName] = extraNames.shift() || ['Guest', `Teacher ${teachers.length + 1}`];
  const t = {
    _id: oid(),
    firstName,
    lastName,
    image: '',
    teacherId: `${String(10 + Math.floor(teachers.length / 10)).padStart(2, '0')}-${String(1001 + teachers.length)}`,
    type: 'full-time',
    preferredDayTimes: [],
    assignedSubjects: [],
    __v: 0,
    _dept: dept,
  };
  teachers.push(t);
  return t;
}
// biggest subjects first, each handed to the teachers with the most room left
const subjects = [...S]
  .sort((a, b) => (demand.get(b.code) || 0) - (demand.get(a.code) || 0))
  .map((s) => {
    let need = demand.get(s.code) || 0;
    const assigned = [];
    while (need > 0) {
      const pool = teachersOf(s.dept)
        .filter((t) => !assigned.includes(t) && left(t, s.semester) >= Math.min(need, s.units * 60))
        .sort((a, b) => left(b, s.semester) - left(a, s.semester));
      const teacher = pool[0] || hireTeacher(s.dept);
      const take = Math.min(need, left(teacher, s.semester));
      remaining.set(`${teacher._id}:${s.semester}`, left(teacher, s.semester) - take);
      need -= take;
      assigned.push(teacher);
    }
    if (!assigned.length) assigned.push(teachersOf(s.dept)[0] || hireTeacher(s.dept));
    return {
      _id: oid(),
      code: s.code,
      name: s.name,
      units: s.units,
      type: s.type,
      semester: s.semester,
      assignedTeachers: assigned.map((t) => ({ _id: oid(), teacher: t._id })),
      __v: 0,
      _roomKind: s.roomKind,
    };
  })
  .sort((a, b) => S.findIndex((s) => s.code === a.code) - S.findIndex((s) => s.code === b.code));
const subjectByCode = Object.fromEntries(subjects.map((s) => [s.code, s]));

const SECTION_NAMES = 'ABCDEFGH';
const courses = courseDefs.map(([code, name, type, sectionsPerYear]) => {
  const yearSections = [];
  for (const [yearStr, count] of Object.entries(sectionsPerYear)) {
    const year = Number(yearStr);
    for (let s = 0; s < count; s++) {
      const bySem = courseSubjectCodes[code][year];
      yearSections.push({
        _id: oid(),
        year,
        section: SECTION_NAMES[s],
        semesterSubjects: ['1', '2', 'summer'].map((semester) => ({
          _id: oid(),
          semester,
          subjects: (bySem[semester] || []).map((c) => ({
            _id: subjectByCode[c]._id,
            code: c,
          })),
        })),
      });
    }
  }
  return { _id: oid(), name, code, type, yearSections, __v: 0 };
});

// ---------------------------------------------------------------- schedules
// Greedy, conflict-free timetable for the 1st semester.
const DAY_START = 7 * 60; // 7:00 AM
const DAY_END = 18 * 60; // 6:00 PM (last slot on the scheduler grid)
const busy = new Map(); // key -> array of [day, start, end]
const isFree = (key, day, start, end) =>
  !(busy.get(key) || []).some(([d, s, e]) => d === day && start < e && s < end);
const book = (key, day, start, end) => {
  if (!busy.has(key)) busy.set(key, []);
  busy.get(key).push([day, start, end]);
};
const roomPools = {
  college: rooms.filter((r) => r.level === 'college' && r.type[0] === 'college'),
  shs: rooms.filter((r) => r.level === 'shs'),
  computer: rooms.filter((r) => r.type[0] === 'computer'),
  hm: rooms.filter((r) => r.type[0] === 'hm lab'),
  speech: rooms.filter((r) => r.type[0] === 'speech lab'),
  big: rooms.filter((r) => r.type[0] === 'big room'),
};
function roomsFor(subject, level) {
  const kind = subject._roomKind;
  if (kind === 'computer') return roomPools.computer;
  if (kind === 'hm') return roomPools.hm;
  if (kind === 'speech') return [...roomPools.speech, ...roomPools[level]];
  if (kind === 'big') return [...roomPools.big, ...roomPools[level]];
  return roomPools[level];
}
const teacherAllows = (teacher, day, start, end) =>
  teacher.type !== 'part-time' ||
  teacher.preferredDayTimes.some(
    (p) => p.day === day && start >= hhmmToMin(p.start) && end <= hhmmToMin(p.end)
  );
// meeting patterns: [days, minutes per meeting]
function patternsFor(units) {
  const total = units * 60;
  if (units === 2) return [[[1], total], [[2], total], [[3], total], [[4], total], [[5], total], [[6], total], [[7], total]];
  return [
    [[1, 3], total / 2],
    [[2, 4], total / 2],
    [[3, 5], total / 2],
    [[1, 4], total / 2],
    [[2, 5], total / 2],
    [[6, 7], total / 2],
    [[6], total],
    [[7], total],
  ];
}

const schedules = [];
let wanted = 0;
let placed = 0;
const SEMESTER = '1';
for (const course of courses) {
  const level = course.type === 'shs' ? 'shs' : 'college';
  for (const ys of course.yearSections) {
    const sectionKey = `sec:${course.code}${ys.year}${ys.section}`;
    const semSubjects = ys.semesterSubjects.find((s) => s.semester === SEMESTER).subjects;
    // leave the last year-level of BSED unscheduled so the scheduler page has open work
    if (course.code === 'bsed' && ys.year === 4) continue;
    for (const ref of semSubjects) {
      const subject = subjectByCode[ref.code];
      wanted++;
      // ~8% of subjects stay unscheduled so "unscheduled" statuses are visible
      if (rand() < 0.08) continue;
      const teacherOptions = shuffle(
        subject.assignedTeachers.map((a) => teachers.find((t) => t._id.equals(a.teacher)))
      );
      let done = false;
      for (const teacher of teacherOptions) {
        for (const [days, minutes] of shuffle(patternsFor(subject.units))) {
          // weekends only for part-timers who asked for them
          if (days.some((d) => d >= 6) && teacher.type !== 'part-time') continue;
          const starts = [];
          for (let t = DAY_START; t + minutes <= DAY_END; t += 30) starts.push(t);
          for (const start of shuffle(starts)) {
            const end = start + minutes;
            const ok = days.every(
              (d) =>
                teacherAllows(teacher, d, start, end) &&
                isFree(`t:${teacher._id}`, d, start, end) &&
                isFree(sectionKey, d, start, end)
            );
            if (!ok) continue;
            const room = shuffle(roomsFor(subject, level)).find((r) =>
              days.every((d) => isFree(`r:${r._id}`, d, start, end))
            );
            if (!room) continue;
            for (const d of days) {
              book(`t:${teacher._id}`, d, start, end);
              book(sectionKey, d, start, end);
              book(`r:${room._id}`, d, start, end);
            }
            schedules.push({
              _id: oid(),
              teacher: teacher._id,
              subject: subject._id,
              course: course._id,
              semester: SEMESTER,
              isCompleted: true,
              // the app's upsert stores the year as a number (status lookups rely on it)
              yearSec: { year: ys.year, section: ys.section },
              schedules: days.map((day) => ({
                _id: oid(),
                day,
                room: { _id: room._id, code: room.code },
                times: [
                  {
                    _id: oid(),
                    start: toLabel(start),
                    end: toLabel(end),
                    courses: [
                      {
                        _id: course._id,
                        code: course.code,
                        name: course.name,
                        year: ys.year,
                        section: ys.section,
                      },
                    ],
                  },
                ],
              })),
              __v: 0,
            });
            placed++;
            done = true;
            break;
          }
          if (done) break;
        }
        if (done) break;
      }
    }
  }
}

// ---------------------------------------------------------------- write
const strip = (docs) =>
  docs.map((d) =>
    Object.fromEntries(Object.entries(d).filter(([k]) => !k.startsWith('_') || k === '_id' || k === '__v'))
  );

async function main() {
  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db;
  const names = ['teachers', 'subjects', 'rooms', 'courses', 'schedules'];
  const counts = await Promise.all(names.map((n) => db.collection(n).countDocuments()));
  const existing = counts.reduce((a, b) => a + b, 0);
  if (existing && !RESET) {
    console.log(
      `The database already has ${existing} records (${names
        .map((n, i) => `${n}: ${counts[i]}`)
        .join(', ')}).\nNothing was changed. Run "npm run seed -- --reset" to replace everything with sample data.`
    );
    await mongoose.disconnect();
    return;
  }
  if (RESET) {
    for (const n of names) await db.collection(n).deleteMany({});
  }
  await db.collection('rooms').insertMany(strip(rooms));
  await db.collection('teachers').insertMany(strip(teachers));
  await db.collection('subjects').insertMany(strip(subjects));
  await db.collection('courses').insertMany(strip(courses));
  if (schedules.length && !NO_SCHEDULES) await db.collection('schedules').insertMany(schedules);

  const sections = courses.reduce((n, c) => n + c.yearSections.length, 0);
  console.log(`Seeded ${MONGODB_URI.replace(/\/\/[^@]*@/, '//***@')}
  rooms:     ${rooms.length}
  teachers:  ${teachers.length} (${teachers.filter((t) => t.type === 'part-time').length} part-time)
  subjects:  ${subjects.length}
  courses:   ${courses.length} (${sections} year/sections)
  schedules: ${NO_SCHEDULES ? '0 (--no-schedules: use Auto-schedule on the Scheduler page)' : `${schedules.length} — 1st semester, ${placed}/${wanted} subject-sections placed`}`);
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect();
  process.exit(1);
});
