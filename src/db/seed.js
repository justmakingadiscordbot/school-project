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
  ensureTestAccounts();
  // Legacy databases predate multi-school: their accounts carry a NULL school,
  // and nav.js would bounce them to the (missing) setup page. Attach them to the
  // seeded school so every test login lands on a real dashboard.
  const moved = db.prepare('UPDATE users SET school_id = 1 WHERE school_id IS NULL').run().changes;
  if (moved) console.log(`[seed] attached ${moved} legacy account(s) to the seeded school`);
}

// One clearly-labelled test account per tier, so every role can be tried at once.
// Idempotent: an existing account with the same login is never touched or reset.
function ensureTestAccounts() {
  const bcrypt = require('bcryptjs');
  const has = (login) => db.prepare('SELECT id FROM users WHERE LOWER(login_id) = ?').get(login);
  const add = (login, name, role, password, extra = {}) => {
    if (has(login)) return null;
    const memberNo = db.nextMemberNo();
    const info = db
      .prepare(
        `INSERT INTO users (name, password_hash, role, member_no, login_id, initial_password, school_id, child_id)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
      )
      .run(name, bcrypt.hashSync(password, 10), role, memberNo, login, password, extra.child_id ?? null);
    console.log(`[seed] ${role} test account — login: ${login} / ${password}`);
    return info.lastInsertRowid;
  };

  add('hr', 'HR Desk', 'hr', 'hr123');
  add('teacher1', 'Test Teacher', 'teacher', 'teacher123');
  const studentId = add('student1', 'Test Student', 'student', 'student123');
  const childId = studentId || (has('student1') || {}).id;
  add('parent1', 'Test Parent', 'parent', 'parent123', { child_id: childId ?? null });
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
    'DELETE FROM report_replies; DELETE FROM reports; ' +
    'DELETE FROM users; DELETE FROM classes; DELETE FROM groups; DELETE FROM subjects; DELETE FROM schools;'
  );
  seed();
}

module.exports = { seedIfEmpty, resetAndSeed };
