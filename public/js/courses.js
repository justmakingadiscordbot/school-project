// courses.js — renders the course catalog (with labels for phone cards).
(async () => {
  API.requireLogin();
  try {
    const courses = await API.get('/courses');
    const tbody = document.querySelector('#courses-table tbody');
    tbody.innerHTML = courses
      .map(
        (c) => `<tr>
          <td data-label="Code"><strong>${c.code}</strong></td>
          <td data-label="Title">${c.title}</td>
          <td data-label="Credits">${c.credits}</td>
          <td data-label="Teacher">${c.teacher_name ?? '—'}</td>
          <td data-label="Enrolled">${c.students_count}</td>
        </tr>`
      )
      .join('');
    API.toast(`${courses.length} courses loaded`, 'ok');
  } catch (err) {
    console.error(err);
    API.toast(err.message, 'err');
  }
})();
