// user management for the school's admin tier — only inside their own school.
const db = require('../db');
const fs = require('node:fs');
const path = require('node:path');
const ApiError = require('../utils/ApiError');
const gemini = require('../utils/gemini');
const { buildCredentialsPdf } = require('../utils/credentials-pdf');
const config = require('../config');

const PW_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz';
function randomPassword() {
  const bytes = require('node:crypto').randomBytes(8);
  let pw = '';
  for (let i = 0; i < 8; i++) pw += PW_ALPHABET[bytes[i] % PW_ALPHABET.length];
  return pw;
}

function nextLoginId() {
  const max = db.prepare("SELECT COALESCE(MAX(CAST(SUBSTR(member_no, 4) AS INTEGER)), 0) AS n FROM users WHERE member_no LIKE 'SP-%'").get().n;
  return 'SP-' + String(max + 1).padStart(4, '0');
}

function createUser({ name, role, group_id = null, class_id = null }) {
  const bcrypt = require('bcryptjs');
  const password = randomPassword();
  const memberNo = db.nextMemberNo();
  const info = db
    .prepare("INSERT INTO users (name, password_hash, role, member_no, login_id, initial_password, school_id) VALUES (?, ?, ?, ?, ?, ?, 1)")
    .run(name, bcrypt.hashSync(password, 10), role, memberNo, memberNo.toLowerCase(), password);
  if (group_id) db.prepare('UPDATE users SET group_id = ?, class_id = ? WHERE id = ?').run(group_id, class_id, info.lastInsertRowid);
  const result = { id: info.lastInsertRowid, name, role, memberNo, loginId: memberNo.toLowerCase(), password };

  // auto-create a parent account for students
  if (role === 'student') {
    const parentPassword = randomPassword();
    const parentLoginId = memberNo.toLowerCase() + '-p';
    const parentInfo = db
      .prepare("INSERT INTO users (name, password_hash, role, member_no, login_id, initial_password, school_id, child_id) VALUES (?, ?, 'parent', ?, ?, ?, 1, ?)")
      .run('Parent of ' + name, bcrypt.hashSync(parentPassword, 10), db.nextMemberNo(), parentLoginId, parentPassword, result.id);
    result.parent = { id: parentInfo.lastInsertRowid, loginId: parentLoginId, password: parentPassword };
  }

  return result;
}

// the admin uploads photo(s) of a class name sheet; AI reads every full name and
// one account per student is created (random password, login = their SP number)
async function createRoster(admin, { group_id, class_id, images, class_name }) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Admins only');
  if (!Array.isArray(images) || !images.length) throw new ApiError(400, 'Upload at least one photo of the name sheet');
  if (images.length > 4) throw new ApiError(400, 'Up to 4 photos per roster');
  const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(Number(group_id));
  if (!group) throw new ApiError(404, 'Group not found');
  let klass = null;
  if (class_id != null && class_id !== '') {
    klass = db.prepare('SELECT * FROM classes WHERE id = ?').get(Number(class_id));
    if (!klass || klass.group_id !== group.id) throw new ApiError(400, 'That class is not part of this group');
  }

  const out = await gemini.generateJson(
    [
      { text:
        'These are photo(s) of a school class roster — a handwritten or printed list of student full names. ' +
        'Read every single name carefully, in order, top to bottom. Ignore anything that is not a student name ' +
        '(titles, dates, headers, numbers). Return STRICT JSON: {"names": ["full name one", "full name two"]}' },
      ...images.map((img) => {
        const m = /^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/.exec(img || '');
        if (!m) throw new ApiError(400, 'Images must be base64 data URLs (png/jpeg/webp)');
        return { inline_data: { mime_type: m[1], data: m[2] } };
      }),
    ],
    { system: 'You are a precise OCR reader for school rosters. Output only JSON.', maxOutputTokens: 2400 }
  );

  const names = (Array.isArray(out.names) ? out.names : [])
    .map((n) => String(n || '').replace(/\s+/g, ' ').trim())
    .filter((n) => n.length >= 2 && n.length <= 60);
  if (!names.length) throw new ApiError(400, 'No student names could be read from the photos — try clearer photos');

  const created = [];
  const existing = new Set(
    db.prepare("SELECT LOWER(name) AS n FROM users WHERE school_id = ? AND role = 'student'").all(admin.school_id)
      .map((r) => r.n)
  );
  for (const name of names) {
    if (existing.has(name.toLowerCase())) continue; // same-name students are skipped, not duplicated
    const created0 = createUser({ name, role: 'student', group_id: group.id, class_id: klass ? klass.id : null });
    existing.add(name.toLowerCase());
    // include both student and parent credentials
    created.push({ name: created0.name, loginId: created0.loginId, password: created0.password });
    if (created0.parent) created.push({ name: created0.name + ' (parent)', loginId: created0.parent.loginId, password: created0.parent.password });
  }
  if (!created.length) throw new ApiError(409, 'Every name on the sheet already has an account');

  const className = klass ? klass.name : group.name;
  const pdf = await buildCredentialsPdf(
    { title: `${className} — member credentials`, rows: created.map((c) => ({ name: c.name, loginId: c.loginId, password: c.password })) },
    path.resolve(__dirname, '../..', config.ai.uploadsDir)
  );
  const pdfBase64 = fs.readFileSync(pdf.outPath).toString('base64');

  return {
    className,
    groupName: group.name,
    skippedDuplicates: names.length - created.length,
    accounts: created.filter((c) => !c.name.includes('(parent)')).map((c) => ({ name: c.name, userId: c.loginId, password: c.password, parent: true })),
    pdf: 'data:application/pdf;base64,' + pdfBase64,
  };
}

