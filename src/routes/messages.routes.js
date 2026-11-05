// messages.routes — group chats and direct messages (+ admin room management)
const express = require('express');
const service = require('../services/messages.service');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/contacts', authRequired, (req, res) => res.json(service.contacts(req.user.id)));

router.get('/groups', authRequired, (req, res) => res.json(service.listGroups(req.user.id)));

router.post('/groups', authRequired, (req, res) => {
  res.status(201).json(service.createGroup(req.user, req.body));
});

router.get('/groups/:id/messages', authRequired, (req, res) => {
  res.json(service.groupMessages(req.user, req.params.id));
});

router.post('/groups/:id/messages', authRequired, (req, res) => {
  res.status(201).json(service.sendGroup(req.user, req.params.id, req.body.body));
});

router.get('/dm/peers', authRequired, (req, res) => res.json(service.dmPeers(req.user.id)));

router.get('/dm/:peerId/messages', authRequired, (req, res) => {
  res.json(service.dmMessages(req.user, req.params.peerId));
});

router.post('/dm/:peerId/messages', authRequired, (req, res) => {
  res.status(201).json(service.sendDm(req.user, req.params.peerId, req.body.body));
});

// Admin room management (official rooms)
router.get('/admin/rooms', authRequired, requireRole('admin'), (req, res) => {
  res.json(service.allGroups(req.user));
});

router.get('/admin/rooms/:id/members', authRequired, requireRole('admin'), (req, res) => {
  res.json(service.groupMembers(req.user, req.params.id));
});

router.post('/admin/rooms/:id/members', authRequired, requireRole('admin'), (req, res) => {
  res.status(201).json(service.addMembers(req.user, req.params.id, req.body.user_ids));
});

router.delete('/admin/rooms/:id/members/:userId', authRequired, requireRole('admin'), (req, res) => {
  res.json(service.removeMember(req.user, req.params.id, req.params.userId));
});

module.exports = router;
