// wallet.js — balance and the full points ledger.
(async () => {
  API.requireLogin();
  const esc = API.esc;
  const ledgerBox = document.getElementById('ledger');

  const fmt = (tx) => {
    const amt = `<span class="amt ${tx.amount >= 0 ? 'pos' : 'neg'}">${tx.amount >= 0 ? '+' : ''}${tx.amount}</span>`;
    return `<div class="ledger-row">${amt}<span class="why">${esc(tx.reason || tx.type)} · ${tx.created_at?.slice(0, 10)}</span></div>`;
  };

  try {
    const { balance, rows } = await API.get('/points/wallet');
    API.countUp(document.getElementById('balance'), balance);
    ledgerBox.innerHTML = rows.map(fmt).join('') || '<p class="muted">No transactions yet.</p>';
  } catch (err) {
    console.error(err);
    API.toast(err.message, 'err');
  }
})();
