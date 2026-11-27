// report-a-problem: writers use /mine + /:id, the HR desk uses /desk.
const express = require('express');
const service = require('../services/reports.service');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();
const deskOnly = [authRequired, requireRole('hr', 'admin')];

router.post('/', authRequired, (req, res, next) => {
  try {
    res.status(201).json(service.create(req.user, req.body));
  } catch (err) {
    next(err);
  }
});

router.get('/mine', authRequired, (req, res) => res.json(service.listMine(req.user)));

router.get('/desk', ...deskOnly, (req, res) => res.json(service.desk(req.user, req.query.view || req.query.tab)));

router.post('/desk/:id/triage', ...deskOnly, (req, res, next) => {
  service.retriage(req.user, Number(req.params.id)).then((r) => res.json(r)).catch(next);
});

router.post('/:id/status', ...deskOnly, (req, res) => {
  res.json(service.setStatus(req.user, Number(req.params.id), req.body.status));
});

router.get('/:id', authRequired, (req, res) => {
  res.json(service.getThread(req.user, Number(req.params.id)));
});

router.post('/:id/reply', authRequired, (req, res) => {
  res.json(service.reply(req.user, Number(req.params.id), req.body.body));
});

module.exports = router;
