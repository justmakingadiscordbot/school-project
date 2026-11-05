// Seeds the database with demo accounts + data so the portal is usable right away.
// Run automatically on first start, or manually: npm run seed
const bcrypt = require('bcryptjs');
const db = require('./index');

function isEmpty() {
  return db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0;
}

function seed() {
  const hash = (pw) => bcrypt.hashSync(pw, 10);

  const insertUser = db.prepare(
    'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)'
  );
  const insertCourse = db.prepare(
    'INSERT INTO courses (code, title, credits, teacher_id) VALUES (?, ?, ?, ?)'
  );
  const insertEnrollment = db.prepare(
    'INSERT INTO enrollments (student_id, course_id) VALUES (?, ?)'
  );
  const insertGrade = db.prepare(
    'INSERT INTO grades (student_id, course_id, score, max_score, term) VALUES (?, ?, ?, ?, ?)'
  );
  const insertAnnouncement = db.prepare(
    'INSERT INTO announcements (author_id, title, body) VALUES (?, ?, ?)'
  );

  const insertFollow = db.prepare(
    'INSERT INTO follows (student_id, teacher_id) VALUES (?, ?)'
  );
  const insertLesson = db.prepare(
    'INSERT INTO lessons (course_id, teacher_id, title, type, content, notes, summary) VALUES (?, ?, ?, ?, ?, ?, ?)'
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

  const run = db.transaction(() => {
    // Staff
    const admin = insertUser.run('Admin Team', 'admin@school.edu', hash('admin123'), 'admin').lastInsertRowid;
    const teacher1 = insertUser.run('Ms. Harper', 'harperr@school.edu', hash('teacher123'), 'teacher').lastInsertRowid;
    const teacher2 = insertUser.run('Mr. Okafor', 'okafor@school.edu', hash('teacher123'), 'teacher').lastInsertRowid;

    // Students
    const s1 = insertUser.run('Alex Chen', 'alex@student.edu', hash('student123'), 'student').lastInsertRowid;
    const s2 = insertUser.run('Maya Patel', 'maya@student.edu', hash('student123'), 'student').lastInsertRowid;
    const s3 = insertUser.run('Sam Rivera', 'sam@student.edu', hash('student123'), 'student').lastInsertRowid;

    // Courses
    const c1 = insertCourse.run('CS101', 'Intro to Programming', 4, teacher1).lastInsertRowid;
    const c2 = insertCourse.run('MA201', 'Discrete Mathematics', 3, teacher2).lastInsertRowid;
    const c3 = insertCourse.run('WE220', 'Web Development', 3, teacher1).lastInsertRowid;

    // Enrollments
    for (const [sid, cid] of [[s1, c1], [s1, c3], [s2, c1], [s2, c2], [s3, c2], [s3, c3]]) {
      insertEnrollment.run(sid, cid);
    }

    // Grades
    insertGrade.run(s1, c1, 88, 100, 'T1');
    insertGrade.run(s1, c3, 92, 100, 'T1');
    insertGrade.run(s2, c1, 75, 100, 'T1');
    insertGrade.run(s2, c2, 81, 100, 'T1');
    insertGrade.run(s3, c2, 67, 100, 'T1');
    insertGrade.run(s3, c3, 94, 100, 'T1');

    // Announcements
    insertAnnouncement.run(admin, 'Welcome to the Student Portal!', 'Log in with a demo account: admin@school.edu / admin123, or a student like alex@student.edu / student123.');
    insertAnnouncement.run(teacher1, 'Web Development: project brief released', 'Check the grades page for your T1 scores. Questions? Ask anytime.');

    // ---- Learning module demo data ----
    insertFollow.run(s1, teacher1);
    insertFollow.run(s2, teacher2);

    insertLesson.run(
      c1, teacher1, 'Variables & Data Types',
      'written',
      'A variable is a named container for a value. In JavaScript you create one with let or const. const keeps the value fixed while let allows reassignment. Data types describe what kind of value is stored: numbers, strings, booleans, and objects. A string is text wrapped in quotes, a boolean is true or false, and objects group related data together. Choosing const by default prevents accidental changes and makes code predictable.',
      'Chapter 2 slides',
      'Variables are named containers for values, created with let or const (const is preferred by default). Data types include numbers, strings, booleans, and objects. Values may also be grouped into objects that bundle related data.'
    );
    insertLesson.run(
      c3, teacher1, 'HTML Deep Dive (video)',
      'video',
      'https://www.youtube.com/watch?v=demo-html',
      'Starter template attached in notes',
      ''
    );

    // Quiz with strict answer keys
    const qz = insertQuiz.run(c1, teacher1, 'Variables Check', 2).lastInsertRowid;
    insertQQ.run(qz, 'Which keyword creates a constant binding in JavaScript?', 'const', 1);
    insertQQ.run(qz, 'What data type is "hello"?', 'string', 1);
    insertQQ.run(qz, 'True or false: an object can group related data.', 'true', 1);

    // ---- Marketplace inventory ----
    insertItem.run('Chips & Soda Combo', 'snack', 'student', 5, 20, 'Cafeteria redemption code');
    insertItem.run('Notebook + Pens Pack', 'supply', 'student', 8, 10, 'Pick up at the school store');
    insertItem.run('Premium Exam Summary: Discrete Math', 'digital', 'student', 12, -1, 'Instant download after purchase');
    // Teachers: markers heavily discounted vs cash-out (per the economy design)
    insertItem.run('Whiteboard Markers (4-pack)', 'supply', 'teacher', 2, 15, 'Heavily discounted — practical redemption');
    insertItem.run('Monthly Salary Conversion', 'salary', 'teacher', 50, -1, 'Converts points into your monthly payout');

    // ---- Starting balances ----
    insertTx.run(s1, 60, 'admin_adjust', 'Welcome bonus');
    insertTx.run(s2, 45, 'admin_adjust', 'Welcome bonus');
    insertTx.run(s3, 30, 'admin_adjust', 'Welcome bonus');
    insertTx.run(teacher1, 20, 'admin_adjust', 'Welcome bonus');
    insertTx.run(teacher2, 20, 'admin_adjust', 'Welcome bonus');
  });

  run();
  console.log('[seed] Demo data inserted: 6 users, 3 courses, grades & announcements.');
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
    'DELETE FROM gifts; DELETE FROM purchases; DELETE FROM market_items; ' +
    'DELETE FROM point_transactions; DELETE FROM quiz_attempts; DELETE FROM quiz_questions; ' +
    'DELETE FROM quizzes; DELETE FROM learning_notes; DELETE FROM follows; ' +
    'DELETE FROM lessons; DELETE FROM grades; DELETE FROM enrollments; ' +
    'DELETE FROM announcements; DELETE FROM courses; DELETE FROM users;'
  );
  seed();
}

module.exports = { seedIfEmpty, resetAndSeed };
