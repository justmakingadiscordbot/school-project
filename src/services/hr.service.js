// HR desk: account oversight + school-level numbers. The HR tier answers to the
// admin but can see every account and reset its password; it never touches
// points, grades or teaching material.
const db = require('../db');
const ApiError = require('../utils/ApiError');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');

const DESK_ROLES = ['hr', 'admin'];
const PW_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz';

function randomPassword() {
  const bytes = crypto.randomBytes(8);
  let pw = '';
  for (let i = 0; i < 8; i++) pw += PW_ALPHABET[bytes[i] % PW_ALPHABET.length];
  return pw;
}

function assertDesk(user) {
  if (!DESK_ROLES.includes(user.role)) throw new ApiError(403, 'Only the HR desk can do this');
}

function count(sql, ...params) {
  return db.prepare(sql).get(...params).n;
}

function overview(user) {
  assertDesk(user);
  // include unassigned legacy accounts — they belong to this school until moved
  const schoolSql = user.school_id ? '(school_id = ? OR school_id IS NULL)' : '1 = 1';
  const p = user.school_id ? [user.school_id] : [];
  const reportSql = user.school_id ? '(school_id = ? OR school_id IS NULL)' : '1 = 1';
  const byRole = (role) => count(`SELECT COUNT(*) AS n FROM users WHERE role = ? AND ${schoolSql}`, role, ...p);

  return {
    accounts: count(`SELECT COUNT(*) AS n FROM users WHERE ${schoolSql}`, ...p),
    students: byRole('student'),
    teachers: byRole('teacher'),
    admins: byRole('admin'),
    parents: byRole('parent'),
    hr: byRole('hr'),
    openReports: count(`SELECT COUNT(*) AS n FROM reports WHERE status != 'resolved' AND ${reportSql}`, ...p),
    criticalReports: count(
      `SELECT COUNT(*) AS n FROM reports WHERE status != 'resolved' AND severity >= 4 AND ${reportSql}`,
      ...p
    ),
    aiPending: count(`SELECT COUNT(*) AS n FROM reports WHERE ai_status = 'pending' AND ${reportSql}`, ...p),
  };
}

function accounts(user, { q = '', role = '' } = {}) {
  assertDesk(user);
  const where = [];
  const params = [];
  if (user.school_id) {
    where.push('(u.school_id = ? OR u.school_id IS NULL)');
    params.push(user.school_id);
  }
  if (['student', 'teacher', 'admin', 'parent', 'hr'].includes(role)) {
    where.push('u.role = ?');
    params.push(role);
  }
  const term = String(q || '').trim().toLowerCase();
  if (term) {
    where.push('(LOWER(u.name) LIKE ? OR LOWER(u.login_id) LIKE ? OR LOWER(u.member_no) LIKE ?)');
    const like = `%${term}%`;
    params.push(like, like, like);
  }

  const rows = db
    .prepare(
      `SELECT u.id, u.name, u.role, u.member_no, u.login_id, u.created_at,
              g.name AS group_name, cl.name AS class_name,
              child.name AS child_name
         FROM users u
         LEFT JOIN groups  g  ON g.id  = u.group_id
         LEFT JOIN classes cl ON cl.id = u.class_id
         LEFT JOIN users   child ON child.id = u.child_id
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
        ORDER BY u.role, u.name
        LIMIT 500`
    )
    .all(...params);
  return rows;
}

// Accounts are created with random passwords; HR can issue a fresh one when a
// member is locked out. The new password is returned once, to hand over.
function resetPassword(user, id) {
  assertDesk(user);
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(id));
  if (!target) throw new ApiError(404, 'Account not found');
  if (user.school_id && target.school_id && target.school_id !== user.school_id) {
    throw new ApiError(403, 'That account belongs to another school');
  }
  if (target.role === 'admin' && user.role !== 'admin') {
    throw new ApiError(403, 'Only an admin can reset another admin account');
  }

  const password = randomPassword();
  db.prepare('UPDATE users SET password_hash = ?, initial_password = ? WHERE id = ?').run(
    bcrypt.hashSync(password, 10),
    password,
    target.id
  );
  return { id: target.id, name: target.name, loginId: target.login_id, password };
}

module.exports = { overview, accounts, resetPassword };
