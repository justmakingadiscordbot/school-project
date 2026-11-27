// SQLite connection — a single shared connection for the whole app.
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const config = require('../config');

const dbPath = path.resolve(__dirname, '../..', config.db.file);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

// Load schema (idempotent — CREATE TABLE IF NOT EXISTS everywhere)
const schema = require('node:fs').readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
db.exec(schema);

// One-shot rebuild for the multi-school upgrade: single-school databases carry a
// global UNIQUE on groups.name; rebuild with per-school uniqueness (school_id, name).
const groupsPreSchool = !db.pragma('table_info(groups)').some((c) => c.name === 'school_id');
if (groupsPreSchool) {
  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      db.exec('DROP TABLE IF EXISTS groups_new');
      db.exec(`CREATE TABLE groups_new (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        school_id  INTEGER REFERENCES schools(id) ON DELETE CASCADE,
        name       TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (school_id, name)
      )`);
      db.exec('INSERT INTO groups_new (id, name, created_at) SELECT id, name, created_at FROM groups');
      db.exec('DROP TABLE groups');
      db.exec('ALTER TABLE groups_new RENAME TO groups');
    })();
  } finally {
    db.pragma('foreign_keys = ON');
  }
  db.exec(schema);
}

// The teacher economy (gifts, salary items, teacher bonuses) was removed on purpose —
// drop the leftovers wherever an older database still carries them.
db.exec('DROP TABLE IF EXISTS gifts');

// Idempotent column migrations for databases created before an update.
function ensureColumn(table, column, ddl) {
  const cols = db.pragma(`table_info(${table})`).map((c) => c.name);
  if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}

