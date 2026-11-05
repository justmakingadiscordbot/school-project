// announcements.routes — public read, staff-only post/delete
const express = require('express');
const service = require('../services/announcements.service');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/', authRequired, (_req, res) => res.json(service.list()));

router.post('/', authRequired, requireRole('admin', 'teacher'), (req, res) => {
  res.status(201).json(service.create(req.user.id, req.body));
});

router.delete('/:id', authRequired, requireRole('admin'), (req, res) => {
  res.json(service.remove(req.params.id));
});

module.exports = router;
