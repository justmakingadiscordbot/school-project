// schools: the portal hosts many schools. The account that creates a school
// becomes its admin; everyone else joins with the school's code as a student.
const crypto = require('node:crypto');
const db = require('../db');
const ApiError = require('../utils/ApiError');
const { requireFields } = require('../utils/validators');

// unambiguous alphabet — no 0/O or 1/I confusion when friends read the code aloud
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

function generateCode() {
  const bytes = crypto.randomBytes(6);
  let code = '';
  for (let i = 0; i < 6; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return code;
}

function schoolRow(id) {
  return db
    .prepare(
      `SELECT s.id, s.name, s.code, s.created_at,
              (SELECT COUNT(*) FROM users u WHERE u.school_id = s.id) AS members_count
         FROM schools s WHERE s.id = ?`
    )
    .get(id);
}

// Create a school — the creator becomes its admin.
function create(user, { name }) {
  requireFields({ name }, ['name']);
  const clean = String(name).trim();
  if (clean.length < 2) throw new ApiError(400, 'Give the school a real name (2+ characters)');
  if (user.school_id) throw new ApiError(409, 'You already belong to a school — leave it before creating another');
  if (db.prepare('SELECT id FROM schools WHERE name = ?').get(clean)) {
    throw new ApiError(409, 'A school with this name already exists — pick another name');
  }

  let code = generateCode();
  while (db.prepare('SELECT 1 FROM schools WHERE code = ?').get(code)) code = generateCode();

  const tx = db.transaction(() => {
    const info = db.prepare('INSERT INTO schools (name, code, owner_id) VALUES (?, ?, ?)').run(clean, code, user.id);
    db.prepare("UPDATE users SET school_id = ?, role = 'admin' WHERE id = ?").run(info.lastInsertRowid, user.id);
    return info.lastInsertRowid;
  });
  const schoolId = tx();
  return { school: schoolRow(schoolId), role: 'admin', message: `School "${clean}" created — share the code ${code} so others can join.` };
}

// Join a school with its code — joiners enter as students; the school's admin
// can promote them later on the Admin page.
function join(user, { code }) {
  requireFields({ code }, ['code']);
  if (user.school_id) throw new ApiError(409, 'You already belong to a school');
  const clean = String(code).trim().toUpperCase();
  const school = db.prepare('SELECT id, name, code FROM schools WHERE UPPER(code) = ?').get(clean);
  if (!school) throw new ApiError(404, 'No school with that code — double-check it with your school admin');

  db.prepare("UPDATE users SET school_id = ?, role = 'student' WHERE id = ?").run(school.id, user.id);
  return { school: schoolRow(school.id), role: 'student', message: `Welcome to ${school.name}! You joined as a student.` };
}

// The signed-in user's school (or null while they haven't created/joined one).
function mine(user) {
  return user.school_id ? schoolRow(user.school_id) : null;
}

module.exports = { create, join, mine };
