// subjects.js — the school's subjects; open one for its lessons.
(async () => {
  const me = API.requireLogin();
  const esc = API.esc;
  const grid = document.getElementById('subjects-grid');
  const empty = document.getElementById('subjects-empty');

  try {
    const subjects = await API.get('/subjects');
    if (!subjects.length) {
      empty.hidden = false;
    } else {
      grid.innerHTML = subjects
        .map(
          (s, i) => `<article class="pack-card reveal" style="--d:${(i * 0.07).toFixed(2)}s" data-id="${s.id}">
          <span class="num">${String(i + 1).padStart(2, '0')}</span>
          <h3>${esc(s.name)}</h3>
          <div class="meta">${esc(me.role === 'student' ? 'teacher: ' + (s.teacher_name || 'unassigned') : s.group_name + ' · teacher: ' + (s.teacher_name || 'unassigned'))}</div>
          <p class="snippet">${s.lessons_count} lesson${s.lessons_count === 1 ? '' : 's'} inside so far.</p>
        </article>`
        )
        .join('');
      grid.querySelectorAll('[data-id]').forEach((el) =>
        el.addEventListener('click', () => {
          location.href = `subject.html#s=${el.dataset.id}`;
        })
      );
    }
  } catch (err) {
    API.toast(err.message, 'err');
  }
})();
