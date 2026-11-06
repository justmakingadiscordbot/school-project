// Seeds the database with demo accounts + a demo school tree so the portal is usable right away.
// Run automatically on first start, or manually: npm run seed
const bcrypt = require('bcryptjs');
const db = require('./index');

function isEmpty() {
  return db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0;
}

function seed() {
  const hash = (pw) => bcrypt.hashSync(pw, 10);

  const insertUser = db.prepare(
    "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ? || '')"
  );
  const insertStudent = db.prepare(
    'INSERT INTO users (name, email, password_hash, role, group_id, class_id) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const insertGroup = db.prepare('INSERT INTO groups (name) VALUES (?)');
  const insertClass = db.prepare('INSERT INTO classes (group_id, name) VALUES (?, ?)');
  const insertTeacherGroup = db.prepare('INSERT INTO teacher_groups (teacher_id, group_id) VALUES (?, ?)');
  const insertCourse = db.prepare(
    'INSERT INTO courses (code, title, credits, teacher_id, group_id) VALUES (?, ?, ?, ?, ?)'
  );
  const insertGrade = db.prepare(
    'INSERT INTO grades (student_id, course_id, score, max_score, term) VALUES (?, ?, ?, ?, ?)'
  );
  const insertAnnouncement = db.prepare(
    'INSERT INTO announcements (author_id, group_id, title, body) VALUES (?, ?, ?, ?)'
  );
  const insertQuiz = db.prepare(
    'INSERT INTO quizzes (course_id, teacher_id, title, reward_points) VALUES (?, ?, ?, ?)'
  );
  const insertQQ = db.prepare(
    'INSERT INTO quiz_questions (quiz_id, prompt, answer, points) VALUES (?, ?, ?, ?)'
  );
  const insertItem = db.prepare(
    'INSERT INTO market_items (name, category, audience, cost_points, stock, description) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const insertTx = db.prepare(
    'INSERT INTO point_transactions (user_id, amount, type, reason) VALUES (?, ?, ?, ?)'
  );
  const setMemberNo = db.prepare('UPDATE users SET member_no = ? WHERE id = ?');
  const signMemberNo = (id) => setMemberNo.run(db.nextMemberNo(), id);

  const run = db.transaction(() => {
    // Staff
    const admin = insertUser.run('Admin Team', 'admin@school.edu', hash('admin123'), 'admin').lastInsertRowid;
    const teacher1 = insertUser.run('Ms. Harper', 'harperr@school.edu', hash('teacher123'), 'teacher').lastInsertRowid;
    const teacher2 = insertUser.run('Mr. Okafor', 'okafor@school.edu', hash('teacher123'), 'teacher').lastInsertRowid;

    // School tree: groups + classes
    const s1 = insertGroup.run('Secondary 1').lastInsertRowid;
    const s2 = insertGroup.run('Secondary 2').lastInsertRowid;
    const sec1a = insertClass.run(s1, '1A').lastInsertRowid;
    const sec1b = insertClass.run(s1, '1B').lastInsertRowid;
    const sec2a = insertClass.run(s2, '2A').lastInsertRowid;

    // Teacher access to groups
    insertTeacherGroup.run(teacher1, s1);
    insertTeacherGroup.run(teacher1, s2);
    insertTeacherGroup.run(teacher2, s2);

    // Students, placed in the tree
    const student1 = insertStudent.run('Alex Chen', 'alex@student.edu', hash('student123'), 'student', s1, sec1a).lastInsertRowid;
    const student2 = insertStudent.run('Maya Patel', 'maya@student.edu', hash('student123'), 'student', s1, sec1b).lastInsertRowid;
    const student3 = insertStudent.run('Sam Rivera', 'sam@student.edu', hash('student123'), 'student', s2, sec2a).lastInsertRowid;

    // Signed member numbers: every account (admin, teacher, student) gets one
    [admin, teacher1, teacher2, student1, student2, student3].forEach(signMemberNo);

    // Demo course inside Secondary 1 (Ms. Harper owns it) + its starter quiz
    const course1 = insertCourse.run('CS101', 'Intro to Programming', 4, teacher1, s1).lastInsertRowid;
    const qz = insertQuiz.run(course1, teacher1, 'Variables Check', 2).lastInsertRowid;
    insertQQ.run(qz, 'Which keyword creates a constant binding in JavaScript?', 'const', 1);
    insertQQ.run(qz, 'What data type is "hello"?', 'string', 1);
    insertQQ.run(qz, 'True or false: an object can group related data.', 'true', 1);

    // Grades
    insertGrade.run(student1, course1, 88, 100, 'T1');
    insertGrade.run(student2, course1, 75, 100, 'T1');

    // Announcements (school-wide + one scoped to a group)
    insertAnnouncement.run(admin, null, 'Welcome to the Student Portal!', 'Log in with a demo account: admin@school.edu / admin123, or a student like alex@student.edu / student123.');
    insertAnnouncement.run(teacher1, s1, 'Secondary 1: study session this week', 'Check Courses for your group material. Questions? Ask your tutor.');

    // Marketplace inventory
    insertItem.run('Chips & Soda Combo', 'snack', 'student', 5, 20, 'Cafeteria redemption code');
    insertItem.run('Notebook + Pens Pack', 'supply', 'student', 8, 10, 'Pick up at the school store');
    insertItem.run('Premium Exam Summary: Discrete Math', 'digital', 'student', 12, -1, 'Instant download after purchase');
    // Teachers: markers heavily discounted vs cash-out (per the economy design)
    insertItem.run('Whiteboard Markers (4-pack)', 'supply', 'teacher', 2, 15, 'Heavily discounted — practical redemption');
    insertItem.run('Monthly Salary Conversion', 'salary', 'teacher', 50, -1, 'Converts points into your monthly payout');

    // Starting balances
    insertTx.run(student1, 60, 'admin_adjust', 'Welcome bonus');
    insertTx.run(student2, 45, 'admin_adjust', 'Welcome bonus');
    insertTx.run(student3, 30, 'admin_adjust', 'Welcome bonus');
    insertTx.run(teacher1, 20, 'admin_adjust', 'Welcome bonus');
    insertTx.run(teacher2, 20, 'admin_adjust', 'Welcome bonus');
  });

  run();
  console.log('[seed] Demo data inserted: 6 users, 2 groups, 3 classes, grades & announcements.');
}

function seedIfEmpty() {
  if (isEmpty()) {
    seed();
    return true;
  }
  return false;
}

function resetAndSeed() {
  db.exec(
    'DELETE FROM chat_messages; DELETE FROM chat_members; DELETE FROM chat_groups; ' +
    'DELETE FROM ai_docs; DELETE FROM ai_tutor; DELETE FROM ai_questions; DELETE FROM ai_materials; ' +
    'DELETE FROM gifts; DELETE FROM purchases; DELETE FROM market_items; ' +
    'DELETE FROM point_transactions; DELETE FROM quiz_attempts; DELETE FROM quiz_questions; ' +
    'DELETE FROM quizzes; DELETE FROM learning_notes; ' +
    'DELETE FROM grades; DELETE FROM teacher_groups; ' +
    'DELETE FROM announcements; DELETE FROM courses; ' +
    'DELETE FROM users; DELETE FROM classes; DELETE FROM groups;'
  );
  seed();
}

module.exports = { seedIfEmpty, resetAndSeed };
