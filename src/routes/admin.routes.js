// users, roles, point adjustments
const express = require('express');
const service = require('../services/admin.service');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();

const adminOnly = [authRequired, requireRole('admin')];

router.get('/users', ...adminOnly, (req, res) => res.json(service.listUsers(req.user)));

router.get('/users/lookup/:member', ...adminOnly, (req, res) => res.json(service.lookup(req.user, req.params.member)));

router.post('/users/:id/role', ...adminOnly, (req, res) => {
  res.json(service.setRole(req.user, req.params.id, req.body.role));
});

router.post('/users/:id/kick', ...adminOnly, (req, res) => {
  res.json(service.kick(req.user, Number(req.params.id)));
});

// class roster sheet photos -> AI reads the names -> one account per student + credentials PDF
router.post('/roster', ...adminOnly, (req, res, next) => {
  service.createRoster(req.user, req.body).then((r) => res.status(201).json(r)).catch(next);
});

// add a staff member (teacher/admin) by hand
router.post('/staff', ...adminOnly, (req, res, next) => {
  res.status(201).json(service.createStaff(req.user, req.body));
});

router.post('/points-adjust', ...adminOnly, (req, res) => {
  res.status(201).json(service.adjustPoints(req.user, req.body));
});


// parent dashboard: the child's full stats and progression
router.get('/parent/child', authRequired, (req, res, next) => {
  if (req.user.role !== 'parent') return res.status(403).json({ error: 'Parents only' });
  try {
    res.json(service.parentChildStats(req.user));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
