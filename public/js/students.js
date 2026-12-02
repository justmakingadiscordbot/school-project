// students.js — staff-only directory. Admins see every account with its login
// and handout password; teachers see only the students of the groups they
// teach, by name and placement (no logins, no passwords, no staff accounts).
(async () => {
  const me = API.requireLogin();
  const esc = API.esc;
  if (!['admin', 'teacher'].includes(me.role)) {
    document.querySelector('.page').innerHTML = '<h1>Staff only</h1><p>Your account does not have access to this page.</p>';
    return;
  }

  const isAdmin = me.role === 'admin';
  const table = document.getElementById('students-table');
  const headRow = table.querySelector('thead tr');
  const sub = document.querySelector('.page-head p');

  if (!isAdmin) {
    // a teacher has no business with other people's logins: names and placement only
    if (sub) sub.textContent = 'The students in the groups you teach — name, group and class. Logins and passwords stay with the school office.';
    headRow.innerHTML = '<th>Name</th><th>Group</th><th>Class</th>';
  }

  try {
    const students = await API.get('/students');
    const tbody = table.querySelector('tbody');
    if (!students.length) {
      tbody.innerHTML = `<tr><td colspan="${isAdmin ? 8 : 3}" class="muted">${
        isAdmin ? 'No members yet.' : 'No students in your groups yet — ask an admin to place them.'
      }</td></tr>`;
      return;
    }

    tbody.innerHTML = students
      .map((s) => {
        if (!isAdmin) {
          return `<tr>
            <td data-label="Name"><strong>${esc(s.name)}</strong></td>
            <td data-label="Group">${s.group_name ?? '<span class="muted">unassigned</span>'}</td>
            <td data-label="Class">${s.class_name ?? '<span class="muted">—</span>'}</td>
          </tr>`;
        }
        return `<tr>
          <td data-label="Id"><code>${s.member_no ?? '-'}</code></td>
          <td data-label="Name">${esc(s.name)}</td>
          <td data-label="Role"><span class="tag ${s.role === 'admin' ? 'blue' : ''}">${esc(s.role)}</span></td>
          <td data-label="User ID"><code>${esc(s.login_id ?? '')}</code>${s.parent_login_id ? `<br><code class="muted">${esc(s.parent_login_id)}</code> <span class="muted" style="font-size:.7rem">(parent)</span>` : ''}</td>
          <td data-label="Password">${s.initial_password ? `<code>${esc(s.initial_password)}</code>` : '<span class="muted">set</span>'}${s.parent_password ? `<br><code class="muted">${esc(s.parent_password)}</code> <span class="muted" style="font-size:.7rem">(parent)</span>` : ''}</td>
          <td data-label="Group">${s.role === 'student' ? (s.group_name ?? '<span class="muted">unassigned</span>') : '<span class="muted">—</span>'}</td>
          <td data-label="Class">${s.role === 'student' ? (s.class_name ?? '<span class="muted">-</span>') : '<span class="muted">—</span>'}</td>
          <td data-label="Joined">${s.created_at?.slice(0, 10) ?? ''}</td>
        </tr>`;
      })
      .join('');
  } catch (err) {
    console.error(err);
    API.toast(err.message, 'err');
  }
})();
