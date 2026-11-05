// lessons.routes — browse, publish, follow, learning notes
const express = require('express');
const service = require('../services/lessons.service');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/', authRequired, (req, res) => res.json(service.listForUser(req.user)));

// NOTE: kept above '/:id' so it isn't swallowed by the wildcard
router.get('/follows/mine', authRequired, requireRole('student'), (req, res) => {
  res.json(service.myFollows(req.user.id));
});

router.get('/:id', authRequired, (req, res) => res.json(service.detail(req.params.id)));

router.post('/', authRequired, requireRole('teacher', 'admin'), (req, res) => {
  res.status(201).json(service.publish(req.user, req.body));
});

router.post('/:teacherId/follow', authRequired, requireRole('student'), (req, res) => {
  res.status(201).json(service.follow(req.user.id, req.params.teacherId));
});

router.delete('/:teacherId/follow', authRequired, requireRole('student'), (req, res) => {
  res.json(service.unfollow(req.user.id, req.params.teacherId));
});

router.get('/follows/mine', authRequired, requireRole('student'), (req, res) => {
  res.json(service.myFollows(req.user.id));
});

router.post('/learning-notes', authRequired, requireRole('teacher', 'admin'), (req, res) => {
  res.status(201).json(service.addLearningNote(req.user, req.body));
});

module.exports = router;
