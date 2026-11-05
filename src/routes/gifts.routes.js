// gifts.routes — students request, teachers receive, admins verify
const express = require('express');
const service = require('../services/gifts.service');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();

router.post('/', authRequired, requireRole('student'), (req, res) => {
  res.status(201).json(service.request(req.user, req.body));
});

router.get('/pending', authRequired, requireRole('admin'), (req, res) => {
  res.json(service.pending(req.user));
});

router.post('/:id/review', authRequired, requireRole('admin'), (req, res) => {
  res.status(201).json(service.review(req.user, req.params.id, req.body.decision));
});

router.get('/mine', authRequired, (req, res) => res.json(service.mine(req.user.id)));

module.exports = router;
