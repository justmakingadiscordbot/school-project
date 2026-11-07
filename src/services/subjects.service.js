// subjects: the curriculum containers (Math, Biology…). Admins create them and
// assign each to one teacher of their school; teachers publish lessons inside.
const db = require('../db');
const ApiError = require('../utils/ApiError');
const { requireFields } = require('../utils/validators');

function assertSubjectExists(subjectId) {
  const subject = db.prepare('SELECT * FROM subjects WHERE id = ?').get(subjectId);
  if (!subject) throw new ApiError(404, 'Subject not found');
  return subject;
}

// the teacher assigned to the subject (or any admin of the same school) may work in it
function assertSubjectAuthorized(user, subjectId) {
  const subject = assertSubjectExists(subjectId);
  if (user.school_id !== subject.school_id) throw new ApiError(403, 'That subject belongs to another school');
  if (user.role === 'admin') return subject;
  if (user.role !== 'teacher') throw new ApiError(403, 'Only staff can manage subject material');
  if (subject.teacher_id !== user.id) throw new ApiError(403, 'That subject is assigned to another teacher');
  return subject;
}

const BASE = `
  SELECT s.*,
         u.name AS teacher_name,
         (SELECT COUNT(*) FROM ai_materials m WHERE m.subject_id = s.id AND m.is_course = 1) AS lessons_count
    FROM subjects s LEFT JOIN users u ON u.id = s.teacher_id`;

function create(admin, { name, teacher_id }) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Only admins create subjects');
  requireFields({ name }, ['name']);
  if (!admin.school_id) throw new ApiError(400, 'Create or join a school first');
  const clean = String(name).trim();
  if (db.prepare('SELECT id FROM subjects WHERE school_id = ? AND name = ?').get(admin.school_id, clean)) {
    throw new ApiError(409, 'A subject with this name already exists in your school');
  }
  let teacherId = null;
  if (teacher_id != null && teacher_id !== '') {
    teacherId = Number(teacher_id);
    const teacher = db
      .prepare("SELECT id FROM users WHERE id = ? AND role IN ('teacher', 'admin') AND school_id = ?")
      .get(teacherId, admin.school_id);
    if (!teacher) throw new ApiError(404, 'Teacher not found in your school');
  }
  const info = db.prepare('INSERT INTO subjects (school_id, name, teacher_id) VALUES (?, ?, ?)').run(admin.school_id, clean, teacherId);
  return get(admin, info.lastInsertRowid);
}

function remove(admin, subjectId) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Only admins delete subjects');
  const subject = assertSubjectExists(subjectId);
  if (subject.school_id !== admin.school_id) throw new ApiError(403, 'That subject belongs to another school');
  db.prepare('DELETE FROM subjects WHERE id = ?').run(subjectId);
  return { removed: true };
}

// list for the signed-in user: admins/students see their school's subjects,
// teachers see the subjects assigned to them (admins see all of the school)
function list(user) {
  if (user.role === 'teacher') {
    return db.prepare(`${BASE} WHERE s.school_id = ? AND s.teacher_id = ? ORDER BY s.name`).all(user.school_id, user.id);
  }
  return db.prepare(`${BASE} WHERE s.school_id = ? ORDER BY s.name`).all(user.school_id);
}

function get(user, subjectId) {
  const subject = assertSubjectAuthorized(user, subjectId);
  const teachers = db
    .prepare("SELECT id, name FROM users WHERE role IN ('teacher', 'admin') AND school_id = ? ORDER BY name")
    .all(subject.school_id);
  return { subject: db.prepare(`${BASE} WHERE s.id = ?`).get(subjectId), teachers };
}

module.exports = { assertSubjectExists, assertSubjectAuthorized, create, remove, list, get };
