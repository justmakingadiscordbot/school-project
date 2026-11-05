// messages.service — in-app group chats and direct messages between friends.
const db = require('../db');
const ApiError = require('../utils/ApiError');
const { requireFields } = require('../utils/validators');

function isMember(groupId, userId) {
  return db.prepare('SELECT 1 FROM chat_members WHERE group_id = ? AND user_id = ?').get(groupId, userId);
}

function createGroup(user, { name, members = [] }) {
  if (!['student', 'admin'].includes(user.role)) {
    throw new ApiError(403, 'Only students create study groups — admins create official rooms');
  }
  requireFields({ name }, ['name']);
  const tx = db.transaction(() => {
    const info = db.prepare('INSERT INTO chat_groups (name, owner_id) VALUES (?, ?)').run(name, user.id);
    const seen = new Set([user.id]);
    const ins = db.prepare('INSERT OR IGNORE INTO chat_members (group_id, user_id) VALUES (?, ?)');
    ins.run(info.lastInsertRowid, user.id);
    for (const id of members) {
      const uid = Number(id);
      const exists = db.prepare('SELECT id FROM users WHERE id = ?').get(uid);
      if (exists && !seen.has(uid)) {
        ins.run(info.lastInsertRowid, uid);
        seen.add(uid);
      }
    }
    return info.lastInsertRowid;
  });
  return { groupId: tx(), name };
}

// Admin power tool: add members to ANY room (official chat rooms)
function addMembers(admin, groupId, userIds = []) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Only admins add members to rooms');
  const group = db.prepare('SELECT * FROM chat_groups WHERE id = ?').get(groupId);
  if (!group) throw new ApiError(404, 'Room not found');
  const ins = db.prepare('INSERT OR IGNORE INTO chat_members (group_id, user_id) VALUES (?,?)');
  let added = 0;
  for (const uid of Array.isArray(userIds) ? userIds : []) {
    const id = Number(uid);
    if (db.prepare('SELECT id FROM users WHERE id = ?').get(id)) {
      ins.run(group.id, id);
      added++;
    }
  }
  return { added };
}

function removeMember(admin, groupId, userId) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Only admins remove members');
  const group = db.prepare('SELECT * FROM chat_groups WHERE id = ?').get(groupId);
  if (!group) throw new ApiError(404, 'Room not found');
  const info = db.prepare('DELETE FROM chat_members WHERE group_id = ? AND user_id = ?').run(groupId, userId);
  if (!info.changes) throw new ApiError(404, 'Member not found');
  return { removed: info.changes };
}

// All rooms (for the admin manager)
function allGroups(admin) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Admins only');
  return db
    .prepare(
      `SELECT g.id, g.name, g.owner_id, u2.name AS owner_name,
              (SELECT COUNT(*) FROM chat_members m WHERE m.group_id = g.id) AS member_count
         FROM chat_groups g LEFT JOIN users u2 ON u2.id = g.owner_id
        ORDER BY g.name`
    )
    .all();
}

function groupMembers(admin, groupId) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Admins only');
  return db
    .prepare(
      `SELECT u.id, u.name, u.role, u.email FROM chat_members m JOIN users u ON u.id = m.user_id
        WHERE m.group_id = ? ORDER BY u.role, u.name`
    )
    .all(groupId);
}

function listGroups(userId) {
  return db
    .prepare(
      `SELECT g.id, g.name, u.name AS owner_name,
              (SELECT COUNT(*) FROM chat_members m WHERE m.group_id = g.id) AS member_count
         FROM chat_groups g JOIN users u ON u.id = g.owner_id
        WHERE g.id IN (SELECT group_id FROM chat_members WHERE user_id = ?) ORDER BY g.name`
    )
    .all(userId);
}

function groupMessages(user, groupId) {
  if (!isMember(groupId, user.id)) throw new ApiError(403, 'Join the group to read its messages');
  return db
    .prepare(
      `SELECT m.id, m.body, m.created_at, m.sender_id, u.name AS sender_name
         FROM chat_messages m JOIN users u ON u.id = m.sender_id
        WHERE m.group_id = ? ORDER BY m.id LIMIT 200`
    )
    .all(groupId);
}

function sendGroup(user, groupId, body) {
  requireFields({ body }, ['body']);
  if (!isMember(groupId, user.id)) throw new ApiError(403, 'Join the group before posting');
  const info = db
    .prepare('INSERT INTO chat_messages (group_id, sender_id, body) VALUES (?, ?, ?)')
    .run(groupId, user.id, body);
  return { id: info.lastInsertRowid };
}

// Direct messages — any logged-in user can DM
function startDm(user, otherId) {
  const other = db.prepare('SELECT id, name FROM users WHERE id = ?').get(otherId);
  if (!other) throw new ApiError(404, 'User not found');
  if (other.id === user.id) throw new ApiError(400, 'You cannot DM yourself');
  return { peer: other };
}

function dmMessages(user, peerId) {
  return db
    .prepare(
      `SELECT m.id, m.body, m.created_at, m.sender_id,
              CASE WHEN m.sender_id = ? THEN 'me' ELSE 'them' END AS direction,
              u.name AS sender_name
         FROM chat_messages m JOIN users u ON u.id = m.sender_id
        WHERE (m.recipient_id = ? AND m.sender_id = ?) OR (m.recipient_id = ? AND m.sender_id = ?)
        ORDER BY m.id LIMIT 200`
    )
    .all(user.id, user.id, peerId, peerId, user.id);
}

function sendDm(user, peerId, body) {
  requireFields({ body }, ['body']);
  const start = db.transaction(() => {
    const other = db.prepare('SELECT id FROM users WHERE id = ?').get(peerId);
    if (!other) throw new ApiError(404, 'User not found');
    const info = db
      .prepare('INSERT INTO chat_messages (sender_id, recipient_id, body) VALUES (?, ?, ?)')
      .run(user.id, peerId, body);
    return info.lastInsertRowid;
  });
  return { id: start() };
}

// Who has the user been talking to (for the sidebar)
function dmPeers(userId) {
  return db
    .prepare(
      `SELECT u.id AS peer_id, u.name AS peer_name, MAX(m.created_at) AS last_time
         FROM chat_messages m
         JOIN users u ON u.id = (CASE WHEN m.sender_id = ? THEN m.recipient_id ELSE m.sender_id END)
        WHERE m.recipient_id = ? OR m.sender_id = ?
        GROUP BY u.id ORDER BY last_time DESC`
    )
    .all(userId, userId, userId);
}

// People a student can invite: classmates in shared courses + followed teachers
function contacts(userId) {
  return db
    .prepare(
      `SELECT DISTINCT u.id, u.name, u.role FROM users u
        WHERE u.id != ?
          AND (u.role = 'teacher'
               OR u.id IN (SELECT e2.student_id FROM enrollments e1
                             JOIN enrollments e2 ON e2.course_id = e1.course_id
                            WHERE e1.student_id = ?))
        ORDER BY u.role, u.name`
    )
    .all(userId, userId);
}

module.exports = {
  createGroup, addMembers, removeMember, allGroups, groupMembers,
  listGroups, groupMessages, sendGroup, startDm, dmMessages, sendDm, dmPeers, contacts,
};
