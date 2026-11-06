// marketplace items and purchases.
const db = require('../db');
const ApiError = require('../utils/ApiError');
const { requireFields } = require('../utils/validators');
const points = require('./points.service');

function catalog(user) {
  return db
    .prepare(
      `SELECT * FROM market_items
        WHERE active = 1 AND school_id = ? AND (audience = 'student' OR (? = 'teacher' AND audience = 'teacher'))
        ORDER BY cost_points`
    )
    .all(user.school_id, user.role);
}

function buy(user, itemId, qty = 1) {
  if (!Number.isInteger(qty) || qty < 1) throw new ApiError(400, 'Quantity must be at least 1');
  const item = db
    .prepare("SELECT * FROM market_items WHERE id = ? AND active = 1 AND school_id = ? AND audience = ?")
    .get(itemId, user.school_id, user.role === 'teacher' ? 'teacher' : 'student');
  if (!item) throw new ApiError(404, 'Item not available for your account tier');

  if (item.stock !== -1) {
    if (item.stock < qty) throw new ApiError(409, `Only ${item.stock} left in stock`);
  }

  const costTotal = item.cost_points * qty;
  if (item.audience === 'teacher' && item.category === 'salary') {
    // Salary cash-out: convert points into the monthly payout
    const newBalance = points.spend(user.id, costTotal, 'salary_cashout', `Salary conversion: ${qty}x ${item.name}`);
    return { purchased: item.name, instantlyDelivered: false, convertedToSalary: costTotal, balance: newBalance };
  }

  const newBalance = points.spend(user.id, costTotal, 'purchase', `${qty}x ${item.name} (market item #${item.id})`);

  const stockDec = db.transaction(() => {
    if (item.stock !== -1) {
      db.prepare('UPDATE market_items SET stock = stock - ? WHERE id = ?').run(qty, item.id);
    }
    const instant = item.category === 'digital';
    db.prepare('INSERT INTO purchases (item_id, user_id, qty, cost_total, status) VALUES (?, ?, ?, ?, ?)')
      .run(item.id, user.id, qty, costTotal, instant ? 'fulfilled' : 'pending');
  });
  stockDec();

  return {
    purchased: item.name,
    qty,
    cost: costTotal,
    instantlyDelivered: item.category === 'digital',
    balance: newBalance,
  };
}

function createItem(admin, { name, category, audience, cost_points, stock = -1, description = '' }) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Only admins manage inventory');
  requireFields({ name, category, audience, cost_points }, ['name', 'category', 'audience', 'cost_points']);
  if (!['snack', 'supply', 'digital', 'salary'].includes(category)) throw new ApiError(400, 'Invalid category');
  if (!['student', 'teacher'].includes(audience)) throw new ApiError(400, 'Audience must be student or teacher');
  if (!admin.school_id) throw new ApiError(400, 'Create or join a school first');
  const info = db
    .prepare('INSERT INTO market_items (school_id, name, category, audience, cost_points, stock, description) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(admin.school_id, name, category, audience, cost_points, stock, description);
  return db.prepare('SELECT * FROM market_items WHERE id = ?').get(info.lastInsertRowid);
}

// Admin: fulfillment queue for physical redemptions & salary requests (their school only)
function pendingPurchases(admin) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Admins only');
  return db
    .prepare(
      `SELECT p.*, i.name AS item_name, i.category, i.audience, u.name AS buyer_name, u.role AS buyer_role
         FROM purchases p JOIN market_items i ON i.id = p.item_id JOIN users u ON u.id = p.user_id
        WHERE p.status = 'pending' AND i.school_id = ? ORDER BY p.created_at`
    )
    .all(admin.school_id);
}

function fulfill(admin, purchaseId) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Admins only');
  const owns = db
    .prepare('SELECT 1 FROM purchases p JOIN market_items i ON i.id = p.item_id WHERE p.id = ? AND i.school_id = ?')
    .get(purchaseId, admin.school_id);
  if (!owns) throw new ApiError(404, 'Pending purchase not found');
  const info = db.prepare("UPDATE purchases SET status = 'fulfilled' WHERE id = ? AND status = 'pending'").run(purchaseId);
  if (!info.changes) throw new ApiError(404, 'Pending purchase not found');
  return { fulfilled: purchaseId };
}

module.exports = { catalog, buy, createItem, pendingPurchases, fulfill };
