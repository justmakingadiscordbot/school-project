// Seeds nothing but the single admin account — the admin creates every other
// account (students from class roster sheets, staff by hand). No demo content.
const db = require('./index');

function seed() {
  db.prepare("INSERT OR IGNORE INTO schools (id, name, code) VALUES (1, ?, 'MAIN')").run('My School');
  const exists = db.prepare("SELECT id FROM users WHERE login_id = 'admin'").get();
  if (!exists) {
    const bcrypt = require('bcryptjs');
    const info = db
      .prepare("INSERT INTO users (name, password_hash, role, member_no, login_id, initial_password, school_id) VALUES (?, ?, 'admin', ?, 'admin', 'admin123', 1)")
      .run('Admin', bcrypt.hashSync('admin123', 10), 'SP-0001');
    console.log('[seed] admin account ready — login: admin / admin123 (member ' + info.lastInsertRowid + ')');
  }
}

function isEmpty() {
  return db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0;
}

function seedIfEmpty() {
  seed();
}

function resetAndSeed() {
  db.exec(
    'DELETE FROM chat_messages; DELETE FROM chat_members; DELETE FROM chat_groups; ' +
    'DELETE FROM ai_docs; DELETE FROM ai_tutor; DELETE FROM ai_coach; DELETE FROM ai_questions; DELETE FROM ai_materials; ' +
    'DELETE FROM purchases; DELETE FROM market_items; ' +
    'DELETE FROM point_transactions; DELETE FROM quiz_attempts; DELETE FROM quiz_questions; ' +
    'DELETE FROM quizzes; DELETE FROM learning_notes; ' +
    'DELETE FROM grades; DELETE FROM teacher_groups; ' +
    'DELETE FROM announcements; DELETE FROM courses; ' +
    'DELETE FROM users; DELETE FROM classes; DELETE FROM groups; DELETE FROM subjects; DELETE FROM schools;'
  );
  seed();
}

module.exports = { seedIfEmpty, resetAndSeed };
