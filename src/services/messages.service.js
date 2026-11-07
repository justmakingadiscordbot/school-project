// chat rooms and direct messages — rooms can belong to a school group or class.
const db = require('../db');
const ApiError = require('../utils/ApiError');
const { requireFields } = require('../utils/validators');

function isMember(guildId, userId) {
  return db.prepare('SELECT 1 FROM chat_members WHERE group_id = ? AND user_id = ?').get(guildId, userId);
}

// the school a room belongs to: scoped rooms hang off a group; custom rooms off their owner
function roomSchool(room) {
  if (room.group_id) {
    return db.prepare('SELECT school_id FROM groups WHERE id = ?').get(room.group_id)?.school_id ?? null;
  }
  return db.prepare('SELECT school_id FROM users WHERE id = ?').get(room.owner_id)?.school_id ?? null;
}

// whether this user may read/post in a room: same school, then member / in the room's group/class
function canUse(room, user) {
  if (user.school_id !== roomSchool(room)) return false; // even admins stay in their school
  if (user.role === 'admin') return true;
  if (isMember(room.id, user.id)) return true;
  if (room.audience === 'group' && room.group_id) {
    if (user.role === 'student') {
      return !!db.prepare('SELECT 1 FROM users WHERE id = ? AND group_id = ?').get(user.id, room.group_id);
    }
    if (user.role === 'teacher') {
      return !!db.prepare('SELECT 1 FROM teacher_groups WHERE teacher_id = ? AND group_id = ?').get(user.id, room.group_id);
    }
  }
  if (room.audience === 'class' && room.class_id) {
    if (user.role === 'student') {
      return !!db.prepare('SELECT 1 FROM users WHERE id = ? AND class_id = ?').get(user.id, room.class_id);
    }
    const klass = db.prepare('SELECT group_id FROM classes WHERE id = ?').get(room.class_id);
    if (user.role === 'teacher' && klass) {
      return !!db.prepare('SELECT 1 FROM teacher_groups WHERE teacher_id = ? AND group_id = ?').get(user.id, klass.group_id);
    }
  }
  return false;
}

// every room is created by the school: admins only (groups/classes also spawn their
// rooms automatically when the admin builds the tree)
function createRoom(user, { name, audience = 'custom', group_id = null, class_id = null, members = [] }) {
  requireFields({ name }, ['name']);
  const custom = String(audience).toLowerCase();

  if (user.role !== 'admin') {
    throw new ApiError(403, 'Chat rooms are made by the school — ask your admin');
  }

  const tx = db.transaction(() => {
    let groupId = null;
    let klassId = null;
    if (user.role === 'admin' && custom !== 'custom') {
      if (custom !== 'group' && custom !== 'class') throw new ApiError(400, "Room scope must be 'custom', 'group' or 'class'");
      groupId = Number(group_id);
      const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId);
      if (!group || group.school_id !== user.school_id) throw new ApiError(404, 'Group not found');
      if (custom === 'class') {
        klassId = Number(class_id);
        const klass = db.prepare('SELECT id FROM classes WHERE id = ? AND group_id = ?').get(klassId, groupId);
        if (!klass) throw new ApiError(400, "That class is not part of this group");
      } else {
        klassId = null;
      }
    }
    const info = db
      .prepare('INSERT INTO chat_groups (name, owner_id, audience, group_id, class_id) VALUES (?, ?, ?, ?, ?)')
      .run(name, user.id, custom, groupId, klassId);

    if (custom === 'custom') {
      const ins = db.prepare('INSERT OR IGNORE INTO chat_members (group_id, user_id) VALUES (?, ?)');
      ins.run(info.lastInsertRowid, user.id);
      const seen = new Set([user.id]);
      for (const id of members) {
        const uid = Number(id);
        const exists = db.prepare('SELECT id FROM users WHERE id = ? AND school_id = ?').get(uid, user.school_id);
        if (exists && !seen.has(uid)) {
          ins.run(info.lastInsertRowid, uid);
          seen.add(uid);
        }
      }
    }
    return info.lastInsertRowid;
  });
  return { roomId: tx(), name };
}

// Rooms visible in the sidebar: your rooms + rooms scoped to your part of the tree
function listRooms(user) {
  const rooms = db
    .prepare(
      `SELECT g.id, g.name, g.audience, g.group_id, g.class_id, u.name AS owner_name,
              (SELECT COUNT(*) FROM chat_members m WHERE m.group_id = g.id) AS member_count,
              (SELECT MAX(created_at) FROM chat_messages mm WHERE mm.group_id = g.id) AS last_time
         FROM chat_groups g JOIN users u ON u.id = g.owner_id
        ORDER BY g.id`
    )
    .all();
  return rooms.filter((room) => canUse(room, user)).map((room) => ({
    ...room,
    scope: roomLabel(room),
  }));
}

function roomLabel(room) {
  if (room.audience === 'group') {
    return db.prepare('SELECT name FROM groups WHERE id = ?').get(room.group_id)?.name || 'group';
  }
  if (room.audience === 'class') {
    return db.prepare('SELECT name FROM classes WHERE id = ?').get(room.class_id)?.name || 'class';
  }
  return 'study group';
}

function roomMessages(user, roomId) {
  const room = db.prepare('SELECT * FROM chat_groups WHERE id = ?').get(roomId);
  if (!room) throw new ApiError(404, 'Room not found');
  if (!canUse(room, user)) throw new ApiError(403, 'This room belongs to another class');
  return db
    .prepare(
      `SELECT m.id, m.body, m.created_at, m.sender_id, u.name AS sender_name, u.role AS sender_role
         FROM chat_messages m JOIN users u ON u.id = m.sender_id
        WHERE m.group_id = ? ORDER BY m.id LIMIT 200`
    )
    .all(roomId);
}

