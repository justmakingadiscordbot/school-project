// market.js — browse, buy, live balance; admins manage inventory.
(async () => {
  const me = API.requireLogin();

  async function load() {
    const [items, wallet] = await Promise.all([API.get('/market'), API.get('/points/wallet')]);
    API.countUp(document.getElementById('balance'), wallet.balance);
    const grid = document.getElementById('market-grid');
    grid.innerHTML =
      items
        .map(
          (i, idx) => `<div class="item-card reveal" style="--d:${(idx * 0.06).toFixed(2)}s">
        <span class="item-cat">${i.category} ${i.stock !== -1 ? `· stock ${i.stock}` : '· ∞'}</span>
        <strong>${i.name}</strong>
        <span class="muted">${i.description || ''}</span>
        <span class="item-cost">${i.cost_points} pts</span>
        <button class="btn btn-primary" data-id="${i.id}">Buy</button>
      </div>`
        )
        .join('') || '<p class="muted">The market is empty.</p>';

    grid.querySelectorAll('button[data-id]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        try {
          const r = await API.post('/market/buy', { item_id: Number(btn.dataset.id) });
          if (r.convertedToSalary !== undefined) {
            API.toast(`Converted ${r.convertedToSalary} points to salary. New balance: ${r.balance}`, 'gold');
          } else if (r.instantlyDelivered) {
            API.toast(`Delivered instantly: ${r.purchased}. Balance: ${r.balance}`, 'ok');
          } else {
            API.toast(`Ordered: ${r.purchased} — pick up after admin fulfillment. Balance: ${r.balance}`, 'ok');
          }
          await load();
        } catch (err) {
          API.toast(err.message, 'err');
        }
      })
    );
  }

  if (me.role === 'admin') {
    document.getElementById('item-form').hidden = false;
    document.getElementById('item-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await API.post('/market/items', {
          name: document.getElementById('item-name').value,
          category: document.getElementById('item-category').value,
          audience: document.getElementById('item-audience').value,
          cost_points: Number(document.getElementById('item-cost').value),
          stock: document.getElementById('item-stock').value === '' ? -1 : Number(document.getElementById('item-stock').value),
          description: document.getElementById('item-desc').value,
        });
        API.toast('Item added!', 'ok');
        e.target.reset();
        await load();
      } catch (err) {
        API.toast(err.message, 'err');
      }
    });
  }

  try { await load(); } catch (err) { console.error(err); }
})();
