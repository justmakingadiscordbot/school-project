// The school tree: groups → classes → students, with teacher access grants.
const express = require('express');
const groups = require('../services/groups.service');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();
const adminOnly = [authRequired, requireRole('admin')];
const staffOnly = [authRequired, requireRole('teacher', 'admin')];

// everyone sees the slice of the tree that belongs to them
router.get('/', authRequired, (req, res, next) => {
  try {
    res.json(groups.list(req.user));
  } catch (err) {
    next(err);
  }
});

router.get('/:id', staffOnly, (req, res, next) => {
  try {
    res.json(groups.detail(req.user, Number(req.params.id)));
  } catch (err) {
    next(err);
  }
});

router.post('/', adminOnly, (req, res, next) => {
  try {
    res.status(201).json(groups.create(req.user, req.body));
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', adminOnly, (req, res, next) => {
  try {
    res.json(groups.remove(req.user, Number(req.params.id)));
  } catch (err) {
    next(err);
  }
});

router.post('/:id/classes', adminOnly, (req, res, next) => {
  try {
    res.status(201).json(groups.addClass(req.user, Number(req.params.id), req.body));
  } catch (err) {
    next(err);
  }
});

router.delete('/:id/classes/:classId', adminOnly, (req, res, next) => {
  try {
    res.json(groups.removeClass(req.user, Number(req.params.classId)));
  } catch (err) {
    next(err);
  }
});

router.post('/:id/teachers', adminOnly, (req, res, next) => {
  try {
    res.json(groups.grantTeachers(req.user, Number(req.params.id), req.body));
  } catch (err) {
    next(err);
  }
});

router.delete('/:id/teachers/:teacherId', adminOnly, (req, res, next) => {
  try {
    res.json(groups.revokeTeacher(req.user, Number(req.params.id), Number(req.params.teacherId)));
  } catch (err) {
    next(err);
  }
});

router.post('/:id/students', adminOnly, (req, res, next) => {
  try {
    res.json(groups.assignStudents(req.user, Number(req.params.id), req.body));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
