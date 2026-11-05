// dashboard.routes — aggregated stats for the dashboard page
const express = require('express');
const service = require('../services/dashboard.service');
const { authRequired } = require('../middleware/auth');

const router = express.Router();

router.get('/stats', authRequired, (_req, res) => res.json(service.stats()));

module.exports = router;
