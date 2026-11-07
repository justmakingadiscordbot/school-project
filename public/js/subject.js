// subject.js — one subject and its lessons, with each student's completion state.
// A lesson counts as completed once the student solved both its homework and its exam.
(async () => {
  API.requireLogin();
  const esc = API.esc;
  const me = API.user();
  const isStudent = me.role === 'student';

  const params = new URLSearchParams(location.hash.replace(/^#/, ''));
  const subjectId = Number(params.get('s'));
  const grid = document.getElementById('lessons-grid');
  const empty = document.getElementById('lessons-empty');

  if (!subjectId) {
    document.getElementById('s-title').textContent = 'Subject';
    empty.hidden = false;
    empty.textContent = 'Open a subject from the Subjects page.';
    return;
  }

  const fmtDue = (d) => (d ? new Date(d).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
  const isOverdue = (d) => d && new Date(d).getTime() < Date.now();
  const stateOf = (panel) => {
    if (!panel) return '<span class="tag">none</span>';
    if (panel.attempted) return '<span class="state-done">solved</span>';
    if (isOverdue(panel.due_at)) return `<span class="state-due">closed ${fmtDue(panel.due_at)}</span>`;
    return `<span class="tag blue">open til ${fmtDue(panel.due_at)}</span>`;
  };

  let packs = [];
  try {
    packs = await API.get('/ai/course-packs');
  } catch (err) {
    API.toast(err.message, 'err');
    return;
  }

  const lessons = packs.filter((p) => p.subject_id === subjectId);
  // the subject card's name comes from any lesson of it; fall back to a lookup
  let name = lessons[0]?.subject_name || '';
  if (!name) {
    try {
      const subjects = await API.get('/subjects');
      name = subjects.find((s) => s.id === subjectId)?.name || 'Subject';
    } catch { name = 'Subject'; }
  }
  document.getElementById('s-title').textContent = name;
  document.getElementById('s-meta').textContent =
    `${lessons.length} lesson${lessons.length === 1 ? '' : 's'}${lessons[0] ? ` · teacher: ${lessons[0].teacher_name}` : ''}`;

  if (!lessons.length) {
    empty.hidden = false;
    return;
  }

  grid.innerHTML = lessons
    .map((p, i) => {
      const solvedHw = p.homework?.attempted;
      const solvedEx = p.exam?.attempted;
      const progress = isStudent
        ? `<div class="state">
            <span>homework ${stateOf(p.homework)}</span><span>·</span>
            <span>exam ${stateOf(p.exam)}</span>
          </div>`
        : '';
      const done = isStudent && p.completed ? '<span class="badge-pass">completed</span>' : '';
      return `<article class="pack-card reveal" style="--d:${(i * 0.07).toFixed(2)}s;${done ? 'padding-top:2.4rem;' : ''}" data-id="${p.id}">
        <span class="num">${String(i + 1).padStart(2, '0')}</span>
        ${done ? `<span class="badge-pass" style="position:absolute;top:.55rem;left:.9rem">completed</span>` : ''}
        <h3>${esc(p.title)}</h3>
        <p class="snippet">${esc(p.summary || 'Open the lesson to read the explainer.')}</p>
        ${progress}
      </article>`;
    })
    .join('');

  grid.querySelectorAll('[data-id]').forEach((el) =>
    el.addEventListener('click', () => {
      location.href = `course.html#m=${el.dataset.id}`;
    })
  );
})();
