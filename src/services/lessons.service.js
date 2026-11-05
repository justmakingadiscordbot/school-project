// lessons.service — publish video/written lessons with auto-generated summaries,
// student–teacher follows, and per-student learning preference notes.
const db = require('../db');
const ApiError = require('../utils/ApiError');
const { requireFields } = require('../utils/validators');
const { summarize } = require('../utils/summarize');
const points = require('./points.service');
const { LEARNING_NOTE_BONUS } = require('../config/economy');

function listForUser(user) {
  // Students see lessons from the courses they're enrolled in (+ all courses for staff browsing)
  return db
    .prepare(
      `SELECT l.id, l.title, l.type, l.notes, l.created_at,
              c.code AS course_code, c.title AS course_title, u.name AS teacher_name, l.created_at
         FROM lessons l
         JOIN courses c ON c.id = l.course_id
         JOIN users u ON u.id = l.teacher_id
        WHERE (? = 'admin' OR ? = 'teacher'
               OR l.course_id IN (SELECT course_id FROM enrollments WHERE student_id = ?))
        ORDER BY l.created_at DESC, l.id DESC`
    )
    .all(user.role, user.role, user.id);
}

function detail(id) {
  const lesson = db
    .prepare(
      `SELECT l.*, u.name AS teacher_name, c.code AS course_code, c.title AS course_title
         FROM lessons l JOIN users u ON u.id = l.teacher_id JOIN courses c ON c.id = l.course_id
        WHERE l.id = ?`
    )
    .get(id);
  if (!lesson) throw new ApiError(404, 'Lesson not found');
  lesson.quiz = db.prepare('SELECT id, title, reward_points FROM quizzes WHERE course_id = ?').all(lesson.course_id);
  return lesson;
}

function publish(teacher, { course_id, title, type, content, notes = '' }) {
  requireFields({ course_id, title, type, content }, ['course_id', 'title', 'type', 'content']);
  if (!['video', 'written'].includes(type)) throw new ApiError(400, "Lesson type must be 'video' or 'written'");

  const course = db.prepare('SELECT teacher_id FROM courses WHERE id = ?').get(course_id);
  if (!course) throw new ApiError(404, 'Course not found');
  if (teacher.role !== 'admin' && course.teacher_id !== teacher.id) {
    throw new ApiError(403, 'You can only publish lessons for your own courses');
  }

  const autoSummary = type === 'written' ? summarize(content) : '';
  const info = db
    .prepare('INSERT INTO lessons (course_id, teacher_id, title, type, content, notes, summary) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(course_id, teacher.id, title, type, content, notes, autoSummary);

  const lesson = db.prepare('SELECT id, title, summary FROM lessons WHERE id = ?').get(info.lastInsertRowid);
  lesson.summaryNote = 'Summary auto-generated from your lesson text — edit the lesson to revise it.';
  return lesson;
}

function follow(studentId, teacherId) {
  const teacher = db.prepare("SELECT id, name FROM users WHERE id = ? AND role = 'teacher'").get(teacherId);
  if (!teacher) throw new ApiError(404, 'Teacher not found');
  try {
    db.prepare('INSERT INTO follows (student_id, teacher_id) VALUES (?, ?)').run(studentId, teacherId);
  } catch {
    throw new ApiError(409, 'You already follow this teacher');
  }
  return { followed: teacher.name };
}

function unfollow(studentId, teacherId) {
  const info = db.prepare('DELETE FROM follows WHERE student_id = ? AND teacher_id = ?').run(studentId, teacherId);
  if (!info.changes) throw new ApiError(404, 'You do not follow this teacher');
  return { unfollowed: true };
}

function myFollows(studentId) {
  return db
    .prepare(
      `SELECT u.id, u.name, u.email,
              (SELECT COUNT(*) FROM lessons l WHERE l.teacher_id = u.id) AS lesson_count
         FROM follows f JOIN users u ON u.id = f.teacher_id
        WHERE f.student_id = ?`
    )
    .all(studentId);
}

function addLearningNote(teacher, { student_id, note }) {
  requireFields({ student_id, note }, ['student_id', 'note']);
  if (teacher.role !== 'teacher' && teacher.role !== 'admin') {
    throw new ApiError(403, 'Only teachers can add learning notes');
  }
  const student = db.prepare("SELECT id, name FROM users WHERE id = ? AND role = 'student'").get(student_id);
  if (!student) throw new ApiError(404, 'Student not found');

  const info = db
    .prepare('INSERT INTO learning_notes (student_id, teacher_id, note) VALUES (?, ?, ?)')
    .run(student_id, teacher.id, note);

  // Reward the teacher for tailoring the AI per this student
  const newBalance = points.grant(teacher.id, LEARNING_NOTE_BONUS, 'learning_note_bonus',
    `Learning note #${info.lastInsertRowid} for ${student.name}`);

  return {
    noteId: info.lastInsertRowid,
    bonusEarned: LEARNING_NOTE_BONUS,
    teacherBalance: newBalance,
    message: `Note saved for ${student.name}. You earned ${LEARNING_NOTE_BONUS} points.`,
  };
}

module.exports = { listForUser, detail, publish, follow, unfollow, myFollows, addLearningNote };
