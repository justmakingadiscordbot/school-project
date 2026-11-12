// course records — the quiz containers inside subjects. Created by the AI lesson
// publish flow or by hand on the Admin page; scoped to the subject's school.
const db = require('../db');
const ApiError = require('../utils/ApiError');
const { requireFields } = require('../utils/validators');

const BASE = `
  SELECT c.*, u.name AS teacher_name, sub.name AS subject_name,
         (SELECT COUNT(*) FROM users uu WHERE uu.role = 'student' AND uu.school_id = c.school_id) AS students_count
    FROM courses c
    LEFT JOIN users u ON u.id = c.teacher_id
    LEFT JOIN subjects sub ON sub.id = c.subject_id`;

function list(user) {
  if (user.role === 'admin') {
    return db.prepare(`${BASE} WHERE c.school_id = ? ORDER BY c.id`).all(user.school_id);
  }
  if (user.role === 'teacher') {
    return db
      .prepare(
        `${BASE} WHERE c.school_id = ? AND (c.teacher_id = ? OR c.subject_id IN (SELECT id FROM subjects WHERE teacher_id = ?)) ORDER BY c.id`
      )
      .all(user.school_id, user.id, user.id);
  }
  // students: the lessons of their own group's subjects
  return db
    .prepare(
      `${BASE} WHERE c.subject_id IN (SELECT id FROM subjects WHERE group_id = (SELECT group_id FROM users WHERE id = ?)) ORDER BY c.id`
    )
    .all(user.id);
}

function get(user, id) {
  const course = db.prepare(`${BASE} WHERE c.id = ?`).get(id);
  if (!course) throw new ApiError(404, 'Course not found');
  if (course.school_id !== user.school_id) throw new ApiError(403, 'This course belongs to another school');
  course.students = db
    .prepare(
      `SELECT u.id, u.name FROM users u WHERE u.role = 'student' AND u.school_id = ? ORDER BY u.name`
    )
    .all(course.school_id);
  return course;
}

// Admin: open an empty course record by hand inside a subject (teachers then publish
// its quizzes; the AI lesson flow creates its own records). Nothing fake — the admin builds it.
function create(admin, { code, title, credits = 3, teacher_id = null, group_id = null, subject_id = null }) {
  if (admin.role !== 'admin') throw new ApiError(403, "Only admins open course records");
  const fields = { code, title };
  requireFields(fields, ['code', 'title']);
  if (!admin.school_id) throw new ApiError(400, 'Create or join a school first');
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
  let subjectId = null;
  if (subject_id != null && subject_id !== '') {
    const subject = db.prepare('SELECT * FROM subjects WHERE id = ?').get(Number(subject_id));
    if (!subject || subject.school_id !== admin.school_id) throw new ApiError(404, 'Subject not found');
    subjectId = subject.id;
  }
  let groupId = null;
  if (group_id != null && group_id !== '') {
    const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(Number(group_id));
    if (!group || group.school_id !== admin.school_id) throw new ApiError(404, 'Group not found');
    groupId = group.id;
    // a group without a subject gets an implicit one so lessons can still be published
    if (subjectId == null) {
      const implicit = db.prepare('SELECT id FROM subjects WHERE group_id = ? LIMIT 1').get(group.id);
      subjectId = implicit ? implicit.id : null;
    }
  }
  const info = db
    .prepare('INSERT INTO courses (code, title, credits, teacher_id, school_id, subject_id, group_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(code, String(title).trim(), Number(credits) || 3, teacherId, admin.school_id, subjectId, groupId);
  return db.prepare('SELECT * FROM courses WHERE id = ?').get(info.lastInsertRowid);
}

module.exports = { list, get, create };