ensureColumn('schools', 'owner_id', 'owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL');
ensureColumn('users', 'school_id', 'school_id INTEGER REFERENCES schools(id) ON DELETE SET NULL');
ensureColumn('users', 'login_id', 'login_id TEXT');
ensureColumn('users', 'initial_password', 'initial_password TEXT');
ensureColumn('users', 'child_id', 'child_id INTEGER REFERENCES users(id) ON DELETE CASCADE');
ensureColumn('quiz_questions', 'diagram', 'diagram TEXT');
ensureColumn('ai_questions', 'diagram', 'diagram TEXT');
// book-sourced markers + Arabic content (lesson language toggle)
ensureColumn('quiz_questions', 'from_book', 'from_book INTEGER NOT NULL DEFAULT 0');
ensureColumn('quiz_questions', 'book_ref', 'book_ref TEXT');
ensureColumn('quiz_questions', 'prompt_ar', 'prompt_ar TEXT');
ensureColumn('quiz_questions', 'options_ar', "options_ar TEXT NOT NULL DEFAULT ''");
ensureColumn('ai_questions', 'from_book', 'from_book INTEGER NOT NULL DEFAULT 0');
ensureColumn('ai_questions', 'book_ref', 'book_ref TEXT');
ensureColumn('ai_questions', 'prompt_ar', 'prompt_ar TEXT');
ensureColumn('ai_questions', 'options_ar', "options_ar TEXT NOT NULL DEFAULT ''");
ensureColumn('ai_materials', 'title_ar', 'title_ar TEXT');
ensureColumn('ai_materials', 'summary_ar', "summary_ar TEXT NOT NULL DEFAULT ''");
// large-PDF → lesson summary (Teacher Zone): scope, page metadata and the AI's own note
ensureColumn('ai_materials', 'source_kind', "source_kind TEXT NOT NULL DEFAULT 'photos'");
ensureColumn('ai_materials', 'lesson_scope', 'lesson_scope TEXT');
ensureColumn('ai_materials', 'source_pages', 'source_pages TEXT');
ensureColumn('ai_materials', 'page_count', 'page_count INTEGER NOT NULL DEFAULT 0');
ensureColumn('ai_materials', 'pdf_file', 'pdf_file TEXT');
ensureColumn('ai_materials', 'ai_description', "ai_description TEXT NOT NULL DEFAULT ''");
ensureColumn('groups', 'school_id', 'school_id INTEGER REFERENCES schools(id) ON DELETE CASCADE');
ensureColumn('subjects', 'teacher_id', 'teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL');
ensureColumn('subjects', 'group_id', 'group_id INTEGER REFERENCES groups(id) ON DELETE CASCADE');
ensureColumn('courses', 'subject_id', 'subject_id INTEGER REFERENCES subjects(id) ON DELETE CASCADE');
ensureColumn('ai_materials', 'subject_id', 'subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL');
ensureColumn('courses', 'school_id', 'school_id INTEGER REFERENCES schools(id) ON DELETE CASCADE');
ensureColumn('announcements', 'school_id', 'school_id INTEGER REFERENCES schools(id) ON DELETE CASCADE');
ensureColumn('market_items', 'school_id', 'school_id INTEGER REFERENCES schools(id) ON DELETE CASCADE');
ensureColumn('users', 'group_id', 'group_id INTEGER REFERENCES groups(id) ON DELETE SET NULL');
ensureColumn('users', 'class_id', 'class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL');
ensureColumn('users', 'member_no', 'member_no TEXT');
ensureColumn('courses', 'group_id', 'group_id INTEGER REFERENCES groups(id) ON DELETE SET NULL');
ensureColumn('chat_groups', 'audience', "audience TEXT NOT NULL DEFAULT 'custom' CHECK (audience IN ('custom', 'group', 'class'))");
ensureColumn('chat_groups', 'group_id', 'group_id INTEGER REFERENCES groups(id) ON DELETE CASCADE');
ensureColumn('chat_groups', 'class_id', 'class_id INTEGER REFERENCES classes(id) ON DELETE CASCADE');
ensureColumn('announcements', 'group_id', 'group_id INTEGER REFERENCES groups(id) ON DELETE SET NULL');
ensureColumn('quiz_questions', 'type', "type TEXT NOT NULL DEFAULT 'short' CHECK (type IN ('short', 'true_false', 'multiple_choice', 'complete'))");
ensureColumn('quiz_questions', 'options', "options TEXT NOT NULL DEFAULT ''");
ensureColumn('ai_questions', 'type', "type TEXT NOT NULL DEFAULT 'short' CHECK (type IN ('short', 'true_false', 'multiple_choice', 'complete'))");
ensureColumn('ai_questions', 'options', "options TEXT NOT NULL DEFAULT ''");

// The HR tier arrived after the first databases existed, and SQLite cannot widen
// a CHECK constraint in place. Rebuild `users` from the current schema.sql
// definition, copying every row (and any legacy-only column, like the old
// `email`) so nothing is lost.
function ensureRoleCheck() {
  const sql = (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'").get() || {}).sql || '';
  if (!/CHECK\s*\(role IN/.test(sql)) return;
  if (sql.includes("'hr'") && sql.includes("'parent'")) return; // already current
  const match = schema.match(/CREATE TABLE IF NOT EXISTS users \([\s\S]*?\n\);/);
  if (!match) return;
  const fresh = match[0].replace('CREATE TABLE IF NOT EXISTS users', 'CREATE TABLE users_new');
  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      db.exec('DROP TABLE IF EXISTS users_new');
      db.exec(fresh);
      const oldCols = db.pragma('table_info(users)');
      const newCols = new Set(db.pragma('table_info(users_new)').map((c) => c.name));
      for (const c of oldCols) {
        if (!newCols.has(c.name)) db.exec(`ALTER TABLE users_new ADD COLUMN ${c.name} ${c.type || 'TEXT'}`);
      }
      const cols = oldCols.map((c) => c.name).join(', ');
      db.exec(`INSERT INTO users_new (${cols}) SELECT ${cols} FROM users`);
      db.exec('DROP TABLE users');
      db.exec('ALTER TABLE users_new RENAME TO users');
    })();
  } finally {
    db.pragma('foreign_keys = ON');
  }
}
ensureRoleCheck();

