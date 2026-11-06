// register, login, and current-user logic.
// Accounts are born school-less: after registering, the user either creates a
// school (becoming its admin) or joins one with its code — see schools.service.
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const ApiError = require('../utils/ApiError');
const { requireFields, requireEmail } = require('../utils/validators');
const config = require('../config');

const USER_FIELDS = `
  u.id, u.name, u.email, u.role, u.member_no, u.school_id,
  s.name AS school_name, s.code AS school_code
`;

function signToken(user) {
  return jwt.sign({ id: user.id, name: user.name, role: user.role }, config.jwtSecret, {
    expiresIn: '7d',
  });
}

function withSchool(user) {
  return (
    db
      .prepare(`SELECT ${USER_FIELDS} FROM users u LEFT JOIN schools s ON s.id = u.school_id WHERE u.id = ?`)
      .get(user.id ?? user)
  );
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

  const created = withSchool(info.lastInsertRowid);
  return { user: created, token: signToken(created) };
}

function login({ email, password }) {
  requireFields({ email, password }, ['email', 'password']);
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    throw new ApiError(401, 'Wrong email or password');
  }
  return {
    user: withSchool(user),
    token: signToken(user),
  };
}

function me(userId) {
  const user = withSchool(userId);
  if (!user) throw new ApiError(404, 'User not found');
  return user;
}

module.exports = { register, login, me, signToken };
