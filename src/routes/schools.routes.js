// create a school (become its admin) or join one with its code.
const express = require('express');
const service = require('../services/schools.service');
const { authRequired } = require('../middleware/auth');

const router = express.Router();

router.post('/', authRequired, (req, res, next) => {
  try {
    res.status(201).json(service.create(req.user, req.body));
  } catch (err) {
    next(err);
  }
});

router.post('/join', authRequired, (req, res, next) => {
  try {
    res.json(service.join(req.user, req.body));
  } catch (err) {
    next(err);
  }
});

router.get('/mine', authRequired, (req, res) => {
  res.json(service.mine(req.user));
});

module.exports = router;
