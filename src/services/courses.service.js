// course records — created by the AI publish flow, scoped to a school group.
// No catalog: students only see their group's courses, staff see their slice.
const db = require('../db');
const ApiError = require('../utils/ApiError');

function list(user) {
  if (user.role === 'admin') {
    return db
      .prepare(
        `SELECT c.*, u.name AS teacher_name, g.name AS group_name,
                (SELECT COUNT(*) FROM users uu WHERE uu.role = 'student' AND uu.group_id = c.group_id) AS students_count
           FROM courses c LEFT JOIN users u ON u.id = c.teacher_id LEFT JOIN groups g ON g.id = c.group_id
          ORDER BY c.id`
      )
      .all();
  }
  if (user.role === 'teacher') {
    return db
      .prepare(
        `SELECT c.*, u.name AS teacher_name, g.name AS group_name,
                (SELECT COUNT(*) FROM users uu WHERE uu.role = 'student' AND uu.group_id = c.group_id) AS students_count
           FROM courses c LEFT JOIN users u ON u.id = c.teacher_id LEFT JOIN groups g ON g.id = c.group_id
          WHERE c.teacher_id = ? OR c.group_id IN (SELECT group_id FROM teacher_groups WHERE teacher_id = ?)
          ORDER BY c.id`
      )
      .all(user.id, user.id);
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

module.exports = { list, get };
