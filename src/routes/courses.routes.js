// courses.routes — course catalog CRUD (create/edit/delete = admin)
const express = require('express');
const service = require('../services/courses.service');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/', authRequired, (_req, res) => res.json(service.list()));

router.get('/:id', authRequired, (req, res) => res.json(service.get(req.params.id)));

router.post('/', authRequired, requireRole('admin'), (req, res) => {
  res.status(201).json(service.create(req.body));
});

router.patch('/:id', authRequired, requireRole('admin'), (req, res) => {
  res.json(service.update(req.params.id, req.body));
});

router.delete('/:id', authRequired, requireRole('admin'), (req, res) => {
  res.json(service.remove(req.params.id));
});

module.exports = router;
