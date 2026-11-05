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

  // ================= Classes 🏫 =================
  let allUsers = [];

  function memberPickerSelect(el, userIds = []) {
    el.innerHTML = allUsers
      .map((u) => `<option value="${u.id}" ${userIds.includes(u.id) ? 'selected' : ''}>${u.name} (${u.role})</option>`)
      .join('');
  }

  async function loadClasses() {
    const classes = await API.get('/classes');
    const box = document.getElementById('class-list');
    if (classes.length) memberPickerSelect(document.getElementById('class-members'));
    box.innerHTML = classes
      .map(
        (c) => `<div class="review-card">
      <div class="review-actions"><strong>🏫 ${c.name}</strong><span class="muted">${c.member_count} members · by ${c.created_by_name}</span></div>
      <div class="review-actions" style="margin-top:.5rem">
        <button class="btn btn-ghost btn-sm" data-view="${c.id}">👥 Members</button>
        <button class="btn btn-ghost btn-sm" data-del="${c.id}">🗑 Delete</button>
      </div>
      <div id="class-detail-${c.id}"></div>
    </div>`
      )
      .join('') || '<p class="muted">No classes yet.</p>';

    box.querySelectorAll('[data-view]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        const cls = await API.get(`/classes/${btn.dataset.view}`);
        const pickerId = `pick-${btn.dataset.view}`;
        document.getElementById(`class-detail-${btn.dataset.view}`).innerHTML = `
          <div class="review-card">
            <p><strong>Members:</strong> ${cls.members.map((m) => `${m.name} <span class="muted">(${m.role})</span>`).join(', ') || 'none'}</p>
            <select id="${pickerId}" multiple style="min-height:6rem"></select>
            <div class="review-actions" style="margin-top:.4rem">
              <button class="btn btn-primary btn-sm" data-add="${cls.id}">➕ Add selected</button>
            </div>
          </div>`;
        memberPickerSelect(document.getElementById(pickerId));
        document.querySelector(`[data-add="${cls.id}"]`).addEventListener('click', async () => {
          const sel = [...document.getElementById(pickerId).selectedOptions].map((o) => o.value);
          try {
            const r = await API.post(`/classes/${cls.id}/members`, { user_ids: sel });
            API.toast(`${r.added} member(s) added`, 'ok');
            await loadClasses();
          } catch (err) { API.toast(err.message, 'err'); }
        });
      })
    );
    box.querySelectorAll('[data-del]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this class?')) return;
        try {
          await API.del(`/classes/${btn.dataset.del}`);
          API.toast('Class deleted', 'ok');
          await loadClasses();
        } catch (err) { API.toast(err.message, 'err'); }
      })
    );
  }

  document.getElementById('class-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const members = [...document.getElementById('class-members').selectedOptions].map((o) => o.value);
      const r = await API.post('/classes', { name: document.getElementById('class-name').value, members });
      API.toast(`Class "${r.name}" created!`, 'gold');
      e.target.reset();
      await loadClasses();
    } catch (err) { API.toast(err.message, 'err'); }
  });

  // ================= Official chat rooms 💬 =================
  async function loadRooms() {
    const rooms = await API.get('/messages/admin/rooms');
    const box = document.getElementById('room-list');
    if (rooms.length) memberPickerSelect(document.getElementById('room-members'));
    box.innerHTML = rooms
      .map(
        (r) => `<div class="review-card">
      <div class="review-actions"><strong>💬 ${r.name}</strong><span class="muted">${r.member_count} members · owner: ${r.owner_name ?? '-'}</span></div>
      <div class="review-actions" style="margin-top:.5rem">
        <button class="btn btn-ghost btn-sm" data-rview="${r.id}">👥 Members</button>
      </div>
      <div id="room-detail-${r.id}"></div>
    </div>`
      )
      .join('') || '<p class="muted">No rooms yet.</p>';

    box.querySelectorAll('[data-rview]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        const rid = btn.dataset.rview;
        const members = await API.get(`/messages/admin/rooms/${rid}/members`);
        const pickerId = `rpick-${rid}`;
        document.getElementById(`room-detail-${rid}`).innerHTML = `
          <div class="review-card">
            <p><strong>Members:</strong> ${members.map((m) => `${m.name} <span class="muted">(${m.role})</span>`).join(', ') || 'none'}</p>
            <p class="muted">✘ click a name to remove · then ➕ adds new ones</p>
            <div class="review-actions">${members
              .map((m) => `<button class="btn btn-danger btn-sm" data-rm="${rid}-${m.id}">✘ ${m.name}</button>`)
              .join('')}</div>
            <select id="${pickerId}" multiple style="min-height:6rem"></select>
            <div class="review-actions" style="margin-top:.4rem">
              <button class="btn btn-primary btn-sm" data-radd="${rid}">➕ Add selected</button>
            </div>
          </div>`;
        memberPickerSelect(document.getElementById(pickerId));
        document.querySelector(`[data-radd="${rid}"]`).addEventListener('click', async () => {
          const sel = [...document.getElementById(pickerId).selectedOptions].map((o) => o.value);
          try {
            const r = await API.post(`/messages/admin/rooms/${rid}/members`, { user_ids: sel });
            API.toast(`${r.added} member(s) added to room`, 'ok');
            await loadRooms();
          } catch (err) { API.toast(err.message, 'err'); }
        });
        box.querySelectorAll(`[data-rm^="${rid}-"]`).forEach((rm) =>
          rm.addEventListener('click', async () => {
            const [, uid] = rm.dataset.rm.split('-');
            try {
              await API.del(`/messages/admin/rooms/${rid}/members/${uid}`);
              API.toast('Member removed', 'ok');
              await loadRooms();
            } catch (err) { API.toast(err.message, 'err'); }
          })
        );
      })
    );
  }

  document.getElementById('room-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const members = [...document.getElementById('room-members').selectedOptions].map((o) => o.value);
      const r = await API.post('/messages/groups', { name: document.getElementById('room-name').value, members });
      API.toast(`Room "${r.name}" created!`, 'gold');
      e.target.reset();
      await loadRooms();
    } catch (err) { API.toast(err.message, 'err'); }
  });

  try {
    allUsers = await API.get('/admin/users');
    await Promise.all([loadGifts(), loadOrders(), loadUsers(), loadClasses(), loadRooms()]);
  } catch (err) {
    console.error(err);
  }
})();
