// classes.service.js — admin-managed class rosters (students + teachers).
const db = require('../db');
const ApiError = require('../utils/ApiError');
const { requireFields } = require('../utils/validators');

function assertAdmin(user) {
  if (user.role !== 'admin') throw new ApiError(403, 'Only admins manage classes');
}

function assertAdminOwnClass(user, classId) {
  assertAdmin(user);
  const cls = db.prepare('SELECT * FROM classes WHERE id = ?').get(classId);
  if (!cls) throw new ApiError(404, 'Class not found');
  return cls;
}

function create(admin, { name, members = [] }) {
  assertAdmin(admin);
  requireFields({ name }, ['name']);
  const tx = db.transaction(() => {
    const info = db.prepare('INSERT INTO classes (name, created_by) VALUES (?, ?)').run(name, admin.id);
    const ins = db.prepare('INSERT OR IGNORE INTO class_members (class_id, user_id) VALUES (?, ?)');
    ins.run(info.lastInsertRowid, admin.id);
    for (const uid of Array.isArray(members) ? members : []) {
      const id = Number(uid);
      if (db.prepare('SELECT id FROM users WHERE id = ?').get(id)) ins.run(info.lastInsertRowid, id);
    }
    return info.lastInsertRowid;
  });
  return { classId: tx(), name };
}

// Admin: every class with member counts
function list(admin) {
  assertAdmin(admin);
  return db
    .prepare(
      `SELECT c.*, u.name AS created_by_name,
              (SELECT COUNT(*) FROM class_members m WHERE m.class_id = c.id) AS member_count
         FROM classes c JOIN users u ON u.id = c.created_by ORDER BY c.name`
    )
    .all();
}

// Anyone: the classes they belong to
function mine(user) {
  return db
    .prepare(
      `SELECT c.id, c.name, u.name AS created_by_name,
              (SELECT COUNT(*) FROM class_members m WHERE m.class_id = c.id) AS member_count
         FROM classes c JOIN users u ON u.id = c.created_by
        WHERE c.id IN (SELECT class_id FROM class_members WHERE user_id = ?)
        ORDER BY c.name`
    )
    .all(user.id);
}

function details(admin, classId) {
  const cls = assertAdminOwnClass(admin, classId);
  cls.members = db
    .prepare(
      `SELECT u.id, u.name, u.role, u.email FROM class_members m JOIN users u ON u.id = m.user_id
        WHERE m.class_id = ? ORDER BY u.role, u.name`
    )
    .all(classId);
  return cls;
}

function addMembers(admin, classId, userIds = []) {
  assertAdminOwnClass(admin, classId);
  const ins = db.prepare('INSERT OR IGNORE INTO class_members (class_id, user_id) VALUES (?, ?)');
  let added = 0;
  for (const uid of Array.isArray(userIds) ? userIds : []) {
    const id = Number(uid);
    if (db.prepare('SELECT id FROM users WHERE id = ?').get(id)) {
      ins.run(classId, id);
      added++;
    }
  }
  return { added };
}

function removeMember(admin, classId, userId) {
  assertAdminOwnClass(admin, classId);
  const info = db.prepare('DELETE FROM class_members WHERE class_id = ? AND user_id = ?').run(classId, userId);
  if (!info.changes) throw new ApiError(404, 'Member not in this class');
  return { removed: info.changes };
}

function rename(admin, classId, name) {
  const cls = assertAdminOwnClass(admin, classId);
  requireFields({ name }, ['name']);
  db.prepare('UPDATE classes SET name = ? WHERE id = ?').run(name, classId);
  return { id: classId, name: cls.name, newName: name };
}

function remove(admin, classId) {
  assertAdminOwnClass(admin, classId);
  db.prepare('DELETE FROM classes WHERE id = ?').run(classId);
  return { removed: classId };
}

module.exports = { create, list, mine, details, addMembers, removeMember, rename, remove, assertAdminOwnClass };
