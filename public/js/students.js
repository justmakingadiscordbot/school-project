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
          <td data-label="Email">${esc(s.email)}</td>
          <td data-label="Group">${s.role === 'student' ? (s.group_name ?? '<span class="muted">unassigned</span>') : '<span class="muted">—</span>'}</td>
          <td data-label="Class">${s.role === 'student' ? (s.class_name ?? '<span class="muted">-</span>') : '<span class="muted">—</span>'}</td>
          <td data-label="Grades">${s.role === 'student' ? (s.grades_count ?? 0) : '<span class="muted">—</span>'}</td>
          <td data-label="Joined">${s.created_at?.slice(0, 10) ?? ''}</td>
        </tr>`
      )
      .join('');
  } catch (err) {
    console.error(err);
    API.toast(err.message, 'err');
  }
})();