function sendRoom(user, roomId, body) {
  requireFields({ body }, ['body']);
  const room = db.prepare('SELECT * FROM chat_groups WHERE id = ?').get(roomId);
  if (!room) throw new ApiError(404, 'Room not found');
  if (!canUse(room, user)) throw new ApiError(403, 'This room belongs to another class');
  // announcement rooms are staff-only: students read, teachers/admins post
  if (user.role === 'student' && room.audience === 'group') {
    throw new ApiError(403, 'Announcement rooms are read-only for students — only staff can post here');
  }
  const info = db
    .prepare('INSERT INTO chat_messages (group_id, sender_id, body) VALUES (?, ?, ?)')
    .run(roomId, user.id, body);
  return { id: info.lastInsertRowid };
}

// Admin power tool: members of ANY room of their school
function addMembers(admin, roomId, userIds = []) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Only admins add members to rooms');
  const room = db.prepare('SELECT * FROM chat_groups WHERE id = ?').get(roomId);
  if (!room) throw new ApiError(404, 'Room not found');
  const ins = db.prepare('INSERT OR IGNORE INTO chat_members (group_id, user_id) VALUES (?,?)');
  let added = 0;
  for (const uid of Array.isArray(userIds) ? userIds : []) {
    const id = Number(uid);
    if (db.prepare('SELECT id FROM users WHERE id = ? AND school_id = ?').get(id, admin.school_id)) {
      ins.run(room.id, id);
      added++;
    }
  }
  return { added };
}

function removeMember(admin, roomId, userId) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Only admins remove members');
  const info = db.prepare('DELETE FROM chat_members WHERE group_id = ? AND user_id = ?').run(roomId, userId);
  if (!info.changes) throw new ApiError(404, 'Member not found');
  return { removed: info.changes };
}

// Admin: rename any room of their school
function renameRoom(admin, roomId, { name }) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Only admins rename rooms');
  requireFields({ name }, ['name']);
  const clean = String(name).trim();
  const room = db.prepare('SELECT * FROM chat_groups WHERE id = ?').get(roomId);
  if (!room) throw new ApiError(404, 'Room not found');
  const ownerSchool = room.group_id
    ? db.prepare('SELECT school_id FROM groups WHERE id = ?').get(room.group_id)?.school_id
    : db.prepare('SELECT school_id FROM users WHERE id = ?').get(room.owner_id)?.school_id;
  if (ownerSchool !== admin.school_id) throw new ApiError(403, 'That room belongs to another school');
  db.prepare('UPDATE chat_groups SET name = ? WHERE id = ?').run(clean, roomId);
  return { id: roomId, name: clean };
}

// All rooms for the admin manager (with their scope) — their school only
function allRooms(admin) {
  if (admin?.role !== 'admin') throw new ApiError(403, 'Admins only');
  return db
    .prepare(
      `SELECT g.id, g.name, g.audience, u2.name AS owner_name,
              (SELECT COUNT(*) FROM chat_members m WHERE m.group_id = g.id) AS member_count
         FROM chat_groups g LEFT JOIN users u2 ON u2.id = g.owner_id
         LEFT JOIN groups sg ON sg.id = g.group_id
        WHERE (g.audience != 'custom' AND sg.school_id = ?) OR (g.audience = 'custom' AND u2.school_id = ?)
        ORDER BY g.name`
    )
    .all(admin.school_id, admin.school_id)
    .map((room) => ({ ...room, scope: roomLabel(room) }));
}

function roomMembers(admin, roomId) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Admins only');
  return db
    .prepare(
      `SELECT u.id, u.name, u.role, u.email FROM chat_members m JOIN users u ON u.id = m.user_id
        WHERE m.group_id = ? ORDER BY u.role, u.name`
    )
    .all(roomId);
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
    const other = db.prepare('SELECT id FROM users WHERE id = ? AND school_id = ?').get(peerId, user.school_id);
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

// Who the user can talk to — their own school's slice of the tree only
function contacts(user) {
  const me = db.prepare('SELECT group_id, class_id FROM users WHERE id = ?').get(user.id);
  if (user.role === 'admin') {
    return db
      .prepare(`SELECT u.id, u.name, u.role FROM users u WHERE u.id != ? AND u.school_id = ? ORDER BY u.role, u.name`)
      .all(user.id, user.school_id);
  }
  if (user.role === 'teacher') {
    return db
      .prepare(
        `SELECT DISTINCT u.id, u.name, u.role FROM users u
          WHERE u.id != ? AND u.school_id = ?
            AND (u.role = 'teacher'
                 OR (u.role = 'student' AND u.group_id IN
                      (SELECT group_id FROM teacher_groups WHERE teacher_id = ?)))
          ORDER BY u.role, u.name`
      )
      .all(user.id, user.school_id, user.id);
  }
  // students: their own classmates + the teachers of their group (all same school by construction)
  return (me?.group_id
    ? db
        .prepare(
          `SELECT DISTINCT u.id, u.name, u.role FROM users u
            WHERE (u.role = 'teacher' AND u.id IN
                     (SELECT teacher_id FROM teacher_groups WHERE group_id = ?))
               OR (u.role = 'student' AND u.group_id = ? AND u.id != ?)
            ORDER BY u.role, u.name`
        )
        .all(me.group_id, me.group_id, user.id)
    : []).filter(Boolean);
}

module.exports = {
  createRoom, listRooms, roomMessages, sendRoom, renameRoom,
  addMembers, removeMember, allRooms, roomMembers,
  startDm, dmMessages, sendDm, dmPeers, contacts,
};
