// staff publish; every role reads its own slice (school-wide + own group)
const express = require('express');
const service = require('../services/announcements.service');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/', authRequired, (req, res, next) => {
  try {
    res.json(service.list(req.user));
  } catch (err) {
    next(err);
  }
});

router.post('/', authRequired, requireRole('teacher', 'admin'), (req, res, next) => {
  try {
    res.status(201).json(service.create(req.user, req.body));
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', authRequired, requireRole('admin'), (req, res, next) => {
  try {
    res.json(service.remove(req.params.id));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
