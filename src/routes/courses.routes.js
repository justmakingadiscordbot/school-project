// course records read-only (creation happens through the AI publish flow)
const express = require('express');
const service = require('../services/courses.service');
const { authRequired } = require('../middleware/auth');

const router = express.Router();

router.get('/', authRequired, (req, res, next) => {
  try {
    res.json(service.list(req.user));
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
