// aggregated numbers for the dashboard page — scoped to the signed-in staff member's school.
const db = require('../db');

function stats(user) {
  const one = db.prepare('SELECT COUNT(*) AS n FROM users WHERE role = ? AND school_id = ?');
  const courses = db.prepare('SELECT COUNT(*) AS n FROM courses WHERE school_id = ?').get(user.school_id).n;
  const grades = db
    .prepare(
      `SELECT COUNT(*) AS n FROM grades g JOIN courses c ON c.id = g.course_id WHERE c.school_id = ?`
    )
    .get(user.school_id).n;
  const avg = db
    .prepare(
      `SELECT AVG(g.score * 100.0 / g.max_score) AS avg FROM grades g JOIN courses c ON c.id = g.course_id WHERE c.school_id = ?`
    )
    .get(user.school_id).avg;
  const announcements = db
    .prepare('SELECT COUNT(*) AS n FROM announcements WHERE school_id = ?')
    .get(user.school_id).n;

  return {
    students: one.get('student', user.school_id).n,
    teachers: one.get('teacher', user.school_id).n,
    courses,
    grades,
    announcements,
    averageGrade: avg ? Number(Number(avg).toFixed(1)) : null,
  };
}

module.exports = { stats };
