// students.js — staff-only directory: school tree placement + per-student learning notes.
(async () => {
  const me = API.requireLogin();
  const esc = API.esc;
  if (!['admin', 'teacher'].includes(me.role)) {
    document.querySelector('.page').innerHTML = '<h1>Staff only</h1><p>Your account does not have access to this page.</p>';
    return;
  }

  try {
    const students = await API.get('/students');
    const tbody = document.querySelector('#students-table tbody');
    tbody.innerHTML = students
      .map(
        (s) => `<tr>
          <td data-label="Id"><code>${s.member_no ?? '-'}</code></td>
          <td data-label="Name">${esc(s.name)}</td>
          <td data-label="Role"><span class="tag ${s.role === 'admin' ? 'blue' : ''}">${esc(s.role)}</span></td>
          <td data-label="User ID"><code>${esc(s.login_id ?? '')}</code>${s.parent_login_id ? `<br><code class="muted">${esc(s.parent_login_id)}</code> <span class="muted" style="font-size:.7rem">(parent)</span>` : ''}</td>
          <td data-label="Password">${s.initial_password ? `<code>${esc(s.initial_password)}</code>` : '<span class="muted">set</span>'}${s.parent_password ? `<br><code class="muted">${esc(s.parent_password)}</code> <span class="muted" style="font-size:.7rem">(parent)</span>` : ''}</td>
          <td data-label="Group">${s.role === 'student' ? (s.group_name ?? '<span class="muted">unassigned</span>') : '<span class="muted">—</span>'}</td>
          <td data-label="Class">${s.role === 'student' ? (s.class_name ?? '<span class="muted">-</span>') : '<span class="muted">—</span>'}</td>
          <td data-label="Joined">${s.created_at?.slice(0, 10) ?? ''}</td>
        </tr>`
      )
      .join('');
  } catch (err) {
    console.error(err);
    API.toast(err.message, 'err');
  }
})();
