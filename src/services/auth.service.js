// login and current-user logic. Accounts are created by the admin (roster sheets
// for students, hand-added staff) — there is no self-registration and no emails.
// Members log in with their ID ("admin", "SP-0004"…) and their password.
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const ApiError = require('../utils/ApiError');
const { requireFields } = require('../utils/validators');
const config = require('../config');

const USER_FIELDS = `
  u.id, u.name, u.role, u.member_no, u.login_id, u.school_id, u.child_id,
  s.name AS school_name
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

function login({ userId, password }) {
  requireFields({ userId, password }, ['userId', 'password']);
  const handle = String(userId).trim().toLowerCase();
  const user = db
    .prepare('SELECT * FROM users WHERE LOWER(login_id) = ? OR LOWER(member_no) = ?')
    .get(handle, handle);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    throw new ApiError(401, 'Wrong ID or password');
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

module.exports = { login, me, signToken };
