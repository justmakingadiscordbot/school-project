// wallet.js — balance, ledger, and the student gift request flow.
(async () => {
  const me = API.requireLogin();
  const ledgerBox = document.getElementById('ledger');

  const fmt = (tx) => {
    const amt = `<span class="amt ${tx.amount >= 0 ? 'pos' : 'neg'}">${tx.amount >= 0 ? '+' : ''}${tx.amount}</span>`;
    return `<div class="ledger-row">${amt}<span class="why">${tx.reason || tx.type} · ${tx.created_at?.slice(0, 10)}</span></div>`;
  };

  async function load() {
    const { balance, rows } = await API.get('/points/wallet');
    document.getElementById('balance').textContent = balance;
    ledgerBox.innerHTML = rows.map(fmt).join('') || '<p class="muted">No transactions yet.</p>';
  }

  // Students can gift teachers (with admin-approved proof)
  if (me.role === 'student') {
    document.getElementById('gift-form').hidden = false;
    document.getElementById('gift-history').hidden = false;

    const teachers = (await API.get('/students')).length // placeholder safety
    const contacts = await API.get('/messages/contacts');
    document.getElementById('gift-teacher').innerHTML = contacts
      .filter((c) => c.role === 'teacher')
      .map((t) => `<option value="${t.id}">${t.name}</option>`).join('');

    document.getElementById('gift-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const r = await API.post('/gifts', {
          to_id: Number(document.getElementById('gift-teacher').value),
          amount: Number(document.getElementById('gift-amount').value),
          reason: document.getElementById('gift-reason').value,
          proof: document.getElementById('gift-proof').value,
        });
        alert(r.message);
        await Promise.all([load(), loadGifts()]);
      } catch (err) { alert(err.message); }
    });
    // placeholder unused var guard
    void teachers;

    async function loadGifts() {
      const gifts = await API.get('/gifts/mine');
      document.getElementById('gift-rows').innerHTML = gifts
        .map((g) => `<div class="ledger-row">
          ${g.amount} pts → ${g.to_name}
          <span class="why">${g.status} · ${g.reason} · ${g.created_at?.slice(0, 10)}</span></div>`)
        .join('') || '<p class="muted">No gift requests yet.</p>';
    }
    await loadGifts();
  }

  try { await load(); } catch (err) { console.error(err); }
})();