// The 'equation' and 'diagram' question types need their CHECK constraints widened.
// SQLite can't ALTER a CHECK — rebuild the tables when the old constraint remains.
function ensureTypeCheck(table) {
  const sql = (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(table) || {}).sql || '';
  if (!/CHECK\s*\(type IN/.test(sql)) return; // no type constraint to widen
  if (sql.includes("'equation'") && sql.includes("'diagram'")) return; // already current
  // the fresh definition lives in schema.sql — lift it out under a rebuild name
  const match = schema.match(new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\([\\s\\S]*?\\);`));
  if (!match) return;
  const fresh = match[0].replace(`CREATE TABLE IF NOT EXISTS ${table}`, `CREATE TABLE ${table}_rebuild`).replace(/;\s*$/, '');
  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      db.exec(`DROP TABLE IF EXISTS ${table}_rebuild`);
      db.exec(fresh);
      // carry over columns the fresh definition doesn't know (added by older ensureColumn runs)
      const oldCols = db.pragma(`table_info(${table})`);
      const newCols = new Set(db.pragma(`table_info(${table}_rebuild)`).map((c) => c.name));
      for (const c of oldCols) {
        if (!newCols.has(c.name)) db.exec(`ALTER TABLE ${table}_rebuild ADD COLUMN ${c.name} ${c.type || 'TEXT'}`);
      }
      const cols = oldCols.map((c) => c.name).join(', ');
      db.exec(`INSERT INTO ${table}_rebuild (${cols}) SELECT ${cols} FROM ${table}`);
      db.exec(`DROP TABLE ${table}`);
      db.exec(`ALTER TABLE ${table}_rebuild RENAME TO ${table}`);
    })();
  } finally {
    db.pragma('foreign_keys = ON');
  }
}
ensureTypeCheck('quiz_questions');
ensureTypeCheck('ai_questions');
ensureColumn('quiz_attempts', 'analysis', 'analysis TEXT');
ensureColumn('quiz_attempts', 'rethought', 'rethought TEXT');

// ---- member numbers ("SP-0004"): one unique signed ID per user -----------------
// The counter starts above every already-issued number, so values are stable and never reused.
function memberNoOf(value) {
  const m = /^SP-(\d+)$/.exec(value || '');
  return m ? Number(m[1]) : 0;
}

assignMemberNos = function assignMemberNos() {
  let next = db
    .prepare('SELECT member_no FROM users WHERE member_no IS NOT NULL')
    .all()
    .reduce((max, r) => Math.max(max, memberNoOf(r.member_no)), 0);
  const pending = db.prepare('SELECT id FROM users WHERE member_no IS NULL ORDER BY id').all();
  if (!pending.length) return;
  db.transaction(() => {
    const upd = db.prepare('UPDATE users SET member_no = ? WHERE id = ?');
    for (const row of pending) {
      next += 1;
      upd.run(`SP-${String(next).padStart(4, '0')}`, row.id);
    }
  })();
};

// services use this when creating accounts (register)
db.nextMemberNo = function nextMemberNo() {
  const max = db
    .prepare('SELECT member_no FROM users WHERE member_no IS NOT NULL')
    .all()
    .reduce((m, r) => Math.max(m, memberNoOf(r.member_no)), 0);
  return `SP-${String(max + 1).padStart(4, '0')}`;
};

assignMemberNos();

// every member gets a login handle: the admin uses "admin", everyone else their SP number
{
  const missing = db.prepare('SELECT id, member_no FROM users WHERE login_id IS NULL').all();
  const upd = db.prepare('UPDATE users SET login_id = ? WHERE id = ?');
  for (const row of missing) {
    upd.run(row.member_no ? row.member_no.toLowerCase() : 'user' + row.id, row.id);
  }
  db.exec("UPDATE users SET login_id = 'admin' WHERE role = 'admin' AND login_id LIKE 'sp-%'");
}

// One-shot rebuild: old databases keep the lesson-based AI tables; the portal
// now hangs everything off groups. Data that still fits is carried over.
const legacyMaterials = db.pragma('table_info(ai_materials)').some((c) => c.name === 'lesson_id');
const legacyQuestions = db.pragma('table_info(ai_questions)').some((c) => c.name === 'course_id');
const legacyTutor = db.pragma('table_info(ai_tutor)').some((c) => c.name === 'lesson_id');
const legacyClasses = db.pragma('table_info(classes)').some((c) => c.name === 'created_by');

if (legacyMaterials || legacyQuestions || legacyTutor || legacyClasses) {
  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      if (legacyMaterials) {
        db.exec(`DROP TABLE IF EXISTS ai_materials_new`);
        db.exec(`CREATE TABLE ai_materials_new (
          id          INTEGER PRIMARY KEY AUTOINCREMENT,
          course_id   INTEGER REFERENCES courses(id) ON DELETE SET NULL,
          group_id    INTEGER REFERENCES groups(id) ON DELETE SET NULL,
          teacher_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          images      TEXT NOT NULL DEFAULT '[]',
          extracted   TEXT NOT NULL DEFAULT '',
          summary     TEXT NOT NULL DEFAULT '',
          is_course   INTEGER NOT NULL DEFAULT 0,
          title       TEXT,
          created_at  TEXT NOT NULL DEFAULT (datetime('now'))
        )`);
        db.exec(`INSERT INTO ai_materials_new (id, course_id, group_id, teacher_id, images, extracted, summary, is_course, title, created_at)
                 SELECT id, course_id, NULL, teacher_id, images, extracted, summary, is_course, title, created_at FROM ai_materials`);
        db.exec(`DROP TABLE ai_materials`);
        db.exec(`ALTER TABLE ai_materials_new RENAME TO ai_materials`);
      }

      if (legacyQuestions) {
        db.exec(`CREATE TABLE ai_questions_new (
          id         INTEGER PRIMARY KEY AUTOINCREMENT,
          material_id INTEGER NOT NULL REFERENCES ai_materials(id) ON DELETE CASCADE,
          quiz_id    INTEGER REFERENCES quizzes(id) ON DELETE SET NULL,
          prompt     TEXT NOT NULL,
          answer     TEXT NOT NULL,
          points     INTEGER NOT NULL DEFAULT 1,
          status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'published')),
          created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE
        )`);
        db.exec(`INSERT INTO ai_questions_new (id, material_id, quiz_id, prompt, answer, points, status, created_by)
                 SELECT id, material_id, quiz_id, prompt, answer, points, status, created_by FROM ai_questions`);
        db.exec(`DROP TABLE ai_questions`);
        db.exec(`ALTER TABLE ai_questions_new RENAME TO ai_questions`);
      }

      if (legacyTutor) {
        db.exec(`DROP TABLE ai_tutor`);
        db.exec(`CREATE TABLE ai_tutor (
          id         INTEGER PRIMARY KEY AUTOINCREMENT,
          material_id INTEGER NOT NULL REFERENCES ai_materials(id) ON DELETE CASCADE,
          student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          role       TEXT NOT NULL CHECK (role IN ('student', 'ai')),
          text       TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`);
      }

      if (legacyClasses) {
        db.exec(`DROP TABLE IF EXISTS class_members`);
        db.exec(`DROP TABLE classes`);
      }
      // dead weight from the lesson/catalog era
      db.exec(`DROP TABLE IF EXISTS lessons`);
      db.exec(`DROP TABLE IF EXISTS follows`);
      db.exec(`DROP TABLE IF EXISTS enrollments`);
    })();
  } finally {
    db.pragma('foreign_keys = ON');
  }
  // legacy shapes were dropped above; recreate any replaced tables (e.g. classes)
  db.exec(schema);
}

module.exports = db;
