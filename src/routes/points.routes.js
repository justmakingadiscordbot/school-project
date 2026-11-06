// wallet (balance + ledger)
const express = require('express');
const service = require('../services/points.service');
const { authRequired } = require('../middleware/auth');

const router = express.Router();

router.get('/wallet', authRequired, (req, res) => res.json(service.ledger(req.user.id)));

module.exports = router;
