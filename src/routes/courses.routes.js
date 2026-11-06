// course records: created by the AI publish flow or directly by the admin
const express = require('express');
const service = require('../services/courses.service');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/', authRequired, (req, res, next) => {
  try {
    res.json(service.list(req.user));
  } catch (err) {
    next(err);
  }
});

router.post('/', authRequired, requireRole('admin'), (req, res, next) => {
  try {
    res.status(201).json(service.create(req.user, req.body));
  } catch (err) {
    next(err);
  }
});

router.get('/:id', authRequired, (req, res, next) => {
  try {
    res.json(service.get(req.user, Number(req.params.id)));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
