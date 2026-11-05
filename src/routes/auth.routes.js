// auth.routes — register / login / me
const express = require('express');
const authService = require('../services/auth.service');
const { authRequired } = require('../middleware/auth');

const router = express.Router();

router.post('/register', (req, res) => {
  res.status(201).json(authService.register(req.body));
});

router.post('/login', (req, res) => {
  res.json(authService.login(req.body));
});

router.get('/me', authRequired, (req, res) => {
  res.json(authService.me(req.user.id));
});

module.exports = router;
