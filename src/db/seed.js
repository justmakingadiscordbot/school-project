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
  });

  run();
  console.log('[seed] Demo data inserted: 5 users, 3 courses, grades & announcements.');
}

function seedIfEmpty() {
  if (isEmpty()) {
    seed();
    return true;
  }
  return false;
}

function resetAndSeed() {
  db.exec('DELETE FROM grades; DELETE FROM enrollments; DELETE FROM announcements; DELETE FROM courses; DELETE FROM users;');
  seed();
}

module.exports = { seedIfEmpty, resetAndSeed };
