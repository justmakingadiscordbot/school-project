// tests/smoke.js - end-to-end smoke test of the multi-school student portal economy.
// Usage: start the server (`npm start` in another terminal), then run `npm run smoke`.
// NOTE: assumes a FRESH database (delete the `data/` folder and restart the server
// first, or set DB_RESET=true in .env once). The portal seeds NOTHING — this test
// builds two whole schools through the real API (register → create/join school →
// groups → courses → quizzes → market → news → chats), so anything saved stays
// behind. Running twice in a row on the same data fails by design.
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
  const register = async (name, email, password = 'student123') =>
    (await api('/auth/register', { method: 'POST', body: { name, email, password } })).data;

  // ---- accounts are born school-less; the creator founds the school ----
  const admin = await register('Admin Team', 'admin@school.edu', 'admin123');
  check('registration works (school-less student)', admin.token && admin.user.role === 'student' && !admin.user.school_id);
  check('first account carries member number "SP-0001"', admin.user.member_no === 'SP-0001');

  const created = await api('/schools', { token: admin.token, method: 'POST', body: { name: 'Riverside High' } });
  check('creator founds a school and becomes its admin', created.status === 201 && created.data.school.name === 'Riverside High' && created.data.role === 'admin');
  const schoolCode = created.data.school.code;
  check('school code is 6 unambiguous characters', /^[2-9A-HJKMNP-Z]{6}$/.test(schoolCode), schoolCode);

  const dupSchool = await api('/schools', { token: admin.token, method: 'POST', body: { name: 'Riverside High' } });
  check('duplicate school name rejected', dupSchool.status === 409);
  const again = await api('/schools', { token: admin.token, method: 'POST', body: { name: 'Second School' } });
  check('creator cannot found a second school', again.status === 409);

  // ---- the teacher joins with the code (case-insensitive), starts as student ----
  const teacher = await register('Ms. Harper', 'harperr@school.edu', 'teacher123');
  check('second account carries "SP-0002"', teacher.user.member_no === 'SP-0002');
  const joined = await api('/schools/join', { token: teacher.token, method: 'POST', body: { code: schoolCode.toLowerCase() } });
  check('joining with the code works case-insensitively', joined.status === 200 && joined.data.school.id && joined.data.role === 'student');

  // the school admin promotes the joiner to teacher
  const promote = await api(`/admin/users/${teacher.user.id}/role`, { token: admin.token, method: 'POST', body: { role: 'teacher' } });
  check('school admin promotes the joiner to teacher', promote.status === 200 && promote.data.newRole === 'teacher');
  const teacherNow = (await api('/auth/me', { token: teacher.token })).data;
  check('role change applies immediately on the next call', teacherNow.role === 'teacher' && teacherNow.school_name === 'Riverside High');

  // ---- the student joins; a rival founder builds school B ----
  const student = await register('Alex Chen', 'alex@student.edu', 'student123');
  check('third account carries "SP-0003"', student.user.member_no === 'SP-0003');
  const badCode = await api('/schools/join', { token: student.token, method: 'POST', body: { code: 'ZZZZZZ' } });
  check('wrong code rejected', badCode.status === 404);
  await api('/schools/join', { token: student.token, method: 'POST', body: { code: schoolCode } });
  const kid = await register('New Kid', 'newkid@student.edu', 'student123');
  const schoolB = await api('/schools', { token: kid.token, method: 'POST', body: { name: 'Other Academy' } });
  check('a second school exists for isolation checks', schoolB.status === 201 && schoolB.data.school.code !== schoolCode);
  check('fourth account carries "SP-0004"', kid.user.member_no === 'SP-0004');

  // ---- blank-slate checks (nothing premade) ----
  const w0 = (await api('/points/wallet', { token: student.token })).data;
  check('student starts at 0 points', w0.balance === 0, `got ${w0.balance}`);
  const tw0 = (await api('/points/wallet', { token: teacher.token })).data;
  check('teacher starts at 0 points', tw0.balance === 0, `got ${tw0.balance}`);
  const emptyCourses = await api('/courses', { token: student.token });
  check('no premade courses', emptyCourses.status === 200 && emptyCourses.data.length === 0);
  const emptyQuizzes = await api('/quizzes', { token: student.token });
  check('no premade quizzes', emptyQuizzes.status === 200 && emptyQuizzes.data.length === 0);
  const emptyMarket = await api('/market', { token: student.token });
  check('no premade market items', emptyMarket.status === 200 && emptyMarket.data.length === 0);
  const emptyNews = await api('/announcements', { token: student.token });
  check('no premade news', emptyNews.status === 200 && emptyNews.data.length === 0);
  const emptyGroups = await api('/groups', { token: teacher.token });
  check('no premade groups', emptyGroups.status === 200 && emptyGroups.data.length === 0);

  // ---- the school admin builds the tree through the real API ----
  const g = await api('/groups', { token: admin.token, method: 'POST', body: { name: 'Secondary 1' } });
  check('admin creates a group', g.status === 201 && g.data.group.name === 'Secondary 1');
  const groupId = g.data.group.id;
  const k = await api(`/groups/${groupId}/classes`, { token: admin.token, method: 'POST', body: { name: '1A' } });
  check('admin adds a class', k.status === 201 && k.data.name === '1A');
  const grant = await api(`/groups/${groupId}/teachers`, { token: admin.token, method: 'POST', body: { user_ids: [teacher.user.id] } });
  check('admin grants the teacher access', grant.status === 200 && grant.data.assigned_teacher_ids.includes(teacher.user.id));
  const assign = await api(`/groups/${groupId}/students`, { token: admin.token, method: 'POST', body: { user_ids: [student.user.id], class_id: k.data.id } });
  check('admin places the student in group+class', assign.status === 200 && assign.data.assigned === 1);
  const myGroups = (await api('/groups', { token: student.token })).data;
  check('student sees exactly their group', myGroups.length === 1 && myGroups[0].name === 'Secondary 1');
  const tGroups = (await api('/groups', { token: teacher.token })).data;
  check('granted teacher sees the group', tGroups.length === 1 && tGroups[0].name === 'Secondary 1');
  const kidGroups = await api('/groups', { token: kid.token });
  check('the other school sees none of them', kidGroups.status === 200 && kidGroups.data.length === 0);

  // ---- subjects: the curriculum layer (admin creates per group, assigns one teacher) ----
  const subj = await api('/subjects', { token: admin.token, method: 'POST', body: { name: 'Biology', group_id: groupId, teacher_id: teacher.user.id } });
  check('admin creates a subject for the group, assigned to the teacher', subj.status === 201 && subj.data.subject.teacher_name === 'Ms. Harper' && subj.data.subject.group_name === 'Secondary 1', JSON.stringify(subj.data).slice(0, 160));
  const subjectId = subj.data.subject.id;
  const subjStudent = (await api('/subjects', { token: student.token })).data;
  check('students see their own group subjects', subjStudent.length === 1 && subjStudent[0].name === 'Biology');
  const subjKid = (await api('/subjects', { token: kid.token })).data;
  check('ungrouped students see no subjects', subjKid.length === 0);
  const subjNoGroup = await api('/subjects', { token: admin.token, method: 'POST', body: { name: 'Physics' } });
  check('a subject requires a group', subjNoGroup.status === 400);
  const subjWrongTeacher = await api('/subjects', { token: admin.token, method: 'POST', body: { name: 'Physics', group_id: groupId, teacher_id: kid.user.id } });
  check('subjects cannot be assigned across schools', subjWrongTeacher.status === 404);

  // ---- course record inside the subject (admin opens it; the AI lesson flow creates its own) ----
  const course = await api('/courses', { token: admin.token, method: 'POST', body: { code: 'CS101', title: 'Intro to Programming', subject_id: subjectId } });
  check('admin opens a course record in the subject', course.status === 201 && course.data.code === 'CS101' && course.data.subject_id === subjectId, JSON.stringify(course.data));
  const myCourses = await api('/courses', { token: student.token });
  check('student sees the school course', myCourses.data.length === 1 && myCourses.data[0].code === 'CS101');
  const kidCourses = await api('/courses', { token: kid.token });
  check('the other school sees no courses', kidCourses.status === 200 && kidCourses.data.length === 0);
  const rogueCourse = await api('/courses', { token: student.token, method: 'POST', body: { code: 'NOPE', title: 'x' } });
  check('students cannot open course records', rogueCourse.status === 403);

  // ---- news: whole-school + group-scoped, staff-only ----
  const nwSchool = await api('/announcements', { token: admin.token, method: 'POST', body: { title: 'Welcome', body: 'Portal is live.' } });
  check('admin publishes whole-school news', nwSchool.status === 201 && nwSchool.data.group_name === null);
  const nwGroup = await api('/announcements', { token: teacher.token, method: 'POST', body: { title: 'S1 note', body: 'First course is open.', group_id: groupId } });
  check('teacher publishes group news', nwGroup.status === 201 && nwGroup.data.group_name === 'Secondary 1');
  const studentNews = await api('/announcements', { token: student.token });
  check('student sees whole-school + own group news', studentNews.data.length === 2);
  const kidNews = await api('/announcements', { token: kid.token });
  check('the other school sees no news', kidNews.status === 200 && kidNews.data.length === 0);
  const rogueNews = await api('/announcements', { token: student.token, method: 'POST', body: { title: 'x', body: 'x' } });
  check('students cannot publish news', rogueNews.status === 403);

  // ---- funding through real admin adjustments (no free points in the seed) ----
  await api('/admin/points-adjust', { token: admin.token, method: 'POST', body: { user_id: student.user.id, amount: 30, reason: 'Term start allowance' } });
  const w1 = (await api('/points/wallet', { token: student.token })).data;
  check('admin allowance recorded', w1.balance === 30, `got ${w1.balance}`);
  const kidAdjust = await api('/admin/points-adjust', { token: admin.token, method: 'POST', body: { user_id: kid.user.id, amount: 10, reason: 'nope' } });
  check('admin cannot adjust accounts of another school', kidAdjust.status === 404);

  // ---- quiz engine (teacher publishes through the internal endpoint) ----
  const quiz = await api('/quizzes', {
    token: teacher.token, method: 'POST',
    body: { course_id: course.data.id, title: 'Variables Check', reward_points: 2, questions: [
      { prompt: 'Which keyword creates a constant binding?', answer: 'const' },
      { prompt: 'What data type is "hello"?', answer: 'string' },
      { prompt: 'True or false: an object can group related data.', answer: 'true' },
    ] },
  });
  check('teacher publishes a quiz on the course', quiz.status === 201 && quiz.data.kind === 'quiz');
  const quizId = quiz.data.id;

  const quizzes = await api('/quizzes', { token: student.token });
  check('quiz visible to the group', quizzes.data.length === 1 && quizzes.data[0].reward_points === 2);
  const kidQuizzes = await api('/quizzes', { token: kid.token });
  check('the other school sees no quizzes', kidQuizzes.data.length === 0);

  const keys = await api(`/quizzes/${quizId}`, { token: student.token });
  check('answer keys hidden from students', keys.data.questions.every((q) => q.answer === undefined));
  const wrongSchoolAttempt = await api(`/quizzes/${quizId}/attempts`, { token: kid.token, method: 'POST', body: { answers: ['const', 'string', 'true'] } });
  check('the other school cannot attempt', wrongSchoolAttempt.status === 403);

  const wrong = await api(`/quizzes/${quizId}/attempts`, { token: student.token, method: 'POST', body: { answers: ['wrong', 'wrong', 'wrong'] } });
  check('wrong attempt scores 0', wrong.data.score === 0 && wrong.data.earnedPoints === 0);
  const repeat = await api(`/quizzes/${quizId}/attempts`, { token: student.token, method: 'POST', body: { answers: ['const', 'string', 'true'] } });
  check('second attempt blocked', repeat.status === 409);

  // ---- market: a student economy (no teacher shop, no gifts) ----
  const snack = await api('/market/items', { token: admin.token, method: 'POST', body: { name: 'Chips & Soda Combo', category: 'snack', cost_points: 5, stock: 20, description: 'Cafeteria' } });
  check('admin adds a market item', snack.status === 201 && snack.data.name === 'Chips & Soda Combo');
  const salaryItem = await api('/market/items', { token: admin.token, method: 'POST', body: { name: 'Salary Conversion', category: 'salary', cost_points: 50 } });
  check('teacher-only salary items are gone', salaryItem.status === 400);
  const rogueItem = await api('/market/items', { token: student.token, method: 'POST', body: { name: 'Nope', category: 'snack', cost_points: 1 } });
  check('students cannot manage inventory', rogueItem.status === 403);

  const buy = await api('/market/buy', { token: student.token, method: 'POST', body: { item_id: snack.data.id } });
  check('purchase succeeds & spends 5', buy.status === 201 && buy.data.purchased === 'Chips & Soda Combo' && buy.data.balance === 25, JSON.stringify(buy.data).slice(0, 140));
  const buyAgain = await api('/market/buy', { token: student.token, method: 'POST', body: { item_id: snack.data.id } });
  check('second purchase ok (stock decremented)', buyAgain.status === 201);
  const teacherBuys = await api('/market/buy', { token: teacher.token, method: 'POST', body: { item_id: snack.data.id } });
  check('the market is student-only', teacherBuys.status === 403);

  // ---- gifting teachers is gone ----
  const contacts = await api('/messages/contacts', { token: student.token });
  const teacherId = contacts.data.find((c) => c.role === 'teacher').id;
  const giftGone = await api('/gifts', { token: student.token, method: 'POST', body: { to_id: teacherId, amount: 5, reason: 'x', proof: 'y' } });
  check('the gift flow is removed', giftGone.status === 404);

  // ---- homework & exams (fixed sizes: homework 15, exam 5) ----
  const hwQuestions = Array.from({ length: 15 }, (_, i) => ({ prompt: `Type the keyword number ${i + 1}.`, answer: `kw${i + 1}` }));
  const hw = await api('/quizzes', {
    token: teacher.token, method: 'POST',
    body: { course_id: course.data.id, title: 'Variables HW', kind: 'homework', due_at: '2030-01-01T00:00:00.000Z', reward_points: 2, questions: hwQuestions },
  });
  check('teacher publishes homework with a due date', hw.status === 201 && hw.data.kind === 'homework');
  const exam = await api('/quizzes', {
    token: teacher.token, method: 'POST',
    body: {
      course_id: course.data.id, title: 'Term Exam', kind: 'exam', due_at: '2030-01-01T00:00:00.000Z', reward_points: 4,
      questions: [
        { type: 'short', prompt: 'What does HTML stand for?', answer: 'hypertext markup language' },
        { type: 'true_false', prompt: 'HTML describes the structure of a web page.', answer: 'true' },
        { type: 'multiple_choice', prompt: 'Which one is a markup language?', answer: 'HTML', options: ['HTML', 'SQL', 'HTTP', 'JSON'] },
        { type: 'complete', prompt: 'HTML defines the web page ______.', answer: 'structure' },
        { type: 'short', prompt: 'One outdated HTML file extension is?', answer: '.html|.htm' },
      ],
    },
  });
  check('teacher publishes an exam', exam.status === 201 && exam.data.kind === 'exam');

  // fixed paper sizes are enforced, plus per-type answer-key rules
  const badExamCount = await api('/quizzes', {
    token: teacher.token, method: 'POST',
    body: { course_id: course.data.id, title: 'Short exam', kind: 'exam', due_at: '2030-01-01T00:00:00.000Z', questions: Array.from({ length: 4 }, (_, i) => ({ prompt: `Q${i}.`, answer: `a${i}` })) },
  });
  check('an exam must carry exactly 5 questions', badExamCount.status === 400, `status ${badExamCount.status}`);
  const badHwCount = await api('/quizzes', {
    token: teacher.token, method: 'POST',
    body: { course_id: course.data.id, title: 'Short HW', kind: 'homework', due_at: '2030-01-01T00:00:00.000Z', questions: Array.from({ length: 14 }, (_, i) => ({ prompt: `Q${i}.`, answer: `a${i}` })) },
  });
  check('homework must carry exactly 15 questions', badHwCount.status === 400, `status ${badHwCount.status}`);
  const badTf = await api('/quizzes', {
    token: teacher.token, method: 'POST',
    body: { course_id: course.data.id, title: 'Broken TF', kind: 'quiz', reward_points: 0, questions: [{ type: 'true_false', prompt: 'Q?', answer: 'maybe' }] },
  });
  check('true/false keys must be the word true or false', badTf.status === 400);
  const badMc = await api('/quizzes', {
    token: teacher.token, method: 'POST',
    body: { course_id: course.data.id, title: 'Broken MC', kind: 'quiz', reward_points: 0, questions: [{ type: 'multiple_choice', prompt: 'Q?', answer: 'Secret Option', options: ['A', 'B'] }] },
  });
  check('multiple-choice keys must be one of the options', badMc.status === 400);

  const examPreview = await api(`/quizzes/${exam.data.id}`, { token: student.token });
  const mcRow = (examPreview.data.questions || []).find((q) => q.type === 'multiple_choice');
  check('students see types + options, never keys', Array.isArray(mcRow?.options) && mcRow.options.length === 4 && examPreview.data.questions.every((q) => q.answer === undefined), JSON.stringify(examPreview.data.questions?.[2]).slice(0, 160));

  const missingDue = await api('/quizzes', {
    token: teacher.token, method: 'POST',
    body: { course_id: course.data.id, title: 'No-due HW', kind: 'homework', questions: hwQuestions },
  });
  check('homework requires a due date', missingDue.status === 400);
  const closed = await api('/quizzes', {
    token: teacher.token, method: 'POST',
    body: { course_id: course.data.id, title: 'Old HW', kind: 'homework', due_at: '2020-01-01T00:00:00.000Z', questions: hwQuestions },
  });
  const lateTry = await api(`/quizzes/${closed.data.id}/attempts`, { token: student.token, method: 'POST', body: { answers: hwQuestions.map((q) => q.answer) } });
  check('overdue homework blocked', lateTry.status === 403);

  // teacher reward boosting is gone with the teacher economy
  const boostGone = await api(`/quizzes/${quizId}/boost`, { token: teacher.token, method: 'POST', body: { points: 3 } });
  check('the teacher boost endpoint is removed', boostGone.status === 404);

  // ---- the general AI assistant (student-only, cross-course) ----
  const coachEmpty = await api('/ai/coach', { token: student.token });
  check('assistant history starts empty', coachEmpty.status === 200 && coachEmpty.data.length === 0);
  const coachAsk = await api('/ai/coach', { token: student.token, method: 'POST', body: { question: 'What should I study today?' } });
  check('the assistant answers with course context', coachAsk.status === 200 && typeof coachAsk.data.answer === 'string' && coachAsk.data.answer.length > 20, JSON.stringify(coachAsk.data).slice(0, 120));
  const coachHistory = await api('/ai/coach', { token: student.token });
  check('assistant keeps the transcript', coachHistory.data.length === 2 && coachHistory.data[0].role === 'student');
  const coachStaff = await api('/ai/coach', { token: teacher.token, method: 'POST', body: { question: 'hi' } });
  check('the assistant is student-only', coachStaff.status === 403);
  await api('/ai/coach', { token: student.token, method: 'DELETE' });
  const coachCleared = await api('/ai/coach', { token: student.token });
  check('assistant chat clears', coachCleared.data.length === 0);

  // ---- teacher authoring endpoints exist and are guarded ----
  const noMaterial = await api('/ai/materials/999/questions', { token: teacher.token, method: 'POST', body: { prompt: 'x', answer: 'y' } });
  check('hand-added questions need a real material', noMaterial.status === 404);
  const editNoMaterial = await api('/ai/materials/999', { token: teacher.token, method: 'PATCH', body: { summary: 'x' } });
  check('summary editing needs a real material', editNoMaterial.status === 404);
  const studentAdds = await api('/ai/materials/1/questions', { token: student.token, method: 'POST', body: { prompt: 'x', answer: 'y' } });
  check('students cannot author questions', studentAdds.status === 403);

  // ---- grades are real attempts, not rows from thin air ----
  const kindList = (await api('/quizzes', { token: student.token })).data;
  check('student sees quiz + homework + exam', kindList.length === 4 && kindList.some((q) => q.kind === 'homework') && kindList.some((q) => q.kind === 'exam'), JSON.stringify(kindList.map((q) => q.kind)));

  // exam: strict grading, pass reward, grade recorded
  const examAttempt = await api(`/quizzes/${exam.data.id}/attempts`, {
    token: student.token, method: 'POST',
    body: { answers: ['HyperText Markup Language', 'True', 'HTML', 'structure', '.htm'] },
  });
  check('exam (all four types marked strictly) passes & records grade', examAttempt.data.passed === true && examAttempt.data.earnedPoints === 4, JSON.stringify(examAttempt.data).slice(0, 160));
  const mine = (await api('/grades/mine', { token: student.token })).data;
  check('exam grade appears in the student gradebook', (mine.rows || []).some((g) => g.score === examAttempt.data.score && g.max_score === examAttempt.data.maxScore), JSON.stringify(mine).slice(0, 160));

  // homework: full-marks points, no grade row
  const wBeforeHw = (await api('/points/wallet', { token: student.token })).data.balance;
  const hwAttempt = await api(`/quizzes/${hw.data.id}/attempts`, {
    token: student.token, method: 'POST',
    body: { answers: hwQuestions.map((q) => q.answer) },
  });
  check('homework full marks earns points', hwAttempt.data.fullMarks === true && hwAttempt.data.earnedPoints === 2 && (await api('/points/wallet', { token: student.token })).data.balance === wBeforeHw + 2);
  const mineAfterHw = (await api('/grades/mine', { token: student.token })).data;
  check('homework leaves the gradebook alone', (mineAfterHw.rows || []).length === 1, `rows ${mineAfterHw.rows.length}`);

  // class average comes from the real exam grade
  const avg = await api('/grades/class-average/' + course.data.id, { token: teacher.token });
  check('teacher gets the class average', avg.status === 200 && typeof avg.data.average === 'number' && avg.data.gradeCount === 1, JSON.stringify(avg.data));
  const priv = await api(`/grades/student/${student.user.id}`, { token: teacher.token });
  check('teacher blocked from individual grades (anti-bias)', priv.status === 403);
  const sDetailTeacher = await api(`/students/${student.user.id}`, { token: teacher.token });
  check('teacher student-detail hides grades', sDetailTeacher.data.grades === undefined || sDetailTeacher.data.grades === null);

  // ---- staff-only dashboard stats (school-scoped) ----
  const statsOk = await api('/dashboard/stats', { token: teacher.token });
  check('staff can read school stats', statsOk.status === 200 && statsOk.data.students === 1 && statsOk.data.teachers === 1, JSON.stringify(statsOk.data));
  const statsBlocked = await api('/dashboard/stats', { token: student.token });
  check('students are blocked from school stats', statsBlocked.status === 403);

  // ---- chats: school-made rooms only, auto-created per group/class ----
  const studentRooms = (await api('/messages/groups', { token: student.token })).data;
  const annRoom = studentRooms.find((r) => r.name === 'Secondary 1 — Announcements');
  const classChat = studentRooms.find((r) => r.name === '1A — Class Chat');
  check('creating a school group auto-creates its announcement room', !!annRoom);
  check('adding a class auto-creates its class chat', !!classChat);
  const studentBlocked = await api('/messages/groups', { token: student.token, method: 'POST', body: { name: 'Sneaky Room', audience: 'custom' } });
  check('students cannot create rooms', studentBlocked.status === 403);
  const annRead = await api(`/messages/groups/${annRoom.id}/messages`, { token: student.token });
  check('the group announcement room is readable', annRead.status === 200);
  const outsider = await api(`/messages/groups/${annRoom.id}/messages`, { token: kid.token });
  check('the other school cannot read the room', outsider.status === 403);
  const classRoom = await api('/messages/groups', { token: admin.token, method: 'POST', body: { name: '1A Announcements', audience: 'class', group_id: groupId, class_id: k.data.id } });
  check('admin can still create a scoped room by hand', classRoom.status === 201);
  const rename = await api(`/messages/admin/rooms/${annRoom.id}`, { token: admin.token, method: 'PATCH', body: { name: 'Secondary 1 — News Room' } });
  check('admin renames any room', rename.status === 200 && rename.data.name === 'Secondary 1 — News Room');
  const renamed = (await api('/messages/groups', { token: student.token })).data.find((r) => r.id === annRoom.id);
  check('the rename is visible to readers', renamed?.name === 'Secondary 1 — News Room');
  const kidRoom = await api(`/messages/groups/${classRoom.data.roomId}/messages`, { token: kid.token });
  check('the other school is blocked from the class room', kidRoom.status === 403);
  const kidDm = await api('/messages/dm/' + student.user.id + '/messages', { token: kid.token, method: 'POST', body: { body: 'hi' } });
  check('DMs stay inside a school', kidDm.status === 404);

  // ---- admin user management: lookup by ID, assign role, kick out ----
  const found = await api('/admin/users/lookup/' + teacher.user.member_no, { token: admin.token });
  check('admin finds a member by their ID', found.status === 200 && found.data.name === 'Ms. Harper' && found.data.role === 'teacher');
  const byNumber = await api('/admin/users/lookup/' + teacher.user.id, { token: admin.token });
  check('lookup also works with the numeric user id', byNumber.status === 200 && byNumber.data.id === teacher.user.id);
  const notFound = await api('/admin/users/lookup/SP-9999', { token: admin.token });
  check('unknown member ID rejected', notFound.status === 404);
  const kidLookup = await api('/admin/users/lookup/' + kid.user.member_no, { token: admin.token });
  check('lookup stays inside the school', kidLookup.status === 404);

  // kick a disposable member and watch them rejoin
  const kicked = (await api('/auth/register', { method: 'POST', body: { name: 'Kick Me', email: 'kickme@t.edu', password: 'student123' } })).data;
  await api('/schools/join', { token: kicked.token, method: 'POST', body: { code: schoolCode } });
  const kick = await api(`/admin/users/${kicked.user.id}/kick`, { token: admin.token, method: 'POST' });
  check('admin kicks a member out of the school', kick.status === 200 && kick.data.kicked === 'Kick Me', JSON.stringify(kick.data));
  const kickedMe = (await api('/auth/me', { token: kicked.token })).data;
  check('the kicked member is school-less again', !kickedMe.school_id);
  const rejoin = await api('/schools/join', { token: kicked.token, method: 'POST', body: { code: schoolCode } });
  check('the kicked member can rejoin with the code', rejoin.status === 200);
  const selfKick = await api(`/admin/users/${admin.user.id}/kick`, { token: admin.token, method: 'POST' });
  check('admin cannot kick themselves', selfKick.status === 400);

  // ---- admin overviews (their school only) ----
  const users = (await api('/admin/users', { token: admin.token })).data;
  check('admin user list with balances (their school, incl. the rejoined member)', users.length === 4 && users.every((u) => 'balance' in u && /^SP-\d{4}$/.test(u.member_no)), JSON.stringify(users.map((u) => u.member_no)));
  const adminForbidden = await api('/admin/users', { token: teacher.token });
  check('non-admin receives 403 on admin routes', adminForbidden.status === 403);
  const adminRooms = (await api('/messages/admin/rooms', { token: admin.token })).data;
  check('admin room list carries scopes', adminRooms.length === 3 && adminRooms.every((r) => typeof r.scope === 'string'), JSON.stringify(adminRooms).slice(0, 160));
  const directory = (await api('/students', { token: teacher.token })).data;
  check('staff directory lists every member with a role', directory.length === 4 && directory.every((s) => /^SP-\d{4}$/.test(s.member_no) && ['student', 'teacher', 'admin'].includes(s.role)), JSON.stringify(directory.map((s) => s.member_no + ':' + s.role)));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((err) => {
  console.error('Smoke test crashed:', err);
  process.exit(1);
});
