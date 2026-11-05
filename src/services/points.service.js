// points.service — the single source of truth for every point balance change.
// All movement goes through grant/spend so the ledger stays complete & auditable.
const db = require('../db');
const ApiError = require('../utils/ApiError');

const balanceOf = db.prepare(
  'SELECT COALESCE(SUM(amount), 0) AS balance FROM point_transactions WHERE user_id = ?'
);

function balance(userId) {
  return balanceOf.get(userId).balance;
}

function grant(userId, amount, type, reason) {
  if (!Number.isInteger(amount) || amount <= 0) throw new ApiError(400, 'Grant amount must be a positive integer');
  db.prepare('INSERT INTO point_transactions (user_id, amount, type, reason) VALUES (?, ?, ?, ?)')
    .run(userId, amount, type, reason);
  return balance(userId);
}

// Atomic spend: refuses to go below zero.
function spend(userId, amount, type, reason) {
  if (!Number.isInteger(amount) || amount <= 0) throw new ApiError(400, 'Spend amount must be a positive integer');
  const tx = db.transaction(() => {
    if (balance(userId) < amount) throw new ApiError(402, `Not enough points — you need ${amount}`);
    return db.prepare('INSERT INTO point_transactions (user_id, amount, type, reason) VALUES (?, ?, ?, ?)')
      .run(userId, -amount, type, reason);
  });
  tx();
  return balance(userId);
}

function ledger(userId, limit = 50) {
  const rows = db
    .prepare('SELECT amount, type, reason, created_at FROM point_transactions WHERE user_id = ? ORDER BY id DESC LIMIT ?')
    .all(userId, limit);
  return { balance: balance(userId), rows };
}

function creditGift(toId, amount, giftId) {
  db.prepare('INSERT INTO point_transactions (user_id, amount, type, reason) VALUES (?, ?, ?, ?)')
    .run(toId, amount, 'gift_received', `Gift #${giftId} approved by admin`);
}

module.exports = { balance, grant, spend, ledger, creditGift };
