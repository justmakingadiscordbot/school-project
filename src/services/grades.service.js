// record & view grades with per-student averages.
const db = require('../db');
const ApiError = require('../utils/ApiError');
const { requireFields } = require('../utils/validators');

function listForStudent(studentId) {
  const rows = db
    .prepare(
      `SELECT g.*, c.code, c.title FROM grades g
         JOIN courses c ON c.id = g.course_id
        WHERE g.student_id = ? ORDER BY g.term, g.created_at`
    )
    .all(studentId);
  const avg = rows.reduce((sum, r) => sum + (r.score / r.max_score) * 100, 0) / (rows.length || 1);
  return { rows, average: rows.length ? Number(avg.toFixed(2)) : null };
}

function create({ student_id, course_id, score, max_score = 100, term = 'T1' }) {
  requireFields({ student_id, course_id, score }, ['student_id', 'course_id', 'score']);
  const course = db.prepare('SELECT group_id, title FROM courses WHERE id = ?').get(course_id);
  if (!course) throw new ApiError(404, 'Course not found');
  const student = db.prepare('SELECT group_id, name FROM users WHERE id = ?').get(student_id);
  if (!student || student.group_id !== course.group_id) {
    throw new ApiError(400, `Student is not part of this course's group`);
  }
  if (Number(score) < 0 || Number(score) > Number(max_score)) {
    throw new ApiError(400, 'Score must be between 0 and max_score');
  }
  const info = db
    .prepare('INSERT INTO grades (student_id, course_id, score, max_score, term) VALUES (?, ?, ?, ?, ?)')
    .run(student_id, course_id, score, max_score, term);
  return db.prepare('SELECT * FROM grades WHERE id = ?').get(info.lastInsertRowid);
}

function remove(id) {
  const info = db.prepare('DELETE FROM grades WHERE id = ?').run(id);
  if (!info.changes) throw new ApiError(404, 'Grade not found');
  return { removed: info.changes };
}

function classAverage(courseId) {
  // Courses key is `title` (not `name`)
  const row = db
    .prepare(
      `SELECT AVG(g.score * 100.0 / g.max_score) AS average, COUNT(*) AS grade_count,
              (SELECT title FROM courses WHERE id = ?) AS course
         FROM grades g WHERE g.course_id = ?`
    )
    .get(courseId, courseId);
  if (!row || row.grade_count === 0) throw new ApiError(404, 'No grades recorded for this course yet');
  return { course: row.course, average: Number(Number(row.average).toFixed(2)), gradeCount: row.grade_count };
}

module.exports = { listForStudent, create, remove, classAverage };
