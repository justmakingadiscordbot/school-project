// Seeds nothing — the portal starts truly empty. Every school is built through
// the real flow: register → create a school (becomes its admin) or join one by
// its code (enters as a student). Run automatically on first start (no-op), or
// manually: npm run seed
const db = require('./index');

function seed() {
  // no demo accounts, no demo content — by design
  console.log('[seed] Empty start: no accounts yet. Register to create or join a school.');
  return true;
}

function isEmpty() {
  return db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0;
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
    'DELETE FROM users; DELETE FROM classes; DELETE FROM groups; DELETE FROM schools;'
  );
  seed();
}

module.exports = { seedIfEmpty, resetAndSeed };
