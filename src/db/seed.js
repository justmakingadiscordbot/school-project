// Seeds the database with the three real accounts and nothing else —
// no demo courses, news, market inventory or fake points. Run automatically
// on first start, or manually: npm run seed
const bcrypt = require('bcryptjs');
const db = require('./index');

function isEmpty() {
  return db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0;
}

function seed() {
  const hash = (pw) => bcrypt.hashSync(pw, 10);

  const insertUser = db.prepare(
    'INSERT INTO users (name, email, password_hash, role, member_no) VALUES (?, ?, ?, ?, ?)'
  );
  const setMemberNo = db.prepare('UPDATE users SET member_no = ? WHERE id = ?');

  const run = db.transaction(() => {
    // one real account per role — everything else is built in the portal itself
    const admin = insertUser.run('Admin Team', 'admin@school.edu', hash('admin123'), 'admin', null).lastInsertRowid;
    const teacher = insertUser.run('Ms. Harper', 'harperr@school.edu', hash('teacher123'), 'teacher', null).lastInsertRowid;
    const student = insertUser.run('Alex Chen', 'alex@student.edu', hash('student123'), 'student', null).lastInsertRowid;

    // Signed member numbers
    [admin, teacher, student].forEach((id) => setMemberNo.run(db.nextMemberNo(), id));
  });

  run();
  console.log('[seed] Real accounts created: admin@school.edu, harperr@school.edu, alex@student.edu.');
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
