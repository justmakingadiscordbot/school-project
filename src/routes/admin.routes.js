// admin.routes — users, roles, point adjustments
const express = require('express');
const service = require('../services/admin.service');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();

const adminOnly = [authRequired, requireRole('admin')];

router.get('/users', ...adminOnly, (req, res) => res.json(service.listUsers(req.user)));

router.post('/users/:id/role', ...adminOnly, (req, res) => {
  res.json(service.setRole(req.user, req.params.id, req.body.role));
});

router.post('/points-adjust', ...adminOnly, (req, res) => {
  res.status(201).json(service.adjustPoints(req.user, req.body));
});

module.exports = router;
