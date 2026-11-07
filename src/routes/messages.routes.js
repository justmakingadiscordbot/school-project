// chat: scoped rooms (custom / group / class) + direct messages.
const express = require('express');
const service = require('../services/messages.service');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();

function wrap(handler, status = 200) {
  return async (req, res, next) => {
    try {
      const data = await handler(req, res);
      res.status(status).json(data);
    } catch (err) {
      next(err);
    }
  };
}

router.get('/contacts', authRequired, wrap((req) => service.contacts(req.user)));
router.get('/groups', authRequired, wrap((req) => service.listRooms(req.user)));
router.post('/groups', authRequired, wrap((req) => service.createRoom(req.user, req.body), 201));
router.get('/groups/:id/messages', authRequired, wrap((req) => service.roomMessages(req.user, Number(req.params.id))));
router.post('/groups/:id/messages', authRequired, wrap((req) => service.sendRoom(req.user, Number(req.params.id), req.body.body)));

router.get('/dm/peers', authRequired, wrap((req) => service.dmPeers(req.user.id)));
router.get('/dm/:peerId/messages', authRequired, wrap((req) => service.dmMessages(req.user, Number(req.params.peerId))));
router.post('/dm/:peerId/messages', authRequired, wrap((req) => service.sendDm(req.user, Number(req.params.peerId), req.body.body)));

const adminOnly = [authRequired, requireRole('admin')];
router.get('/admin/rooms', ...adminOnly, wrap((req) => service.allRooms(req.user)));
router.patch('/admin/rooms/:id', ...adminOnly, wrap((req) => service.renameRoom(req.user, Number(req.params.id), req.body)));
router.get('/admin/rooms/:id/members', ...adminOnly, wrap((req) => service.roomMembers(req.user, Number(req.params.id))));
router.post('/admin/rooms/:id/members', ...adminOnly, wrap((req) => service.addMembers(req.user, Number(req.params.id), req.body.user_ids)));
router.delete('/admin/rooms/:id/members/:userId', ...adminOnly, wrap((req) => service.removeMember(req.user, Number(req.params.id), Number(req.params.userId))));

module.exports = router;
