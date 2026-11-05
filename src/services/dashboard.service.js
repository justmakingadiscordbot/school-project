// dashboard.service — aggregated numbers for the dashboard page.
const db = require('../db');

function stats() {
  const one = db.prepare('SELECT COUNT(*) AS n FROM users WHERE role = ?');
  const courses = db.prepare('SELECT COUNT(*) AS n FROM courses').get().n;
  const grades = db.prepare('SELECT COUNT(*) AS n FROM grades').get().n;
  const avg = db
    .prepare('SELECT AVG(score * 100.0 / max_score) AS avg FROM grades')
    .get().avg;
  const announcements = db.prepare('SELECT COUNT(*) AS n FROM announcements').get().n;

  return {
    students: one.get('student').n,
    teachers: one.get('teacher').n,
    courses,
    grades,
    announcements,
    averageGrade: avg ? Number(Number(avg).toFixed(1)) : null,
  };
}

module.exports = { stats };
