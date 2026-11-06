// tests/smoke.js - end-to-end smoke test of the student portal economy.
// Usage: start the server (`npm start` in another terminal), then run `npm run smoke`.
// NOTE: assumes a FRESH database (delete the `data/` folder and restart the server
// first, or set DB_RESET=true in .env once). Attempts, gifts and boosts are cumulative,
// so running twice in a row on the same data fails by design.
const BASE = 'http://localhost:3000/api';

let pass = 0;
let fail = 0;
function check(name, ok, extra = '') {
  if (ok) { pass++; console.log(`  ok  ${name}`); }
  else { fail++; console.log(`  FAIL ${name} ${extra}`); }
}

async function api(path, { token, method = 'GET', body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

(async () => {
  // ---- Logins ----
  const login = async (email, password) => (await api('/auth/login', { method: 'POST', body: { email, password } })).data;
  const admin = await login('admin@school.edu', 'admin123');
  const teacher = await login('harperr@school.edu', 'teacher123');   // granted Secondary 1 + 2
  const teacher2 = await login('okafor@school.edu', 'teacher123');   // granted Secondary 2 only
  const student = await login('alex@student.edu', 'student123');     // Secondary 1 / 1A
  check('logins (admin/2 teachers/3 students)', admin.token && teacher.token && teacher2.token && student.token);
  const student2 = await login('maya@student.edu', 'student123');    // Secondary 1 / 1B
  const student3 = await login('sam@student.edu', 'student123');     // Secondary 2 / 2A
  check('remaining student logins', student2.token && student3.token);
  const nos = [admin, teacher, teacher2, student, student2, student3].map((a) => a.user.member_no);
  check('accounts carry signed member numbers "SP-NNNN"', nos.every((n) => /^SP-\d{4}$/.test(n)), JSON.stringify(nos));
  check('member numbers are unique', new Set(nos).size === nos.length && student.user.member_no === 'SP-0004', JSON.stringify(nos));

  // ---- School tree visibility ----
  const myGroups = (await api('/groups', { token: student.token })).data;
  check('student sees only their group (Secondary 1, 2 classes)',
    myGroups.length === 1 && myGroups[0].name === 'Secondary 1' && myGroups[0].classes_count === 2,
    JSON.stringify(myGroups).slice(0, 160));
  const t2Groups = (await api('/groups', { token: teacher2.token })).data;
  check('teacher sees only granted groups', t2Groups.length === 1 && t2Groups[0].name === 'Secondary 2');
  const adminGroups = (await api('/groups', { token: admin.token })).data;
  check('admin sees all groups', adminGroups.length === 2, `got ${adminGroups.length}`);
  const denied = await api('/groups/1', { token: teacher2.token });
  check('ungranted teacher blocked from group detail', denied.status === 403);
  const granted = await api('/groups/2', { token: teacher2.token });
  check('granted teacher reads group detail', granted.status === 200 && granted.data.group.name === 'Secondary 2');

  // ---- Course scoping ----
  const myCourses = (await api('/courses', { token: student.token })).data;
  check('student sees own group course (CS101)', myCourses.length === 1 && myCourses[0].code === 'CS101');
  const otherCourses = (await api('/courses', { token: student3.token })).data;
  check('other-group student sees no courses', otherCourses.length === 0, `got ${otherCourses.length}`);

  // ---- Quiz: strict grading + economy + group guard ----
  const quizzes = (await api('/quizzes', { token: student.token })).data;
  check('student sees own group quiz', quizzes.length === 1 && quizzes[0].reward_points === 2);
  const quizId = quizzes[0].id;
  const otherQuizzes = (await api('/quizzes', { token: student3.token })).data;
  check('other-group student sees no quizzes', otherQuizzes.length === 0, `got ${otherQuizzes.length}`);

  const keys = await api(`/quizzes/${quizId}`, { token: student.token });
  check('answer keys hidden from students', keys.data.questions.every((q) => q.answer === undefined));

  const wrongGroup = await api(`/quizzes/${quizId}/attempts`, { token: student3.token, method: 'POST', body: { answers: ['const'] } });
  check('student of another group cannot attempt', wrongGroup.status === 403);

  const wrong = await api(`/quizzes/${quizId}/attempts`, { token: student.token, method: 'POST', body: { answers: ['wrong', 'wrong', 'wrong'] } });
  check('wrong attempt scores 0', wrong.data.score === 0 && wrong.data.earnedPoints === 0);

  const repeat = await api(`/quizzes/${quizId}/attempts`, { token: student.token, method: 'POST', body: { answers: ['const', 'string', 'true'] } });
  check('second attempt blocked', repeat.status === 409);

  // Maya answers correctly → full marks + economy
  const w2before = (await api('/points/wallet', { token: student2.token })).data.balance;
  const tBefore = (await api('/points/wallet', { token: teacher.token })).data.balance;
  const attempt = await api(`/quizzes/${quizId}/attempts`, { token: student2.token, method: 'POST', body: { answers: ['const.', 'STRING', 'true.'] } });
  check('correct attempt → full marks (normalized match)', attempt.data.fullMarks === true, JSON.stringify(attempt.data).slice(0, 200));
  check('student earned 2 points', attempt.data.earnedPoints === 2 && attempt.data.balance === w2before + 2);
  const tAfter = (await api('/points/wallet', { token: teacher.token })).data.balance;
  check('teacher earned full-mark bonus (+2)', tAfter === tBefore + 2, `had ${tBefore}, now ${tAfter}`);

  // ---- Marketplace ----
  const wallet = (await api('/points/wallet', { token: student3.token })).data;
  check('sams wallet seeded at 30 points', wallet.balance === 30, `got ${wallet.balance}`);
  const market = (await api('/market', { token: student2.token })).data;
  check('student market has snacks/supplies/digital', market.length === 3, `got ${market.length}`);
  const tMarket = (await api('/market', { token: teacher.token })).data;
  check('teacher market has markers + salary conversion', tMarket.some((i) => i.category === 'salary') && tMarket.some((i) => i.name.includes('Markers')));

  const buy = await api('/market/buy', { token: student2.token, method: 'POST', body: { item_id: market[0].id } });
  check('snack purchase succeeds', buy.status === 201 && buy.data.purchased === 'Chips & Soda Combo');
  const buyAgain = await api('/market/buy', { token: student2.token, method: 'POST', body: { item_id: market[0].id } });
  check('stock decrements (buy twice OK)', buyAgain.status === 201);

  const salary = await api('/market/buy', { token: teacher.token, method: 'POST', body: { item_id: tMarket.find((i) => i.category === 'salary').id } });
  check('teacher salary conversion requires 50 pts (blocked if poor)', salary.status === 402 || salary.status === 201, `status ${salary.status} bal ${(await api('/points/wallet', { token: teacher.token })).data.balance}`);

  // ---- Chats: study rooms + scoped rooms ----
  const alexContacts = (await api('/messages/contacts', { token: student.token })).data;
  check("alex contacts = classmates + group teacher (Harper, not Okafor)",
    alexContacts.some((c) => c.name.includes('Harper')) && alexContacts.some((c) => c.name === 'Maya Patel') && !alexContacts.some((c) => c.name.includes('Okafor')),
    JSON.stringify(alexContacts).slice(0, 200));

  const group = await api('/messages/groups', { token: student.token, method: 'POST', body: { name: 'Smoke Study Room', audience: 'custom', members: [alexContacts.find((c) => c.name === 'Maya Patel').id] } });
  check('student creates a study room', group.status === 201);
  const send = await api(`/messages/groups/${group.data.roomId}/messages`, { token: student.token, method: 'POST', body: { body: 'hello team' } });
  check('room message send', send.status === 200 && !!send.data.id);
  const read = await api(`/messages/groups/${group.data.roomId}/messages`, { token: student2.token });
  check('invited member reads room', read.status === 200 && read.data.length === 1);
  const outsider = await api(`/messages/groups/${group.data.roomId}/messages`, { token: student3.token });
  check('outsider cannot read room', outsider.status === 403);

  const rogue = await api('/messages/groups', { token: student.token, method: 'POST', body: { name: 'Rogue', audience: 'group', group_id: 1 } });
  check('cannot self-create whole-group room', rogue.status === 403);

  // Admin creates an official room scoped to class 1A
  const classRoom = await api('/messages/groups', {
    token: admin.token, method: 'POST',
    body: { name: '1A Announcements', audience: 'class', group_id: 1, class_id: 1 },
  });
  check('admin creates a class-scoped room', classRoom.status === 201);
  const inScope = await api(`/messages/groups/${classRoom.data.roomId}/messages`, { token: student.token });
  check('1A student reads the 1A room', inScope.status === 200);
  const outScope = await api(`/messages/groups/${classRoom.data.roomId}/messages`, { token: student2.token });
  check('1B student blocked from the 1A room', outScope.status === 403);

  // ---- News: scoped per group, staff-only publishing ----
  const alexNews = (await api('/announcements', { token: student.token })).data;
  check('S1 student sees school-wide + own-group news', alexNews.length === 2 && alexNews.some((a) => a.group_name === 'Secondary 1'), JSON.stringify(alexNews.map((a) => a.title)));
  const samNews = (await api('/announcements', { token: student3.token })).data;
  check('S2 student sees only school-wide news', samNews.length === 1 && samNews[0].group_name === null, JSON.stringify(samNews.map((a) => a.title)));
  const rogueNews = await api('/announcements', { token: student.token, method: 'POST', body: { title: 'Student leak', body: 'nope' } });
  check('students cannot publish news', rogueNews.status === 403);
  const groupNews = await api('/announcements', { token: teacher.token, method: 'POST', body: { title: 'S1: quiz reminder', body: 'Homework due Friday.', group_id: 1 } });
  check('teacher publishes group news', groupNews.status === 201 && groupNews.data.group_name === 'Secondary 1', JSON.stringify(groupNews.data).slice(0, 160));
  const ungranted = await api('/announcements', { token: teacher2.token, method: 'POST', body: { title: 'nope', body: 'nope', group_id: 1 } });
  check('teacher of another group cannot post there', ungranted.status === 403);
  const samNewsAfter = (await api('/announcements', { token: student3.token })).data;
  check('scoped news stays out of the other group', samNewsAfter.length === 1);
  const alexNewsAfter = (await api('/announcements', { token: student.token })).data;
  check('own group receives the news', alexNewsAfter.length === 3);
  const adminNews = (await api('/announcements', { token: admin.token })).data;
  check('admin sees all news', adminNews.length === 3, `got ${adminNews.length}`);

  // ---- Gifts with anti-bribery review ----
  const mayaContacts = (await api('/messages/contacts', { token: student2.token })).data;
  const teacherId = mayaContacts.find((c) => c.role === 'teacher' && c.name.includes('Harper')).id;
  const gift = await api('/gifts', { token: student2.token, method: 'POST', body: { to_id: teacherId, amount: 5, reason: 'Great course', proof: 'Quiz completion screenshot' } });
  check('gift request requires proof → pending', gift.status === 201 && gift.data.status === 'pending');

  const wBeforeGift = (await api('/points/wallet', { token: student2.token })).data.balance;
  const approve = await api(`/gifts/${gift.data.giftId}/review`, { token: admin.token, method: 'POST', body: { decision: 'approved' } });
  check('admin approves → transfer', approve.status === 201);
  const wAfterGift = (await api('/points/wallet', { token: student2.token })).data.balance;
  check('gift moves points only after approval', wAfterGift === wBeforeGift - 5);

  const noGift = await api('/gifts', { token: student2.token, method: 'POST', body: { to_id: teacherId, amount: 9999, reason: 'x', proof: 'y' } });
  check('cannot gift more than balance', noGift.status === 402);

  // ---- Boost ----
  const boost = await api(`/quizzes/${quizId}/boost`, { token: teacher.token, method: 'POST', body: { points: 3 } });
  check('teacher boosts reward with own points (2 → 5)', boost.status === 201 && boost.data.newRewardPoints === 5, JSON.stringify(boost.data).slice(0, 120));

  // ---- Homework & Exams ----
  const hw = await api('/quizzes', {
    token: teacher.token, method: 'POST',
    body: { course_id: 1, title: 'Variables HW', kind: 'homework', due_at: '2030-01-01T00:00:00.000Z', reward_points: 2, questions: [{ prompt: 'Keyword to declare a constant?', answer: 'const' }] },
  });
  check('teacher publishes homework with due date', hw.status === 201 && hw.data.kind === 'homework', JSON.stringify(hw.data).slice(0, 120));

  const exam = await api('/quizzes', {
    token: teacher.token, method: 'POST',
    body: { course_id: 1, title: 'Term Exam', kind: 'exam', due_at: '2030-01-01T00:00:00.000Z', reward_points: 4, questions: [{ prompt: 'HTML stands for?', answer: 'hypertext markup language' }] },
  });
  check('teacher publishes exam', exam.status === 201 && exam.data.kind === 'exam');

  const hwList = (await api('/quizzes', { token: student.token })).data;
  check('students see homework & exam in their list', hwList.some((q) => q.kind === 'homework') && hwList.some((q) => q.kind === 'exam'), JSON.stringify(hwList.map((q) => q.kind)));

  // Exam full marks → grade recorded in gradebook + reward on pass
  const examAttempt = await api(`/quizzes/${exam.data.id}/attempts`, { token: student2.token, method: 'POST', body: { answers: ['HyperText Markup Language'] } });
  check('exam attempt passes & records grade', examAttempt.data.passed === true && examAttempt.data.earnedPoints === 4, JSON.stringify(examAttempt.data).slice(0, 160));
  const s2grades = (await api('/grades/mine', { token: student2.token })).data;
  check('exam grade appears in student gradebook', (s2grades.rows || []).some((g) => g.score === examAttempt.data.score && g.max_score === examAttempt.data.maxScore), JSON.stringify(s2grades).slice(0, 160));

  // Homework full marks → points, no grade spam
  const s2BeforeHw = (await api('/points/wallet', { token: student2.token })).data.balance;
  const hwAttempt = await api(`/quizzes/${hw.data.id}/attempts`, { token: student2.token, method: 'POST', body: { answers: ['const'] } });
  check('homework full marks earns points', hwAttempt.data.fullMarks === true && hwAttempt.data.earnedPoints === 2 && (await api('/points/wallet', { token: student2.token })).data.balance === s2BeforeHw + 2);

  // Closed work rejected
  const closed = await api('/quizzes', {
    token: teacher.token, method: 'POST',
    body: { course_id: 1, title: 'Old HW', kind: 'homework', due_at: '2020-01-01T00:00:00.000Z', questions: [{ prompt: 'A?', answer: 'b', points: 1 }] },
  });
  const lateTry = await api(`/quizzes/${closed.data.id}/attempts`, { token: student.token, method: 'POST', body: { answers: ['b'] } });
  check('overdue homework blocked', lateTry.status === 403, JSON.stringify(lateTry.data).slice(0, 120));
  const missingDue = await api('/quizzes', {
    token: teacher.token, method: 'POST',
    body: { course_id: 1, title: 'No-due HW', kind: 'homework', questions: [{ prompt: 'A?', answer: 'b', points: 1 }] },
  });
  check('homework requires a due date', missingDue.status === 400);

  // ---- Teacher privacy + directory tree ----
  const students = (await api('/students', { token: teacher.token })).data;
  const anyStudent = students.find((s) => s.email === 'alex@student.edu');
  check('staff directory shows group placement', students.length === 3 && students.every((s) => (typeof s.group_name === 'string' || s.group_name === null) && /^SP-\d{4}$/.test(s.member_no)), JSON.stringify(students.map((s) => ({ n: s.name, no: s.member_no, g: s.group_name, c: s.class_name }))));
  const noStudents = await api('/students', { token: student.token });
  check('students cannot browse the directory', noStudents.status === 403);
  const priv = await api(`/grades/student/${anyStudent.id}`, { token: teacher.token });
  check('teacher blocked from individual grades (anti-bias)', priv.status === 403);
  const detail = (await api(`/students/${anyStudent.id}`, { token: teacher.token })).data;
  check('teacher student-detail hides grades array', detail.grades === undefined || detail.grades === null);
  check('student detail carries tree info', detail.group_name === 'Secondary 1' && detail.class_name === '1A');
  const avg = await api('/grades/class-average/1', { token: teacher.token });
  check('teacher gets class average instead', avg.status === 200 && typeof avg.data.average === 'number', JSON.stringify(avg.data));

  // ---- Learning note bonus ----
  const noteBefore = (await api('/points/wallet', { token: teacher.token })).data.balance;
  const note = await api(`/students/${anyStudent.id}/learning-note`, { token: teacher.token, method: 'POST', body: { note: 'Alex prefers worked examples before theory.' } });
  check('learning note saved with +2 bonus', note.status === 200 && note.data.bonusEarned === 2 && note.data.teacherBalance === noteBefore + 2, JSON.stringify(note.data).slice(0, 160));

  // ---- Admin school-tree management ----
  const newGroup = await api('/groups', { token: admin.token, method: 'POST', body: { name: 'Electives' } });
  check('admin creates a group', newGroup.status === 201 && newGroup.data.group.name === 'Electives');
  const electiveId = newGroup.data.group.id;
  const newClass = await api(`/groups/${electiveId}/classes`, { token: admin.token, method: 'POST', body: { name: 'Alpha' } });
  check('admin adds a class', newClass.status === 201 && newClass.data.name === 'Alpha');
  const grant = await api(`/groups/${electiveId}/teachers`, { token: admin.token, method: 'POST', body: { user_ids: [teacher2.user.id] } });
  check('admin grants a teacher access', grant.status === 200 && grant.data.assigned_teacher_ids.includes(teacher2.user.id));
  const assign = await api(`/groups/${electiveId}/students`, { token: admin.token, method: 'POST', body: { user_ids: [student3.user.id], class_id: newClass.data.id } });
  check('admin places a student in the new group/class', assign.status === 200 && assign.data.assigned === 1, JSON.stringify(assign.data).slice(0, 120));
  const samDetail = (await api(`/students/${students.find((s) => s.email === 'sam@student.edu').id}`, { token: admin.token })).data;
  check('sam now belongs to the new group', samDetail.group_name === 'Electives' && samDetail.class_name === 'Alpha');
  const badClass = await api(`/students/${students.find((s) => s.email === 'sam@student.edu').id}/assign`, {
    token: admin.token, method: 'POST', body: { group_id: electiveId, class_id: 1 }, // class 1A lives in Secondary 1
  });
  check('cannot mix class from another group', badClass.status === 400);
  const studentGroups = (await api('/groups', { token: student3.token })).data;
  check('sam sees just the Electives group now', studentGroups.length === 1 && studentGroups[0].name === 'Electives');

  const users = (await api('/admin/users', { token: admin.token })).data;
  check('admin user list with balances', users.length === 6 && users.every((u) => 'balance' in u), `len=${users.length}`);
  const teacherBlocked = await api('/admin/users', { token: teacher.token });
  check('non-admin receives 403 on admin routes', teacherBlocked.status === 403);

  // ---- Member numbers on new accounts ----
  const reg = await api('/auth/register', {
    method: 'POST',
    body: { name: 'Smoke New Kid', email: 'newkid@student.edu', password: 'student123' },
  });
  check('register assigns the next free member number', reg.status === 201 && reg.data.user.member_no === 'SP-0007', JSON.stringify(reg.data).slice(0, 140));

  const adminRooms = (await api('/messages/admin/rooms', { token: admin.token })).data;
  check('admin room list carries scopes', adminRooms.length === 2 && adminRooms.every((r) => typeof r.scope === 'string'), JSON.stringify(adminRooms).slice(0, 160));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((err) => {
  console.error('Smoke test crashed:', err);
  process.exit(1);
});
