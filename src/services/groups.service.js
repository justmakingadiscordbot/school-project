// school tree: groups (Secondary 1 …), classes inside them, teacher access grants.
const db = require('../db');
const ApiError = require('../utils/ApiError');
const { requireFields } = require('../utils/validators');

// ---------- guards used across the portal ----------

function assertGroupExists(groupId) {
  const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId);
  if (!group) throw new ApiError(404, 'Group not found');
  return group;
}

// a teacher (or admin) may only operate inside groups they were granted
function assertTeacherAuthorized(user, groupId) {
  if (user.role === 'student') throw new ApiError(403, 'Only staff can manage group material');
  if (user.role === 'admin') return true;
  const ok = db.prepare('SELECT 1 FROM teacher_groups WHERE teacher_id = ? AND group_id = ?').get(user.id, groupId);
  if (!ok) throw new ApiError(403, 'You are not assigned to this group');
  return true;
}

function teacherGroupIds(teacherId) {
  return db.prepare('SELECT group_id FROM teacher_groups WHERE teacher_id = ? ORDER BY group_id').all(teacherId).map((r) => r.group_id);
}

function classNames(groupIds) {
  const ids = Array.isArray(groupIds) ? groupIds : [];
  if (!ids.length) return [];
  const qs = ids.map(() => '?').join(',');
  return db.prepare(`SELECT cc.id, cc.name, cc.group_id FROM classes cc WHERE cc.group_id IN (${qs}) ORDER BY cc.name`).all(...ids);
}

// ---------- admin CRUD ----------

function create(admin, { name }) {
  requireFields({ name }, ['name']);
  const clean = String(name).trim();
  if (db.prepare('SELECT id FROM groups WHERE name = ?').get(clean)) {
    throw new ApiError(409, 'A group with this name already exists');
  }
  const info = db.prepare('INSERT INTO groups (name) VALUES (?)').run(clean);
  return detail(admin, info.lastInsertRowid);
}

function remove(_admin, groupId) {
  assertGroupExists(groupId);
  db.prepare('DELETE FROM groups WHERE id = ?').run(groupId);
  return { removed: true };
}

function addClass(_user, groupId, { name }) {
  assertGroupExists(groupId);
  requireFields({ name }, ['name']);
  const info = db.prepare('INSERT INTO classes (group_id, name) VALUES (?, ?)').run(groupId, String(name).trim());
  return db.prepare('SELECT * FROM classes WHERE id = ?').get(info.lastInsertRowid);
}

function removeClass(_admin, classId) {
  // students keep living in the school tree — their class_id resets via FK SET NULL
  const info = db.prepare('DELETE FROM classes WHERE id = ?').run(classId);
  if (!info.changes) throw new ApiError(404, 'Class not found');
  return { removed: true };
}

// grant / revoke teacher access
function isTeacherAssigned(teacherId, groupId) {
  return !!db.prepare('SELECT 1 FROM teacher_groups WHERE teacher_id = ? AND group_id = ?').get(teacherId, groupId);
}

function grantTeachers(_admin, groupId, { user_ids }) {
  assertGroupExists(groupId);
  const ids = [...new Set((user_ids || []).map(Number).filter(Number.isInteger))];
  for (const tid of ids) {
    const teacher = db.prepare("SELECT id, name FROM users WHERE id = ? AND role IN ('teacher', 'admin')").get(tid);
    if (!teacher) throw new ApiError(404, `Teacher #${tid} not found`);
    if (!isTeacherAssigned(tid, groupId)) {
      db.prepare('INSERT INTO teacher_groups (teacher_id, group_id) VALUES (?, ?)').run(tid, groupId);
    }
  }
  return detail({ role: 'admin' }, groupId);
}

function revokeTeacher(_admin, groupId, teacherId) {
  assertGroupExists(groupId);
  db.prepare('DELETE FROM teacher_groups WHERE teacher_id = ? AND group_id = ?').run(teacherId, groupId);
  return detail({ role: 'admin' }, groupId);
}

// assign students (with optional class) into a group
function assignStudents(_admin, groupId, { user_ids, class_id = null }) {
  const group = assertGroupExists(groupId);
  let klass = null;
  if (class_id != null) {
    klass = db.prepare('SELECT * FROM classes WHERE id = ? AND group_id = ?').get(Number(class_id), groupId);
    if (!klass) throw new ApiError(400, "That class is not part of this group");
  }
  const ids = [...new Set((user_ids || []).map(Number).filter(Number.isInteger))];
  for (const sid of ids) {
    const student = db.prepare("SELECT id, name FROM users WHERE id = ? AND role = 'student'").get(sid);
    if (!student) throw new ApiError(404, `Student #${sid} not found`);
    db.prepare('UPDATE users SET group_id = ?, class_id = ? WHERE id = ?').run(groupId, klass ? klass.id : null, sid);
  }
  return { assigned: ids.length, group: group.name };
}

// ---------- readers ----------

function list(user) {
  const base = `
    SELECT g.*,
           (SELECT COUNT(*) FROM classes cc WHERE cc.group_id = g.id) AS classes_count,
           (SELECT COUNT(*) FROM teacher_groups tg WHERE tg.group_id = g.id) AS teacher_count,
           (SELECT COUNT(*) FROM users uu WHERE uu.role = 'student' AND uu.group_id = g.id) AS students_count,
           (SELECT COUNT(*) FROM courses cc2 WHERE cc2.group_id = g.id) AS courses_count
      FROM groups g`;

  if (user.role === 'admin') return db.prepare(`${base} ORDER BY g.id`).all();
  if (user.role === 'teacher') {
    return db.prepare(`${base} WHERE g.id IN (SELECT group_id FROM teacher_groups WHERE teacher_id = ?) ORDER BY g.id`).all(user.id);
  }
  // students: just their own world
  return db
    .prepare(
      `${base} WHERE g.id = (SELECT group_id FROM users WHERE id = ?)
        ORDER BY g.id`
    )
    .all(user.id);
}

function detail(user, groupId) {
  const staff = user.role !== 'student';
  if (staff) assertTeacherAuthorized(user, groupId);
  const group = assertGroupExists(groupId);
  if (!staff) {
    const me = db.prepare('SELECT group_id, class_id FROM users WHERE id = ?').get(user.id);
    if (!me || me.group_id !== groupId) throw new ApiError(403, 'You belong to a different group');
  }

  const classes = db
    .prepare(
      `SELECT cc.id, cc.name, COUNT(u.id) AS students
         FROM classes cc LEFT JOIN users u ON u.class_id = cc.id
        WHERE cc.group_id = ? GROUP BY cc.id ORDER BY cc.name`
    )
    .all(groupId);
  const teachers = db
    .prepare(`SELECT id, name, email FROM users WHERE role IN ('teacher', 'admin') ORDER BY name`)
    .all();
  const assigned = db.prepare('SELECT teacher_id FROM teacher_groups WHERE group_id = ?').all(groupId);
  const assignedIds = new Set(assigned.map((r) => r.teacher_id));

  return {
    group,
    classes,
    myClasses: (classes || []).filter((k) => staff || db.prepare('SELECT class_id FROM users WHERE id = ?').get(user.id).class_id === k.id),
    assigned_teacher_ids: [...assignedIds],
    teachers, // full teacher list (admin UI needs it for the picker)
  };
}

module.exports = {
  assertGroupExists,
  assertTeacherAuthorized,
  teacherGroupIds,
  isTeacherAssigned,
  create,
  remove,
  addClass,
  removeClass,
  grantTeachers,
  revokeTeacher,
  assignStudents,
  list,
  detail,
};
