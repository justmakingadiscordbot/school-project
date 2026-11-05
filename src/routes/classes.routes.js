// classes.routes.js — admin class roster endpoints (+ everyone reads their own).
const express = require('express');
const service = require('../services/classes.service');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();

const adminOnly = [authRequired, requireRole('admin')];

router.get('/mine', authRequired, (req, res) => res.json(service.mine(req.user)));

router.post('/', ...adminOnly, (req, res) => res.status(201).json(service.create(req.user, req.body)));

router.get('/', ...adminOnly, (_req, res) => res.json(service.list(req.user)));

router.get('/:id', ...adminOnly, (req, res) => res.json(service.details(req.user, req.params.id)));

router.post('/:id/members', ...adminOnly, (req, res) => {
  res.status(201).json(service.addMembers(req.user, req.params.id, req.body.user_ids));
});

router.delete('/:id/members/:userId', ...adminOnly, (req, res) => {
  res.json(service.removeMember(req.user, req.params.id, req.params.userId));
});

router.patch('/:id', ...adminOnly, (req, res) => res.json(service.rename(req.user, req.params.id, req.body)));

router.delete('/:id', ...adminOnly, (req, res) => res.json(service.remove(req.user, req.params.id)));

module.exports = router;
