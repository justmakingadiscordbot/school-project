// students.routes — directory, details, enroll/unenroll (admin/teacher)
const express = require('express');
const service = require('../services/students.service');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();
const staffOnly = [authRequired, requireRole('admin', 'teacher')];

router.get('/', ...staffOnly, (_req, res) => res.json(service.list()));

router.get('/:id', ...staffOnly, (req, res) => {
  const student = service.get(req.params.id);
  // Privacy rule: teachers get class averages only — strip individual grades
  if (req.user.role === 'teacher') delete student.grades;
  res.json(student);
});

router.delete('/:id', authRequired, requireRole('admin'), (req, res) => {
  res.json(service.remove(req.params.id));
});

router.post('/:id/enroll', ...staffOnly, (req, res) => {
  res.status(201).json(service.enroll(req.params.id, req.body.course_id));
});

router.delete('/:id/enroll/:courseId', ...staffOnly, (req, res) => {
  res.json(service.unenroll(req.params.id, req.params.courseId));
});

module.exports = router;
