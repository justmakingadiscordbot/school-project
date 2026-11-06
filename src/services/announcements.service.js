// school news: school-wide (group_id NULL) or scoped to one group of the school tree.
// Publishing is staff-only; every user reads only their own slice.
const db = require('../db');
const ApiError = require('../utils/ApiError');
const { requireFields } = require('../utils/validators');
const { assertTeacherAuthorized, assertGroupExists } = require('./groups.service');

const BASE = `SELECT a.*, u.name AS author_name, g.name AS group_name
                 FROM announcements a
                      LEFT JOIN users u ON u.id = a.author_id
                      LEFT JOIN groups g ON g.id = a.group_id`;

// the slice of news this user may read: their school only, then their group slice
function scopeWhere(user) {
  if (user.role === 'admin') return { where: ' WHERE a.school_id = ?', params: [user.school_id] };
  if (user.role === 'teacher') {
    return {
      where: ' WHERE a.school_id = ? AND (a.group_id IS NULL OR a.group_id IN (SELECT group_id FROM teacher_groups WHERE teacher_id = ?))',
      params: [user.school_id, user.id],
    };
  }
  // students: school-wide + their group
  return {
    where: ' WHERE a.school_id = ? AND (a.group_id IS NULL OR a.group_id = (SELECT group_id FROM users WHERE id = ?))',
    params: [user.school_id, user.id],
  };
}

function list(user) {
  const s = scopeWhere(user);
  return db.prepare(`${BASE}${s.where} ORDER BY a.created_at DESC, a.id DESC`).all(...s.params);
}

function create(user, { title, body, group_id = null }) {
  if (!['admin', 'teacher'].includes(user.role)) {
    throw new ApiError(403, 'Only teachers and admins publish news');
  }
  requireFields({ title, body }, ['title', 'body']);
  if (!user.school_id) throw new ApiError(400, 'Create or join a school first');

  let groupId = null;
  let groupName = null;
  if (group_id != null && group_id !== '') {
    const group = assertGroupExists(Number(group_id));
    assertTeacherAuthorized(user, group.id); // same school + teachers need the grant
    groupId = group.id;
    groupName = group.name;
  }

  const info = db
    .prepare('INSERT INTO announcements (author_id, school_id, group_id, title, body) VALUES (?, ?, ?, ?, ?)')
    .run(user.id, user.school_id, groupId, title, body);

  return { ...get(info.lastInsertRowid), created: true, audience: groupName || 'whole school' };
}

function get(id) {
  const item = db.prepare(`${BASE} WHERE a.id = ?`).get(id);
  if (!item) throw new ApiError(404, 'Announcement not found');
  return item;
}

function remove(id) {
  const info = db.prepare('DELETE FROM announcements WHERE id = ?').run(id);
  if (!info.changes) throw new ApiError(404, 'Announcement not found');
  return { removed: info.changes };
}

module.exports = { list, create, get, remove };
