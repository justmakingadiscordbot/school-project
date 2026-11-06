// register, login, and current-user logic.
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const ApiError = require('../utils/ApiError');
const { requireFields, requireEmail } = require('../utils/validators');
const config = require('../config');

function signToken(user) {
  return jwt.sign({ id: user.id, name: user.name, role: user.role }, config.jwtSecret, {
    expiresIn: '7d',
  });
}

function register({ name, email, password }) {
  requireFields({ name, email, password }, ['name', 'email', 'password']);
  requireEmail(email);
  if (String(password).length < 6) throw new ApiError(400, 'Password must be at least 6 characters');

  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (exists) throw new ApiError(409, 'An account with that email already exists');

  const info = db
    .prepare("INSERT INTO users (name, email, password_hash, role, member_no) VALUES (?, ?, ?, 'student', ?)")
    .run(name, email, bcrypt.hashSync(password, 10), db.nextMemberNo());

  const created = db.prepare('SELECT id, name, email, role, member_no FROM users WHERE id = ?').get(info.lastInsertRowid);
  return { user: created, token: signToken(created) };
}

function login({ email, password }) {
  requireFields({ email, password }, ['email', 'password']);
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    throw new ApiError(401, 'Wrong email or password');
  }
  return {
    user: { id: user.id, name: user.name, email: user.email, role: user.role, member_no: user.member_no },
    token: signToken(user),
  };
}

function me(userId) {
  const user = db
    .prepare('SELECT id, name, email, role, member_no, created_at FROM users WHERE id = ?')
    .get(userId);
  if (!user) throw new ApiError(404, 'User not found');
  return user;
}

module.exports = { register, login, me };
