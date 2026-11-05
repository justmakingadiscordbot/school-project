// points.routes — wallet (balance + ledger)
const express = require('express');
const service = require('../services/points.service');
const giftsService = require('../services/gifts.service');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/wallet', authRequired, (req, res) => res.json(service.ledger(req.user.id)));

router.get('/teacher/gifts-received', authRequired, requireRole('teacher'), (req, res) => {
  res.json(giftsService.received(req.user.id));
});

module.exports = router;
