// admin.js — gift review, order fulfillment, users & adjustments (toast-driven).
(async () => {
  const me = API.requireLogin();
  if (me.role !== 'admin') {
    document.querySelector('.page').innerHTML = '<h1>Admin only</h1><p>Your account does not have access to this page.</p>';
    return;
  }

  async function loadGifts() {
    const gifts = await API.get('/gifts/pending');
    document.getElementById('gift-queue').innerHTML = gifts.length
      ? gifts
          .map(
            (g) => `<div class="review-card">
          <strong>${g.from_name}</strong> → <strong>${g.to_name}</strong>: ${g.amount} pts
          <p>Reason: ${g.reason}</p>
          <p class="proof">Proof: ${g.proof}</p>
          <div class="review-actions">
            <button class="btn btn-primary btn-sm" data-g="${g.id}" data-d="approved">✅ Approve transfer</button>
            <button class="btn btn-ghost btn-sm" data-g="${g.id}" data-d="rejected">❌ Reject</button>
          </div></div>`
          )
          .join('')
      : '<p class="muted">Nothing pending.</p>';
    document.querySelectorAll('#gift-queue button').forEach((btn) =>
      btn.addEventListener('click', async () => {
        try {
          const r = await API.post(`/gifts/${btn.dataset.g}/review`, { decision: btn.dataset.d });
          API.toast(`Gift #${r.giftId} ${r.decision}`, r.decision === 'approved' ? 'ok' : 'info');
          await loadGifts();
        } catch (err) {
          API.toast(err.message, 'err');
        }
      })
    );
  }

  async function loadOrders() {
    const orders = await API.get('/market/pending');
    document.getElementById('order-queue').innerHTML = orders.length
      ? orders
          .map(
            (p) => `<div class="review-card">
          <strong>${p.buyer_name}</strong> (${p.buyer_role}) — ${p.qty}× ${p.item_name} — ${p.cost_total} pts · ${p.created_at?.slice(0, 10)}
          <div class="review-actions"><button class="btn btn-primary btn-sm" data-p="${p.id}">✔ Mark fulfilled</button></div>
        </div>`
          )
          .join('')
      : '<p class="muted">Nothing pending.</p>';
    document.querySelectorAll('#order-queue button').forEach((btn) =>
      btn.addEventListener('click', async () => {
        try {
          await API.post(`/market/purchases/${btn.dataset.p}/fulfill`);
          API.toast('Order fulfilled!', 'ok');
          await loadOrders();
        } catch (err) {
          API.toast(err.message, 'err');
        }
      })
    );
  }

  async function loadUsers() {
    const users = await API.get('/admin/users');
    document.getElementById('user-list').innerHTML = users
      .map(
        (u) => `<div class="review-card">
          <strong>${u.name}</strong> <span class="muted">${u.email}</span>
          <p>${u.role} · ${u.balance} pts · pending items: ${u.pending_items}</p>
          <div class="review-actions">
            <select data-role="${u.id}">
              ${['student', 'teacher', 'admin'].map((r) => `<option ${r === u.role ? 'selected' : ''}>${r}</option>`).join('')}
            </select>
            <button class="btn btn-ghost btn-sm" data-save="${u.id}">Save role</button>
          </div></div>`
      )
      .join('');
    document.querySelectorAll('#user-list [data-save]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        const role = document.querySelector(`select[data-role="${btn.dataset.save}"]`).value;
        try {
          await API.post(`/admin/users/${btn.dataset.save}/role`, { role });
          API.toast('Role updated', 'ok');
          await loadUsers();
        } catch (err) {
          API.toast(err.message, 'err');
        }
      })
    );
  }

  document.getElementById('adjust-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await API.post('/admin/points-adjust', {
        user_id: Number(document.getElementById('adj-user').value),
        amount: Number(document.getElementById('adj-amount').value),
        reason: document.getElementById('adj-reason').value,
      });
      API.toast('Points adjusted', 'gold');
      e.target.reset();
      await loadUsers();
    } catch (err) {
      API.toast(err.message, 'err');
    }
  });

  try {
    await Promise.all([loadGifts(), loadOrders(), loadUsers()]);
  } catch (err) {
    console.error(err);
  }
})();
