// courses.js — renders the course catalog.
(async () => {
  API.requireLogin();
  try {
    const courses = await API.get('/courses');
    const tbody = document.querySelector('#courses-table tbody');
    tbody.innerHTML = courses
      .map(
        (c) => `<tr>
          <td><strong>${c.code}</strong></td>
          <td>${c.title}</td>
          <td>${c.credits}</td>
          <td>${c.teacher_name ?? '—'}</td>
          <td>${c.students_count}</td>
        </tr>`
      )
      .join('');
  } catch (err) {
    console.error(err);
  }
})();
