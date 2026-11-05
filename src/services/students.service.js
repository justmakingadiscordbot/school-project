// students.service — student directory + enrollment management (admin/teacher).
const db = require('../db');
const ApiError = require('../utils/ApiError');

function list() {
  return db
    .prepare(
      `SELECT id, name, email, role, created_at,
              (SELECT COUNT(*) FROM enrollments e WHERE e.student_id = users.id) AS course_count
         FROM users
        WHERE role = 'student'
        ORDER BY name`
    )
    .all();
}

function get(id) {
  const student = db
    .prepare("SELECT id, name, email, created_at FROM users WHERE id = ? AND role = 'student'")
    .get(id);
  if (!student) throw new ApiError(404, 'Student not found');
  student.courses = db
    .prepare(
      `SELECT c.id, c.code, c.title, c.credits FROM courses c
         JOIN enrollments e ON e.course_id = c.id
        WHERE e.student_id = ? ORDER BY c.code`
    )
    .all(id);
  student.grades = db
    .prepare(
      `SELECT g.score, g.max_score, g.term, c.code, c.title FROM grades g
         JOIN courses c ON c.id = g.course_id
        WHERE g.student_id = ? ORDER BY g.created_at DESC`
    )
    .all(id);
  return student;
}

function remove(id) {
  const info = db.prepare("DELETE FROM users WHERE id = ? AND role = 'student'").run(id);
  if (!info.changes) throw new ApiError(404, 'Student not found');
  return { removed: info.changes };
}

function enroll(studentId, courseId) {
  const student = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'student'").get(studentId);
  if (!student) throw new ApiError(404, 'Student not found');
  const course = db.prepare('SELECT id FROM courses WHERE id = ?').get(courseId);
  if (!course) throw new ApiError(404, 'Course not found');
  try {
    db.prepare('INSERT INTO enrollments (student_id, course_id) VALUES (?, ?)').run(studentId, courseId);
  } catch {
    throw new ApiError(409, 'Student is already enrolled in this course');
  }
  return { enrolled: true };
}

function unenroll(studentId, courseId) {
  const info = db
    .prepare('DELETE FROM enrollments WHERE student_id = ? AND course_id = ?')
    .run(studentId, courseId);
  if (!info.changes) throw new ApiError(404, 'Enrollment not found');
  return { removed: info.changes };
}

module.exports = { list, get, remove, enroll, unenroll };
