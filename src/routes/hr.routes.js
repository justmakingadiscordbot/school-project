// HR desk endpoints: account oversight and password resets.
const express = require('express');
const service = require('../services/hr.service');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();
const deskOnly = [authRequired, requireRole('hr', 'admin')];

router.get('/overview', ...deskOnly, (req, res) => res.json(service.overview(req.user)));

router.get('/accounts', ...deskOnly, (req, res) => {
  res.json(service.accounts(req.user, { q: req.query.q, role: req.query.role }));
});

router.post('/accounts/:id/reset-password', ...deskOnly, (req, res) => {
  res.json(service.resetPassword(req.user, Number(req.params.id)));
});

module.exports = router;
