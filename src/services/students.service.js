// student directory + group/class assignment management (admin/teacher).
const db = require('../db');
const ApiError = require('../utils/ApiError');
const { requireFields } = require('../utils/validators');

// The member directory. Admins get every account with its login and the
// handout password; teachers get ONLY the students placed in the groups they
// teach (granted groups + their subjects), and nothing but names and placement
// — never a login ID, a password or a staff account.
function list(viewer) {
  const schoolId = typeof viewer === 'object' ? viewer.school_id : viewer;
  const role = typeof viewer === 'object' ? viewer.role : 'admin';

  if (role !== 'admin') {
    return db
      .prepare(
        `SELECT u.id, u.name,
                g.name  AS group_name,
                cl.name AS class_name
           FROM users u
           LEFT JOIN groups  g  ON g.id  = u.group_id
           LEFT JOIN classes cl ON cl.id = u.class_id
          WHERE u.school_id = ? AND u.role = 'student'
            AND u.group_id IN (
              SELECT group_id FROM teacher_groups WHERE teacher_id = ?
              UNION
              SELECT group_id FROM subjects WHERE teacher_id = ? AND group_id IS NOT NULL
            )
          ORDER BY g.name, cl.name, u.name`
      )
      .all(schoolId, viewer.id, viewer.id);
  }

  return db
    .prepare(
      `SELECT u.id, u.member_no, u.login_id, u.name, u.role, u.initial_password, u.created_at,
              g.name  AS group_name,
              cl.name AS class_name,
              (SELECT COUNT(*) FROM grades g2 WHERE g2.student_id = u.id) AS grades_count,
              (SELECT p.login_id FROM users p WHERE p.child_id = u.id AND p.role = 'parent' LIMIT 1) AS parent_login_id,
              (SELECT p.initial_password FROM users p WHERE p.child_id = u.id AND p.role = 'parent' LIMIT 1) AS parent_password
         FROM users u
         LEFT JOIN groups  g  ON g.id  = u.group_id
         LEFT JOIN classes cl ON cl.id = u.class_id
        WHERE u.school_id = ? AND u.role != 'parent'
        ORDER BY CASE u.role WHEN 'admin' THEN 0 WHEN 'teacher' THEN 1 ELSE 2 END, u.name`
    )
    .all(schoolId);
}

function get(viewer, id) {
  const student = db
    .prepare(
      `SELECT u.id, u.member_no, u.login_id, u.name, u.role, u.initial_password, u.created_at, u.group_id, u.class_id, u.school_id,
              g.name AS group_name, cl.name AS class_name
         FROM users u
         LEFT JOIN groups  g  ON g.id  = u.group_id
         LEFT JOIN classes cl ON cl.id = u.class_id
        WHERE u.id = ? AND u.role = 'student'`
    )
    .get(id);
  if (!student || (viewer && student.school_id !== viewer.school_id)) throw new ApiError(404, 'Student not found');
  // the lesson records of the student's group's subjects
  student.courses = db
    .prepare(
      `SELECT c.id, c.code, c.title, c.credits FROM courses c
        WHERE c.subject_id IN (SELECT id FROM subjects WHERE group_id = ?) ORDER BY c.id DESC`
    )
    .all(student.group_id);
  student.grades = db
    .prepare(
      `SELECT g.score, g.max_score, g.term, c.code, c.title FROM grades g
         JOIN courses c ON c.id = g.course_id
        WHERE g.student_id = ? ORDER BY g.created_at`
    )
    .all(id);
  return student;
}

function remove(admin, id) {
  const info = db.prepare("DELETE FROM users WHERE id = ? AND role = 'student' AND school_id = ?").run(id, admin.school_id);
  if (!info.changes) throw new ApiError(404, 'Student not found');
  return { removed: true };
}

// Move a student into a group (and optionally a class inside it)
function assign(admin, id, { group_id, class_id = null }) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Only admins move students between groups');
  const student = db.prepare("SELECT id, name FROM users WHERE id = ? AND role = 'student' AND school_id = ?").get(id, admin.school_id);
  if (!student) throw new ApiError(404, 'Student not found');

  let klass = null;
  if (group_id != null) {
    const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(Number(group_id));
    if (!group || group.school_id !== admin.school_id) throw new ApiError(404, 'Group not found');
    if (class_id != null) {
      klass = db.prepare('SELECT * FROM classes WHERE id = ? AND group_id = ?').get(Number(class_id), group.id);
      if (!klass) throw new ApiError(400, "That class is not part of this group");
    }
  } else if (class_id != null) {
    throw new ApiError(400, 'Pick a group first — classes live inside groups');
  }

  db.prepare('UPDATE users SET group_id = ?, class_id = ? WHERE id = ?').run(
    group_id != null ? Number(group_id) : null,
    klass ? klass.id : null,
    id
  );
  return { assigned: student.name };
}

// Teacher note on a student — fuels the AI tutor's personalization
function addLearningNote(teacher, { student_id, note }) {
  requireFields({ student_id, note }, ['student_id', 'note']);
  if (teacher.role !== 'teacher' && teacher.role !== 'admin') {
    throw new ApiError(403, 'Only teachers can add learning notes');
  }
  const student = db
    .prepare("SELECT id, name FROM users WHERE id = ? AND role = 'student' AND school_id = ?")
    .get(student_id, teacher.school_id);
  if (!student) throw new ApiError(404, 'Student not found');

  const info = db
    .prepare('INSERT INTO learning_notes (student_id, teacher_id, note) VALUES (?, ?, ?)')
    .run(student_id, teacher.id, note);

  return {
    noteId: info.lastInsertRowid,
    message: `Note saved for ${student.name}.`,
  };
}

module.exports = { list, get, remove, assign, addLearningNote };
