// student directory, group/class assignment, learning notes (admin/teacher) — all within the school
const express = require('express');
const service = require('../services/students.service');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();
const staffOnly = [authRequired, requireRole('admin', 'teacher')];

router.get('/', ...staffOnly, (req, res) => {
  const rows = service.list(req.user);
  // passwords are for the admin's eyes only (they hand them out)
  if (req.user.role !== 'admin') rows.forEach((r) => delete r.initial_password);
  res.json(rows);
});

router.get('/:id', ...staffOnly, (req, res) => {
  const student = service.get(req.user, req.params.id);
  // Privacy rule: teachers get class averages only — strip individual grades
  // and every credential; a teacher needs a name and a place, nothing else
  if (req.user.role === 'teacher') {
    delete student.grades;
    delete student.login_id;
    delete student.member_no;
    delete student.initial_password;
  }
  if (req.user.role !== 'admin') delete student.initial_password;
  res.json(student);
});

router.delete('/:id', authRequired, requireRole('admin'), (req, res) => {
  res.json(service.remove(req.user, req.params.id));
});

// move a student into a group / class of the school tree
router.post('/:id/assign', authRequired, requireRole('admin'), (req, res) => {
  res.json(service.assign(req.user, req.params.id, req.body));
});

// teacher note that personalizes the AI tutor for this student
router.post('/:id/learning-note', ...staffOnly, (req, res) => {
  res.json(service.addLearningNote(req.user, { ...req.body, student_id: Number(req.params.id) }));
});

module.exports = router;
