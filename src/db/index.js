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

module.exports = db;
