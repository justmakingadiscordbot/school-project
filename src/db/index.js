// SQLite connection — a single shared connection for the whole app.
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const config = require('../config');

const dbPath = path.resolve(__dirname, '../..', config.db.file);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Load schema (idempotent — CREATE TABLE IF NOT EXISTS everywhere)
const schema = require('node:fs').readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
db.exec(schema);

// Idempotent column migrations for databases created before the homework/exams update.
function ensureColumn(table, column, ddl) {
  const cols = db.pragma(`table_info(${table})`).map((c) => c.name);
  if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}
ensureColumn(
  'quizzes',
  'kind',
  "kind TEXT NOT NULL DEFAULT 'quiz' CHECK (kind IN ('quiz', 'homework', 'exam'))"
);
ensureColumn('quizzes', 'due_at', 'due_at TEXT');
ensureColumn('ai_materials', 'is_course', 'is_course INTEGER NOT NULL DEFAULT 0');
ensureColumn('ai_materials', 'title', 'title TEXT');

module.exports = db;