// add one staff member (teacher or admin) by hand
function createStaff(admin, { name, role }) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Admins only');
  if (!['teacher', 'admin'].includes(role)) throw new ApiError(400, 'Role must be teacher or admin');
  if (!name || !String(name).trim()) throw new ApiError(400, 'Give the staff member a full name');
  const created = createUser({ name: String(name).trim(), role });
  return { ...created, message: `${created.name} added — login ${created.loginId} / ${created.password}` };
}

function listUsers(admin) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Admins only');
  return db
    .prepare(
      `SELECT u.id, u.member_no, u.name, u.role, u.created_at,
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
      `SELECT u.id, u.member_no, u.name, u.role,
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

// remove a member entirely: single school, so leaving means the account is deleted
// (their ledger rows stay for the history, the rest cascades via FK)
function kick(admin, userId) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Admins only');
  if (userId === admin.id) throw new ApiError(400, "You can't remove your own admin account");
  const user = db
    .prepare('SELECT id, name, role FROM users WHERE id = ? AND school_id = ?')
    .get(userId, admin.school_id);
  if (!user) throw new ApiError(404, 'User not found in your school');

  db.prepare('DELETE FROM users WHERE id = ?').run(userId);

  return { kicked: user.name, message: `${user.name} was removed from the school — account deleted.` };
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

// parent dashboard: the child's full progression — grades, attempts, points, lessons
function parentChildStats(parent) {
  if (parent.role !== 'parent' || !parent.child_id) throw new ApiError(403, 'Parents only');
  const child = db.prepare('SELECT id, name, member_no, login_id, group_id, class_id FROM users WHERE id = ?').get(parent.child_id);
  if (!child) throw new ApiError(404, 'Child not found');

  const grades = db
    .prepare("SELECT g.score, g.max_score, g.term, c.code, c.title FROM grades g JOIN courses c ON c.id = g.course_id WHERE g.student_id = ? ORDER BY g.created_at DESC")
    .all(child.id);
  const attempts = db
    .prepare("SELECT a.score, a.max_score, a.full_marks, a.created_at, q.title AS quiz_title, q.kind FROM quiz_attempts a JOIN quizzes q ON q.id = a.quiz_id WHERE a.student_id = ? ORDER BY a.created_at DESC LIMIT 20")
    .all(child.id);
  const wallet = db.prepare("SELECT COALESCE(SUM(amount), 0) AS balance FROM point_transactions WHERE user_id = ?").get(child.id);
  const lessons = db
    .prepare("SELECT m.id, m.title FROM ai_materials m JOIN courses c ON c.id = m.course_id WHERE m.is_course = 1 AND c.group_id = ? ORDER BY m.id DESC")
    .all(child.group_id);
  const className = child.class_id ? db.prepare('SELECT name FROM classes WHERE id = ?').get(child.class_id)?.name : null;

  return {
    child: { name: child.name, userId: child.member_no, loginId: child.login_id, className },
    grades: grades.map((g) => ({ ...g, percent: Math.round((g.score / g.max_score) * 100) })),
    attempts: attempts.map((a) => ({ ...a, percent: a.max_score ? Math.round((a.score / a.max_score) * 100) : 0 })),
    points: wallet.balance,
    lessons: lessons.map((l) => ({ id: l.id, title: l.title })),
  };
}

module.exports = { listUsers, lookup, setRole, kick, adjustPoints, createRoster, createStaff, parentChildStats };
