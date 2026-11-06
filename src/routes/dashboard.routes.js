// aggregated stats for the dashboard page (a staff view — students get their own dashboard)
const express = require('express');
const service = require('../services/dashboard.service');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/stats', authRequired, requireRole('teacher', 'admin'), (_req, res, next) => {
  try {
    res.json(service.stats());
  } catch (err) {
    next(err);
  }
});

module.exports = router;
