// announcements.service — school-wide announcements.
const db = require('../db');
const ApiError = require('../utils/ApiError');
const { requireFields } = require('../utils/validators');

function list() {
  return db
    .prepare(
      `SELECT a.*, u.name AS author_name FROM announcements a
         LEFT JOIN users u ON u.id = a.author_id
        ORDER BY a.created_at DESC, a.id DESC`
    )
    .all();
}

function create(authorId, body) {
  requireFields(body, ['title', 'body']);
  const info = db
    .prepare('INSERT INTO announcements (author_id, title, body) VALUES (?, ?, ?)')
    .run(authorId, body.title, body.body);
  return db
    .prepare('SELECT a.*, u.name AS author_name FROM announcements a LEFT JOIN users u ON u.id = a.author_id WHERE a.id = ?')
    .get(info.lastInsertRowid);
}

function remove(id) {
  const info = db.prepare('DELETE FROM announcements WHERE id = ?').run(id);
  if (!info.changes) throw new ApiError(404, 'Announcement not found');
  return { removed: info.changes };
}

module.exports = { list, create, remove };
