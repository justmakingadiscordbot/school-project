// students see their own grades; staff record grades.
const express = require('express');
const service = require('../services/grades.service');
const db = require('../db');
const { authRequired, requireRole } = require('../middleware/auth');
const ApiError = require('../utils/ApiError');

const router = express.Router();

router.get('/mine', authRequired, requireRole('student'), (req, res) => {
  res.json(service.listForStudent(req.user.id));
});

router.post('/', authRequired, requireRole('admin', 'teacher'), (req, res) => {
  res.status(201).json(service.create(req.body));
});

router.delete('/:id', authRequired, requireRole('admin', 'teacher'), (req, res) => {
  res.json(service.remove(req.params.id));
});

// grades.routes — students see their own grades; TEACHERS see class averages only
// (anti-bias privacy rule: no individual student grades for teachers).
router.get('/student/:studentId', authRequired, (req, res) => {
  if (req.user.role === 'teacher') {
    throw new ApiError(403, 'Privacy rule: teachers see class averages only, not individual grades');
  }
  if (req.user.role === 'parent') {
    // parents can see their own child's grades
    const child = db.prepare('SELECT id FROM users WHERE id = ? AND child_id = ?').get(Number(req.params.studentId), req.user.id);
    if (!child) throw new ApiError(403, 'That student is not your child');
    return res.json(service.listForStudent(req.params.studentId));
  }
  if (req.user.role === 'student' && req.user.id !== Number(req.params.studentId)) {
    throw new ApiError(403, 'You can only view your own grades');
  }
  res.json(service.listForStudent(req.params.studentId));
});

router.get('/class-average/:courseId', authRequired, requireRole('teacher', 'admin'), (req, res) => {
  res.json(service.classAverage(req.params.courseId));
});

module.exports = router;
