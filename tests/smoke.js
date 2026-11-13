// tests/smoke.js - end-to-end smoke test of the single-school student portal.
// Usage: start the server (`npm start`), then run `node tests/smoke.js`.
// NOTE: assumes a FRESH database (delete the `data/` folder and restart first).
// The portal seeds only the admin account — this test builds everything else
// through the real API (groups, classes, the AI roster flow, subjects, quizzes,
// market, chats), so anything saved stays behind. Running twice fails by design.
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
  // ---- the seeded admin ----
  const admin = (await api('/auth/login', { method: 'POST', body: { userId: 'admin', password: 'admin123' } })).data;
  check('seeded admin logs in by ID', admin.token && admin.user.login_id === 'admin' && admin.user.role === 'admin');
  check('admin carries member number "SP-0001"', admin.user.member_no === 'SP-0001');
  const noEmail = await api('/auth/login', { method: 'POST', body: { userId: 'admin@school.edu', password: 'x' } });
  check('email logins no longer exist', noEmail.status === 401);
  const badPw = await api('/auth/login', { method: 'POST', body: { userId: 'admin', password: 'wrong' } });
  check('wrong password rejected', badPw.status === 401);

  // ---- the school tree ----
  const g = await api('/groups', { token: admin.token, method: 'POST', body: { name: 'Secondary 1' } });
  check('admin creates a group', g.status === 201 && g.data.group.name === 'Secondary 1');
  const groupId = g.data.group.id;
  const k = await api(`/groups/${groupId}/classes`, { token: admin.token, method: 'POST', body: { name: '1A' } });
  check('admin adds a class', k.status === 201 && k.data.name === '1A');

  // ---- the AI roster flow: photo of the name sheet -> accounts ----
  const fs = require('fs');
  const roster = fs.readFileSync('tests/fixtures/roster.png').toString('base64');
  const img = 'data:image/png;base64,' + roster;
  const r = await api('/admin/roster', { token: admin.token, method: 'POST', body: { group_id: groupId, class_id: k.data.id, images: [img] } });
  check('AI reads the class sheet and creates one account per name', r.status === 201 && r.data.accounts.length === 5, JSON.stringify(r.data).slice(0, 160));
  check('every account has a login ID and a random password', r.data.accounts.every((a) => /^sp-\d+$/.test(a.userId) && a.password.length === 8));
  const rosterAccounts = r.data.accounts;
  const student = (await api('/auth/login', { method: 'POST', body: { userId: rosterAccounts[0].userId, password: rosterAccounts[0].password } })).data;
  check('a created student logs in with their ID + password', !!student.token && student.user.name === rosterAccounts[0].name && student.user.role === 'student');
  const wrong = await api('/auth/login', { method: 'POST', body: { userId: rosterAccounts[0].userId, password: 'nope' } });
  check('wrong password rejected', wrong.status === 401);
  const dup = await api('/admin/roster', { token: admin.token, method: 'POST', body: { group_id: groupId, class_id: k.data.id, images: [img] } });
  check('re-uploading the same sheet skips every duplicate name', dup.status === 409, JSON.stringify(dup.data).slice(0, 100));
  const pdfOk = typeof r.data.pdf === 'string' && r.data.pdf.startsWith('data:application/pdf;base64,');
  check('a credentials PDF is generated', pdfOk);
  if (pdfOk) fs.writeFileSync('testpics/credentials.pdf', Buffer.from(r.data.pdf.split(',')[1], 'base64'));

  // the roster placed the students in the group+class automatically
  const groupsForStudent = (await api('/groups', { token: student.token })).data;
  check('the roster placed the student in the group', groupsForStudent.length === 1 && groupsForStudent[0].name === 'Secondary 1');
  const detail = (await api(`/groups/${groupId}`, { token: admin.token })).data;
  const cls1a = detail.classes.find((c) => c.name === '1A');
  check('the roster placed the students in the class', cls1a && cls1a.students >= 1);

  // ---- staff creation ----
  const staff = await api('/admin/staff', { token: admin.token, method: 'POST', body: { name: 'Ms. Harper', role: 'teacher' } });
  check('admin adds a staff member with credentials', staff.status === 201 && staff.data.loginId && staff.data.password);
  const staffLogin = (await api('/auth/login', { method: 'POST', body: { userId: staff.data.loginId, password: staff.data.password } })).data;
  check('the new staff member can log in', staffLogin.token && staffLogin.user.role === 'teacher');
  const grant = await api(`/groups/${groupId}/teachers`, { token: admin.token, method: 'POST', body: { user_ids: [staffLogin.user.id] } });
  check('admin grants the teacher to the group', grant.status === 200 && grant.data.assigned_teacher_ids.includes(staffLogin.user.id));
  const staffRoster = await api('/admin/roster', { token: staffLogin.token, method: 'POST', body: { group_id: groupId, images: [img] } });
  check('teachers cannot use the roster flow', staffRoster.status === 403);

  // ---- student visibility ----
  const studentsPage = (await api('/students', { token: admin.token })).data;
  check('the directory shows every member with a role', studentsPage.length >= 6 && studentsPage.every((s) => ['student', 'teacher', 'admin', 'parent'].includes(s.role)));
  check('the admin sees member passwords in the directory', studentsPage.filter((s) => s.role === 'student').every((s) => typeof s.initial_password === 'string' && s.initial_password.length === 8));
  const teacherSees = (await api('/students', { token: staffLogin.token })).data;
  check('teachers do not see passwords', teacherSees.every((s) => s.initial_password === undefined));

  // ---- kick removes the account entirely ----
  const kickTarget = studentsPage.find((s) => s.role === 'student' && s.name === rosterAccounts[4].name);
  const kicked = await api(`/admin/users/${kickTarget.id}/kick`, { token: admin.token, method: 'POST' });
  check('kick deletes the member account', kicked.status === 200 && kicked.data.kicked === kickTarget.name);
  const gone = await api('/auth/login', { method: 'POST', body: { userId: kickTarget.login_id, password: 'whatever' } });
  check('the kicked member can no longer log in', gone.status === 401);

  // ---- self-registration is gone ----
  const reg = await api('/auth/register', { method: 'POST', body: { name: 'X', email: 'y@y.edu', password: 'x' } });
  check('self-registration removed', reg.status === 404);

  // ---- course record ----
  const course = await api('/courses', { token: admin.token, method: 'POST', body: { code: 'CS101', title: 'Intro to Programming', group_id: groupId } });
  check('admin opens a course record', course.status === 201 && course.data.code === 'CS101');

  // ---- news: whole-school only ----
  const nw = await api('/announcements', { token: admin.token, method: 'POST', body: { title: 'Welcome', body: 'Portal is live.' } });
  check('admin publishes school news', nw.status === 201);

  // ---- funding through admin adjustments ----
  await api('/admin/points-adjust', { token: admin.token, method: 'POST', body: { user_id: student.user.id, amount: 30, reason: 'Term start allowance' } });
  const w1 = (await api('/points/wallet', { token: student.token })).data;
  check('admin allowance recorded', w1.balance === 30, `got ${w1.balance}`);

  // ---- quiz engine (teacher publishes through the internal endpoint) ----
  const quiz = await api('/quizzes', {
    token: staffLogin.token, method: 'POST',
    body: { course_id: course.data.id, title: 'Variables Check', reward_points: 2, questions: [
      { prompt: 'Which keyword creates a constant binding?', answer: 'const' },
      { prompt: 'What data type is "hello"?', answer: 'string' },
      { prompt: 'True or false: an object can group related data.', answer: 'true' },
    ] },
  });
  check('teacher publishes a quiz', quiz.status === 201 && quiz.data.kind === 'quiz');

  const keys = await api(`/quizzes/${quiz.data.id}`, { token: student.token });
  check('answer keys hidden from students', keys.data.questions.every((q) => q.answer === undefined));
  const attempt = await api(`/quizzes/${quiz.data.id}/attempts`, { token: student.token, method: 'POST', body: { answers: ['const', 'string', 'true'] } });
  check('correct attempt scores full marks', attempt.status === 201 && attempt.data.fullMarks === true && attempt.data.earnedPoints === 2, JSON.stringify(attempt.data).slice(0, 120));
  const repeat = await api(`/quizzes/${quiz.data.id}/attempts`, { token: student.token, method: 'POST', body: { answers: ['const', 'string', 'true'] } });
  check('second attempt blocked', repeat.status === 409);

  // ---- market (admin builds the inventory through the real API) ----
  const snack = await api('/market/items', { token: admin.token, method: 'POST', body: { name: 'Chips & Soda Combo', category: 'snack', cost_points: 5, stock: 20, description: 'Cafeteria' } });
  check('admin adds a market item', snack.status === 201);
  const buy = await api('/market/buy', { token: student.token, method: 'POST', body: { item_id: snack.data.id } });
  check('purchase succeeds', buy.status === 201 && buy.data.balance === 27, JSON.stringify(buy.data).slice(0, 120));

  // ---- chats: school-made rooms only ----
  const studentRooms = (await api('/messages/groups', { token: student.token })).data;
  const classChat = studentRooms.find((r) => r.name.includes('1A'));
  check('creating a class auto-created its chat', !!classChat);
  const blocked = await api('/messages/groups', { token: student.token, method: 'POST', body: { name: 'Sneaky', audience: 'custom' } });
  check('students cannot create rooms', blocked.status === 403);
  const send = await api(`/messages/groups/${classChat.id}/messages`, { token: student.token, method: 'POST', body: { body: 'hello' } });
  check('class chat message send', send.status === 200);

  // ---- admin overviews ----
  const users = (await api('/admin/users', { token: admin.token })).data;
  check('admin user list carries roles and balances', users.every((u) => 'balance' in u && ['student', 'teacher', 'admin', 'parent'].includes(u.role)));
  const forbidden = await api('/admin/users', { token: student.token });
  check('students are blocked from admin routes', forbidden.status === 403);
  const stats = await api('/dashboard/stats', { token: staffLogin.token });
  check('staff can read school stats', stats.status === 200 && typeof stats.data.students === 'number');

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((err) => {
  console.error('Smoke test crashed:', err);
  process.exit(1);
});
