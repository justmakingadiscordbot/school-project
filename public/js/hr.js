// hr.js — HR desk account directory: search, filter and password resets.
(() => {
  const me = API.requireLogin();
  const esc = API.esc;
  if (!['hr', 'admin'].includes(me.role)) {
    location.href = 'dashboard.html';
    return;
  }

  const tbody = document.querySelector('#hr-accounts tbody');
  const search = document.getElementById('hr-search');
  const roleSel = document.getElementById('hr-role');
  const out = document.getElementById('hr-reset-out');
  let debounce = null;
  let lastPassword = '';

  const when = (value) => {
    if (!value) return '';
    const d = new Date(String(value).replace(' ', 'T') + 'Z');
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  };

  async function loadOverview() {
    try {
      const o = await API.get('/hr/overview');
      API.countUp(document.getElementById('hr-stat-all'), o.accounts);
      API.countUp(document.getElementById('hr-stat-students'), o.students);
      API.countUp(document.getElementById('hr-stat-teachers'), o.teachers);
      API.countUp(document.getElementById('hr-stat-open'), o.openReports);
    } catch (err) {
      API.toast(err.message, 'err');
    }
  }

  async function loadAccounts() {
    const params = new URLSearchParams();
    if (search.value.trim()) params.set('q', search.value.trim());
    if (roleSel.value) params.set('role', roleSel.value);
    try {
      const rows = await API.get(`/hr/accounts${params.toString() ? '?' + params : ''}`);
      if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="hr-empty">No accounts match that search.</td></tr>';
        return;
      }
      tbody.innerHTML = rows
        .map((u) => {
          const place = [u.group_name, u.class_name].filter(Boolean).join(' / ') || (u.child_name ? 'Parent of ' + u.child_name : '—');
          return `<tr>
            <td><strong>${esc(u.name)}</strong><small>${esc(u.member_no || '')}</small></td>
            <td><span class="hr-role ${esc(u.role)}">${esc(u.role)}</span></td>
            <td><code>${esc(u.login_id || '')}</code></td>
            <td>${esc(place)}</td>
            <td>${when(u.created_at)}</td>
            <td><button class="btn btn-ghost btn-sm" type="button" data-reset="${u.id}" data-name="${esc(u.name)}">Reset password</button></td>
          </tr>`;
        })
        .join('');
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="6" class="hr-empty">${esc(err.message)}</td></tr>`;
    }
  }

  search.addEventListener('input', () => {
    clearTimeout(debounce);
    debounce = setTimeout(loadAccounts, 250);
  });
  roleSel.addEventListener('change', loadAccounts);

  tbody.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-reset]');
    if (!btn) return;
    const id = Number(btn.dataset.reset);
    const name = btn.dataset.name;
    if (!confirm(`Issue a new password for ${name}? Their old password stops working immediately.`)) return;
    btn.disabled = true;
    btn.textContent = 'Working…';
    try {
      const r = await API.post(`/hr/accounts/${id}/reset-password`);
      lastPassword = r.password;
      document.getElementById('hr-reset-name').textContent = r.name;
      document.getElementById('hr-reset-login').textContent = r.loginId || '';
      document.getElementById('hr-reset-pw').textContent = r.password;
      out.hidden = false;
      out.scrollIntoView({ behavior: 'smooth', block: 'center' });
      API.toast('New password issued', 'ok');
    } catch (err) {
      API.toast(err.message, 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Reset password';
    }
  });

  document.getElementById('hr-reset-close').addEventListener('click', () => {
    out.hidden = true;
    lastPassword = '';
  });

  document.getElementById('hr-reset-copy').addEventListener('click', async () => {
    if (!lastPassword) return;
    try {
      await navigator.clipboard.writeText(lastPassword);
      API.toast('Password copied', 'ok');
    } catch {
      // clipboard blocked — select the visible value instead
      const range = document.createRange();
      range.selectNodeContents(document.getElementById('hr-reset-pw'));
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      API.toast('Password selected — copy it manually', 'info');
    }
  });

  loadOverview();
  loadAccounts();
})();
