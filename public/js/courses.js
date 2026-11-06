// courses.js — course packs (explainer + AI + exam + homework) and the catalog.
(async () => {
  const me = API.requireLogin();
  const isStudent = me.role === 'student';
  const grid = document.getElementById('packs-grid');
  const empty = document.getElementById('packs-empty');

  const fmtDue = (d) => (d ? new Date(d).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
  const isOverdue = (d) => d && new Date(d).getTime() < Date.now();

  const stateOf = (panel) => {
    if (!panel) return '<span class="tag">none</span>';
    if (panel.attempted) return '<span class="state-done">completed</span>';
    if (isOverdue(panel.due_at)) return `<span class="state-due">closed ${fmtDue(panel.due_at)}</span>`;
    return `<span class="tag blue">open til ${fmtDue(panel.due_at)}</span>`;
  };

  try {
    const packs = await API.get('/ai/course-packs');
    if (!packs.length) {
      empty.hidden = false;
    } else {
      grid.innerHTML = packs
        .map(
          (p, i) => `<article class="pack-card reveal" style="--d:${(i * 0.07).toFixed(2)}s" data-id="${p.id}">
          <span class="num">${String(i + 1).padStart(2, '0')}</span>
          <h3>${p.title || p.lesson_title}</h3>
          <div class="meta">${p.course_code} · ${p.course_title} · ${p.lesson_title}</div>
          <p class="snippet">${p.summary || 'Open the course to read the explainer.'}</p>
          <div class="state">
            <span>homework ${stateOf(p.homework)}</span>
            <span>·</span>
            <span>exam ${stateOf(p.exam)}</span>
          </div>
        </article>`
        )
        .join('');
      grid.querySelectorAll('[data-id]').forEach((el) =>
        el.addEventListener('click', () => {
          location.href = `course.html#m=${el.dataset.id}`;
        })
      );
    }
  } catch (err) {
    API.toast(err.message, 'err');
  }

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
  } catch (err) {
    API.toast(err.message, 'err');
  }
})();
