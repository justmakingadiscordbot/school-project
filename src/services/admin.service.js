// user management for the school's admin tier — only inside their own school.
const db = require('../db');
const ApiError = require('../utils/ApiError');

function listUsers(admin) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Admins only');
  return db
    .prepare(
      `SELECT u.id, u.member_no, u.name, u.email, u.role, u.created_at,
              COALESCE((SELECT SUM(amount) FROM point_transactions t WHERE t.user_id = u.id), 0) AS balance,
              (SELECT COUNT(*) FROM gifts g WHERE g.from_id = u.id AND g.status = 'pending')
                + (SELECT COUNT(*) FROM purchases p WHERE p.user_id = u.id AND p.status = 'pending') AS pending_items
         FROM users u WHERE u.school_id = ? ORDER BY u.role, u.name`
    )
    .all(admin.school_id);
}

function setRole(admin, userId, role) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Admins only');
  if (!['admin', 'teacher', 'student'].includes(role)) throw new ApiError(400, 'Invalid role');
  if (userId === admin.id) throw new ApiError(400, "You can't change your own role");
  const info = db.prepare('UPDATE users SET role = ? WHERE id = ? AND school_id = ?').run(role, userId, admin.school_id);
  if (!info.changes) throw new ApiError(404, 'User not found in your school');
  return { userId, newRole: role };
}

function adjustPoints(admin, { user_id, amount, reason }) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Admins only');
  if (!Number.isInteger(amount) || amount === 0) throw new ApiError(400, 'Provide a non-zero integer amount');
  const exists = db.prepare('SELECT id FROM users WHERE id = ? AND school_id = ?').get(user_id, admin.school_id);
  if (!exists) throw new ApiError(404, 'User not found in your school');
  db.prepare('INSERT INTO point_transactions (user_id, amount, type, reason) VALUES (?, ?, ?, ?)')
    .run(user_id, amount, 'admin_adjust', reason || 'Admin adjustment');
  return { userId: user_id, adjustment: amount };
}

module.exports = { listUsers, setRole, adjustPoints };
