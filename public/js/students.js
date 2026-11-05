// students.js — staff-only student directory.
(async () => {
  const me = API.requireLogin();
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
          <td>${s.name}</td>
          <td>${s.email}</td>
          <td>${s.course_count}</td>
          <td>${s.created_at?.slice(0, 10) ?? ''}</td>
        </tr>`
      )
      .join('');
  } catch (err) {
    console.error(err);
  }
})();
