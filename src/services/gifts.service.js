// gift requests queued until an admin verifies them.
const db = require('../db');
const ApiError = require('../utils/ApiError');
const { requireFields } = require('../utils/validators');
const points = require('./points.service');

// Student requests a gift — stored pending, NOT transferred yet.
function request(student, { to_id, amount, reason, proof }) {
  requireFields({ to_id, amount, reason, proof }, ['to_id', 'amount', 'reason', 'proof']);
  if (!Number.isInteger(amount) || amount <= 0) throw new ApiError(400, 'Gift amount must be a positive count of points');

  const teacher = db
    .prepare("SELECT id, name FROM users WHERE id = ? AND role = 'teacher' AND school_id = ?")
    .get(to_id, student.school_id);
  if (!teacher) throw new ApiError(404, 'Recipient must be a teacher of your school');

  if (points.balance(student.id) < amount) {
    throw new ApiError(402, `Not enough points — you have ${points.balance(student.id)}`);
  }

  const info = db
    .prepare('INSERT INTO gifts (from_id, to_id, amount, reason, proof) VALUES (?, ?, ?, ?, ?)')
    .run(student.id, to_id, amount, reason, proof);

  return {
    giftId: info.lastInsertRowid,
    status: 'pending',
    message: 'Gift submitted for admin review. Points only transfer after approval (anti-bribery safeguard).',
  };
}

// Admin verification — the ONLY path that moves the points.
function review(admin, giftId, decision) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Only admins review gifts');
  if (!['approved', 'rejected'].includes(decision)) throw new ApiError(400, "Decision must be 'approved' or 'rejected'");

  const apply = db.transaction(() => {
    const gift = db.prepare("SELECT * FROM gifts WHERE id = ? AND status = 'pending'").get(giftId);
    if (!gift) throw new ApiError(404, 'Pending gift not found');
    const senderSchool = db.prepare('SELECT school_id FROM users WHERE id = ?').get(gift.from_id)?.school_id;
    if (senderSchool !== admin.school_id) throw new ApiError(403, 'That gift belongs to another school');

    if (decision === 'approved') {
      // Re-check balance at approval time; sender still owns the points
      if (points.balance(gift.from_id) < gift.amount) {
        throw new ApiError(402, 'The student no longer has enough points to cover this gift');
      }
      points.spend(gift.from_id, gift.amount, 'gift_sent', `Approved gift #${gift.id}: ${gift.reason}`);
      points.creditGift(gift.to_id, gift.amount, gift.id);
    }
    db.prepare("UPDATE gifts SET status = ?, reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ?")
      .run(decision, admin.id, giftId);
    return gift;
  });

  const gift = apply();
  return { giftId, decision, amount: gift.amount, from: gift.from_id, to: gift.to_id };
}

function pending(admin) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Admins only');
  return db
    .prepare(
      `SELECT g.*, uf.name AS from_name, ut.name AS to_name FROM gifts g
         JOIN users uf ON uf.id = g.from_id JOIN users ut ON ut.id = g.to_id
        WHERE g.status = 'pending' AND uf.school_id = ? ORDER BY g.created_at`
    )
    .all(admin.school_id);
}

function mine(userId) {
  return db
    .prepare(
      `SELECT g.*, ut.name AS to_name FROM gifts g JOIN users ut ON ut.id = g.to_id
        WHERE g.from_id = ? ORDER BY g.id DESC LIMIT 20`
    )
    .all(userId);
}

// Teachers: gifts received (approved ones credited automatically via the ledger)
function received(teacherId) {
  return db
    .prepare(
      `SELECT g.amount, g.reason, uf.name AS from_name, g.reviewed_at FROM gifts g
         JOIN users uf ON uf.id = g.from_id
        WHERE g.to_id = ? AND g.status = 'approved' ORDER BY g.reviewed_at DESC LIMIT 20`
    )
    .all(teacherId);
}

module.exports = { request, review, pending, mine, received };
