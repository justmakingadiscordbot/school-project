// market.routes — catalog, purchases, inventory admin
const express = require('express');
const service = require('../services/market.service');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/', authRequired, (req, res) => res.json(service.catalog(req.user)));

router.post('/buy', authRequired, (req, res) => {
  res.status(201).json(service.buy(req.user, req.body.item_id, req.body.qty || 1));
});

router.post('/items', authRequired, requireRole('admin'), (req, res) => {
  res.status(201).json(service.createItem(req.user, req.body));
});

router.get('/pending', authRequired, requireRole('admin'), (req, res) => {
  res.json(service.pendingPurchases(req.user));
});

router.post('/purchases/:id/fulfill', authRequired, requireRole('admin'), (req, res) => {
  res.status(201).json(service.fulfill(req.user, req.params.id));
});

module.exports = router;
