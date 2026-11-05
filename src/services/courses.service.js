// courses.service — course catalog CRUD.
const db = require('../db');
const ApiError = require('../utils/ApiError');
const { requireFields } = require('../utils/validators');

function list() {
  return db
    .prepare(
      `SELECT c.*,
              u.name AS teacher_name,
              (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id) AS students_count
         FROM courses c LEFT JOIN users u ON u.id = c.teacher_id
        ORDER BY c.code`
    )
    .all();
}

function get(id) {
  const course = db
    .prepare('SELECT c.*, u.name AS teacher_name FROM courses c LEFT JOIN users u ON u.id = c.teacher_id WHERE c.id = ?')
    .get(id);
  if (!course) throw new ApiError(404, 'Course not found');
  course.students = db
    .prepare(
      `SELECT u.id, u.name FROM users u JOIN enrollments e ON e.student_id = u.id
        WHERE e.course_id = ? ORDER BY u.name`
    )
    .all(id);
  return course;
}

function create(body) {
  requireFields(body, ['code', 'title']);
  const exists = db.prepare('SELECT id FROM courses WHERE code = ?').get(body.code);
  if (exists) throw new ApiError(409, `Course code ${body.code} is already in use`);
  const info = db
    .prepare('INSERT INTO courses (code, title, credits, teacher_id) VALUES (?, ?, ?, ?)')
    .run(body.code, body.title, body.credits || 3, body.teacher_id || null);
  return db.prepare('SELECT * FROM courses WHERE id = ?').get(info.lastInsertRowid);
}

function update(id, body) {
  const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(id);
  if (!course) throw new ApiError(404, 'Course not found');
  const next = {
    code: body.code ?? course.code,
    title: body.title ?? course.title,
    credits: body.credits ?? course.credits,
    teacher_id: body.teacher_id ?? course.teacher_id,
  };
  db.prepare('UPDATE courses SET code = ?, title = ?, credits = ?, teacher_id = ? WHERE id = ?')
    .run(next.code, next.title, next.credits, next.teacher_id, id);
  return db.prepare('SELECT * FROM courses WHERE id = ?').get(id);
}

function remove(id) {
  const info = db.prepare('DELETE FROM courses WHERE id = ?').run(id);
  if (!info.changes) throw new ApiError(404, 'Course not found');
  return { removed: info.changes };
}

module.exports = { list, get, create, update, remove };
