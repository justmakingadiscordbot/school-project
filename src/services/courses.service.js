// course records — created by the AI publish flow, scoped to a school group.
// No catalog: students only see their group's courses, staff see their slice.
const db = require('../db');
const ApiError = require('../utils/ApiError');
const { requireFields } = require('../utils/validators');

function list(user) {
  if (user.role === 'admin') {
    return db
      .prepare(
        `SELECT c.*, u.name AS teacher_name, g.name AS group_name,
                (SELECT COUNT(*) FROM users uu WHERE uu.role = 'student' AND uu.group_id = c.group_id) AS students_count
           FROM courses c LEFT JOIN users u ON u.id = c.teacher_id LEFT JOIN groups g ON g.id = c.group_id
          WHERE c.school_id = ? ORDER BY c.id`
      )
      .all(user.school_id);
  }
  if (user.role === 'teacher') {
    return db
      .prepare(
        `SELECT c.*, u.name AS teacher_name, g.name AS group_name,
                (SELECT COUNT(*) FROM users uu WHERE uu.role = 'student' AND uu.group_id = c.group_id) AS students_count
           FROM courses c LEFT JOIN users u ON u.id = c.teacher_id LEFT JOIN groups g ON g.id = c.group_id
          WHERE c.school_id = ? AND (c.teacher_id = ? OR c.group_id IN (SELECT group_id FROM teacher_groups WHERE teacher_id = ?))
          ORDER BY c.id`
      )
      .all(user.school_id, user.id, user.id);
  }
  // students: their own group only
  return db
    .prepare(
      `SELECT c.code, c.title, c.credits, u.name AS teacher_name, g.name AS group_name,
              (SELECT COUNT(*) FROM users uu WHERE uu.role = 'student' AND uu.group_id = c.group_id) AS students_count
         FROM courses c LEFT JOIN users u ON u.id = c.teacher_id LEFT JOIN groups g ON g.id = c.group_id
        WHERE c.group_id = (SELECT group_id FROM users WHERE id = ?)
        ORDER BY c.id`
    )
    .all(user.id);
}

function get(user, id) {
  const course = db
    .prepare(
      `SELECT c.*, u.name AS teacher_name, g.name AS group_name FROM courses c
         LEFT JOIN users u ON u.id = c.teacher_id LEFT JOIN groups g ON g.id = c.group_id
        WHERE c.id = ?`
    )
    .get(id);
  if (!course) throw new ApiError(404, 'Course not found');
  if (course.school_id !== user.school_id) throw new ApiError(403, 'This course belongs to another school');
  if (user.role === 'student') {
    const me = db.prepare('SELECT group_id FROM users WHERE id = ?').get(user.id);
    if (!me || me.group_id !== course.group_id) throw new ApiError(403, 'This course belongs to another group');
  }
  course.students = db
    .prepare(
      `SELECT u.id, u.name FROM users u WHERE u.role = 'student' AND u.group_id = ? ORDER BY u.name`
    )
    .all(course.group_id);
  return course;
}

// Admin: open an empty course record by hand (teachers then publish its material/quizzes;
// the AI publish flow creates its own records too). Nothing fake — the admin builds it.
function create(admin, { code, title, credits = 3, teacher_id = null, group_id = null }) {
  if (admin.role !== 'admin') throw new ApiError(403, "Only admins open course records");
  const fields = { code, title };
  requireFields(fields, ['code', 'title']);
  code = String(code).trim().toUpperCase();
  if (db.prepare('SELECT id FROM courses WHERE code = ?').get(code)) {
    throw new ApiError(409, `Course code ${code} is already in use`);
  }
  let teacherId = null;
  if (teacher_id != null && teacher_id !== '') {
    teacherId = Number(teacher_id);
    if (!db.prepare("SELECT id FROM users WHERE id = ? AND role IN ('teacher', 'admin') AND school_id = ?").get(teacherId, admin.school_id)) {
      throw new ApiError(404, 'Teacher not found in your school');
    }
  }
  if (group_id != null && group_id !== '') {
    const group = db.prepare('SELECT id FROM groups WHERE id = ?').get(Number(group_id));
    if (!group) throw new ApiError(404, 'Group not found');
    group_id = group.id;
  } else {
    group_id = null;
  }
  if (!admin.school_id) throw new ApiError(400, 'Create or join a school first');
  const info = db
    .prepare('INSERT INTO courses (code, title, credits, teacher_id, group_id, school_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(code, String(title).trim(), Number(credits) || 3, teacherId, group_id, admin.school_id);
  return db.prepare('SELECT * FROM courses WHERE id = ?').get(info.lastInsertRowid);
}

module.exports = { list, get, create };
