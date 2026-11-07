// user management for the school's admin tier — only inside their own school.
const db = require('../db');
const ApiError = require('../utils/ApiError');

function listUsers(admin) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Admins only');
  return db
    .prepare(
      `SELECT u.id, u.member_no, u.name, u.email, u.role, u.created_at,
              COALESCE((SELECT SUM(amount) FROM point_transactions t WHERE t.user_id = u.id), 0) AS balance,
              (SELECT COUNT(*) FROM purchases p WHERE p.user_id = u.id AND p.status = 'pending') AS pending_items
         FROM users u WHERE u.school_id = ? ORDER BY u.role, u.name`
    )
    .all(admin.school_id);
}

// find one member by their signed member number ("SP-0004") or numeric user id
function lookup(admin, memberNo) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Admins only');
  const clean = String(memberNo ?? '').trim().toUpperCase();
  if (!clean) throw new ApiError(400, 'Type a member ID to search');
  const asNumber = /^\d+$/.test(clean) ? Number(clean) : null;
  const user = db
    .prepare(
      `SELECT u.id, u.member_no, u.name, u.email, u.role,
              COALESCE((SELECT SUM(amount) FROM point_transactions t WHERE t.user_id = u.id), 0) AS balance
         FROM users u
        WHERE u.school_id = ? AND (UPPER(u.member_no) = ? OR ? IS NOT NULL AND u.id = ?)`
    )
    .get(admin.school_id, clean, asNumber, asNumber);
  if (!user) throw new ApiError(404, 'No member with that ID in your school');
  return user;
}

function setRole(admin, userId, role) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Admins only');
  if (!['admin', 'teacher', 'student'].includes(role)) throw new ApiError(400, 'Invalid role');
  if (userId === admin.id) throw new ApiError(400, "You can't change your own role");
  const info = db.prepare('UPDATE users SET role = ? WHERE id = ? AND school_id = ?').run(role, userId, admin.school_id);
  if (!info.changes) throw new ApiError(404, 'User not found in your school');
  return { userId, newRole: role };
}

// kick a member out of the school: they keep their account (and points) but lose
// the school, their tree placement, grants and subject assignments
function kick(admin, userId) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Admins only');
  if (userId === admin.id) throw new ApiError(400, "You can't kick yourself out of your own school");
  const user = db
    .prepare('SELECT id, name, role FROM users WHERE id = ? AND school_id = ?')
    .get(userId, admin.school_id);
  if (!user) throw new ApiError(404, 'User not found in your school');

  db.transaction(() => {
    db.prepare('UPDATE users SET school_id = NULL, group_id = NULL, class_id = NULL WHERE id = ?').run(userId);
    db.prepare('DELETE FROM teacher_groups WHERE teacher_id = ?').run(userId);
    db.prepare('UPDATE subjects SET teacher_id = NULL WHERE teacher_id = ? AND school_id = ?').run(userId, admin.school_id);
  })();

  return { kicked: user.name, message: `${user.name} was removed from your school — they'll land on the join page.` };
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

module.exports = { listUsers, lookup, setRole, kick, adjustPoints };
