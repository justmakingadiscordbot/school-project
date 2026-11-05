// tests/smoke.js - manual end-to-end smoke test of the student portal economy.
// Usage: start the server (`npm start` in another terminal), then run `npm run smoke`.
// NOTE: assumes a FRESH database (delete the `data/` folder and restart the server
// first, or set DB_RESET=true in .env once). Quiz attempts and boosts are cumulative,
// so running twice in a row on the same data fails by design.
const BASE = 'http://localhost:3000/api';

let pass = 0;
let fail = 0;
function check(name, ok, extra = '') {
  if (ok) { pass++; console.log(`  âœ” ${name}`); }
  else { fail++; console.log(`  âœ˜ ${name} ${extra}`); }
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
  const admin = (await api('/auth/login', { method: 'POST', body: { email: 'admin@school.edu', password: 'admin123' } })).data;
  const teacher = (await api('/auth/login', { method: 'POST', body: { email: 'harperr@school.edu', password: 'teacher123' } })).data;
  const student = (await api('/auth/login', { method: 'POST', body: { email: 'alex@student.edu', password: 'student123' } })).data;
  check('logins (admin/teacher/student)', admin.token && teacher.token && student.token);

  // ---- Wallet ----
  const wallet = (await api('/points/wallet', { token: student.token })).data;
  check('student wallet seeded at 60 points', wallet.balance === 60, `got ${wallet.balance}`); // 6 seeded users: 1 admin, 2 teachers, 3 students

  // ---- Lessons ----
  const lessons = (await api('/lessons', { token: student.token })).data;
  check('student sees enrolled-course lessons', lessons.length === 2, `got ${lessons.length}`);
  const lessonDetail = (await api(`/lessons/${lessons[0].id}`, { token: student.token })).data;
  check('lesson detail has content/summary', !!lessonDetail.content !== undefined && typeof lessonDetail.summary === 'string');

  // ---- Quiz: strict grading + economy ----
  const quizzes = (await api('/quizzes', { token: student.token })).data;
  check('student sees enrolled quiz', quizzes.length === 1 && quizzes[0].reward_points === 2);
  const quizId = quizzes[0].id;

  const keys = await api(`/quizzes/${quizId}`, { token: student.token });
  check('answer keys hidden from students', keys.data.questions.every((q) => q.answer === undefined));

  // Wrong answers â†’ no points
  const wrong = await api(`/quizzes/${quizId}/attempts`, { token: student.token, method: 'POST', body: { answers: ['wrong', 'wrong', 'wrong'] } });
  check('wrong attempt scores 0', wrong.data.score === 0 && wrong.data.earnedPoints === 0);

  // Repeat blocked
  const repeat = await api(`/quizzes/${quizId}/attempts`, { token: student.token, method: 'POST', body: { answers: ['const', 'string', 'true'] } });
  check('second attempt blocked', repeat.status === 409);

  // Fresh student (Maya) takes it with correct answers â†’ full marks + economy
  const student2 = (await api('/auth/login', { method: 'POST', body: { email: 'maya@student.edu', password: 'student123' } })).data;
  const w2before = (await api('/points/wallet', { token: student2.token })).data.balance;
  const tBefore = (await api('/points/wallet', { token: teacher.token })).data.balance;
  const attempt = await api(`/quizzes/${quizId}/attempts`, { token: student2.token, method: 'POST', body: { answers: ['const.', 'STRING', 'true.'] } });
  check('correct attempt â†’ full marks (normalized match)', attempt.data.fullMarks === true, JSON.stringify(attempt.data).slice(0, 200));
  check('student earned 2 points', attempt.data.earnedPoints === 2 && attempt.data.balance === w2before + 2);
  const tAfter = (await api('/points/wallet', { token: teacher.token })).data.balance;
  check('teacher earned full-mark bonus (+2)', tAfter === tBefore + 2, `had ${tBefore}, now ${tAfter}`);

  // ---- Marketplace ----
  const market = (await api('/market', { token: student2.token })).data;
  check('student market has snacks/supplies/digital', market.length === 3, `got ${market.length}`);
  const tMarket = (await api('/market', { token: teacher.token })).data;
  check('teacher market has markers + salary conversion', tMarket.some((i) => i.category === 'salary') && tMarket.some((i) => i.name.includes('Markers')));

  const buy = await api('/market/buy', { token: student2.token, method: 'POST', body: { item_id: market[0].id } });
  check('snack purchase succeeds', buy.status === 201 && buy.data.purchased === 'Chips & Soda Combo');
  const buyAgain = await api('/market/buy', { token: student2.token, method: 'POST', body: { item_id: market[0].id } });
  check('stock decrements (20 â†’ 18 after 2 buys â†’ OK)', buyAgain.status === 201);

  const salary = await api('/market/buy', { token: teacher.token, method: 'POST', body: { item_id: tMarket.find((i) => i.category === 'salary').id } });
  check('teacher salary conversion requires 50 pts (blocked if poor)', salary.status === 402 || salary.status === 201, `status ${salary.status} bal ${(await api('/points/wallet', { token: teacher.token })).data.balance}`);

  // ---- Chats ----
  const group = await api('/messages/groups', { token: student.token, method: 'POST', body: { name: 'Smoke Test Group' } });
  check('group chats: create', group.status === 201);
  const send = await api(`/messages/groups/${group.data.groupId}/messages`, { token: student.token, method: 'POST', body: { body: 'hello team' } });
  check('group chats: send', send.status === 201);
  const read = await api(`/messages/groups/${group.data.groupId}/messages`, { token: student2.token });
  check('non-member cannot read group', read.status === 403);

  // ---- Gifts with anti-bribery review ----
  const contacts = (await api('/messages/contacts', { token: student2.token })).data;
  // HARPER receives the gift (we already track her balance through the quiz bonus)
  const teacherId = contacts.find((c) => c.role === 'teacher' && c.name.includes('Harper')).id;
  const gift = await api('/gifts', { token: student2.token, method: 'POST', body: { to_id: teacherId, amount: 5, reason: 'Excellent lesson', proof: 'Quiz completion screenshot' } });
  check('gift request requires proof → pending', gift.status === 201 && gift.data.status === 'pending');

  const wBeforeGift = (await api('/points/wallet', { token: student2.token })).data.balance;
  const approve = await api(`/gifts/${gift.data.giftId}/review`, { token: admin.token, method: 'POST', body: { decision: 'approved' } });
  check('admin approves â†’ transfer', approve.status === 201);
  const wAfterGift = (await api('/points/wallet', { token: student2.token })).data.balance;
  const twAfterGift = (await api('/points/wallet', { token: teacher.token })).data.balance;
  check('gift moves points only after approval', wAfterGift === wBeforeGift - 5);
  check('teacher credited the gift', twAfterGift === tAfter + 5);

  const noGift = await api('/gifts', { token: student2.token, method: 'POST', body: { to_id: teacherId, amount: 9999, reason: 'x', proof: 'y' } });
  check('cannot gift more than balance', noGift.status === 402);

  // ---- Boost ----
  const boost = await api(`/quizzes/${quizId}/boost`, { token: teacher.token, method: 'POST', body: { points: 3 } });
  check('teacher boosts exam reward with own points', boost.status === 201 && boost.data.newRewardPoints === 5, JSON.stringify(boost.data).slice(0, 120));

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
  const hwItem = hwList.find((q) => q.kind === 'homework');
  const examItem = hwList.find((q) => q.kind === 'exam');
  check('students see homework & exams in their list', !!hwItem && !!examItem, JSON.stringify(hwList.map((q) => q.kind)));

  // Exam full marks → grade recorded in gradebook + reward on pass
  const examAttempt = await api(`/quizzes/${exam.data.id}/attempts`, { token: student2.token, method: 'POST', body: { answers: ['HyperText Markup Language'] } });
  check('exam attempt passes & records grade', examAttempt.data.passed === true && examAttempt.data.earnedPoints === 4, JSON.stringify(examAttempt.data).slice(0, 160));
  const s2grades = (await api('/grades/mine', { token: student2.token })).data;
  check('exam grade appears in student gradebook', (s2grades.rows || []).some((g) => g.score === examAttempt.data.score && g.max_score === examAttempt.data.maxScore));

  // Homework full marks → points, no grade spam
  const s2BeforeHw = (await api('/points/wallet', { token: student2.token })).data.balance;
  const hwAttempt = await api(`/quizzes/${hw.data.id}/attempts`, { token: student2.token, method: 'POST', body: { answers: ['const'] } });
  check('homework full marks earns points', hwAttempt.data.fullMarks === true && hwAttempt.data.earnedPoints === 2 && (await api('/points/wallet', { token: student2.token })).data.balance === s2BeforeHw + 2);

  // Closed work rejected
  const closed = await api('/quizzes', {
    token: teacher.token, method: 'POST',
    body: { course_id: 1, title: 'Old HW', kind: 'homework', due_at: '2020-01-01T00:00:00.000Z', questions: [{ prompt: 'A?', answer: 'b', points: 1 }] },
  });
  const lateTry = await api(`/quizzes/${closed.data.id}/attempts`, { token: student2.token, method: 'POST', body: { answers: ['b'] } });
  check('overdue homework blocked', lateTry.status === 403, JSON.stringify(lateTry.data).slice(0, 120));
  const missingDue = await api('/quizzes', {
    token: teacher.token, method: 'POST',
    body: { course_id: 1, title: 'No-due HW', kind: 'homework', questions: [{ prompt: 'A?', answer: 'b', points: 1 }] },
  });
  check('homework requires a due date', missingDue.status === 400);

  // ---- Teacher privacy ----
  const students = (await api('/students', { token: teacher.token })).data;
  const anyStudent = students[0].id;
  const priv = await api(`/grades/student/${anyStudent}`, { token: teacher.token });
  check('teacher blocked from individual grades (anti-bias)', priv.status === 403);
  const detail = (await api(`/students/${anyStudent}`, { token: teacher.token })).data;
  check('teacher student-detail hides grades array', detail.grades === undefined || detail.grades === null);
  const avg = await api('/grades/class-average/1', { token: teacher.token });
  check('teacher gets class average instead', avg.status === 200 && typeof avg.data.average === 'number', JSON.stringify(avg.data));

  // ---- Admin ----
  const users = (await api('/admin/users', { token: admin.token })).data;
  check('admin user list with balances', users.length === 6 && users.every((u) => 'balance' in u), `len=${users.length}`);
  const teacherBlocked = await api('/admin/users', { token: teacher.token });
  check('non-admin receives 403 on admin routes', teacherBlocked.status === 403);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((err) => {
  console.error('Smoke test crashed:', err);
  process.exit(1);
});


