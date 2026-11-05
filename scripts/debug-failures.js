// debug-failures.js — reproduce the three failing paths directly against the DB layer.
const revoke = (fn) => {
  try {
    const out = fn();
    console.log('OK:', JSON.stringify(out).slice(0, 160));
  } catch (err) {
    console.log('FAIL:', err.message, '\n', err.stack.split('\n').slice(1, 4).join('\n'));
  }
};

const gifts = require('../src/services/gifts.service');
const grades = require('../src/services/grades.service');
const admin = require('../src/services/admin.service');
const db = require('../src/db');

const pendingGift = db.prepare('SELECT * FROM gifts WHERE status = ? LIMIT 1').get('pending');
console.log('pending gift:', pendingGift?.id);

revoke(() => gifts.review({ id: 1, role: 'admin' }, pendingGift?.id ?? 1, 'rejected'));
revoke(() => grades.classAverage(1));
revoke(() => admin.listUsers({ id: 1, role: 'admin' }));
