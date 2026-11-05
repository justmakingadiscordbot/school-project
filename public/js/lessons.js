// lessons.js — list, detail view, publishing, toast flow.
(async () => {
  const me = API.requireLogin();
  const list = document.getElementById('lesson-list');
  const view = document.getElementById('lesson-view');
  const pub = document.getElementById('publish-form');

  const isTeacher = ['teacher', 'admin'].includes(me.role);

  async function loadList() {
    const lessons = await API.get('/lessons');
    if (!lessons.length) {
      list.innerHTML = '<p class="muted">No lessons published yet.</p>';
      return;
    }
    list.innerHTML = lessons
      .map(
        (l, i) => `<article class="card ann-card reveal" data-id="${l.id}" style="cursor:pointer;--d:${(i * 0.07).toFixed(2)}s">
        <h3>${l.type === 'video' ? '🎬' : '📄'} ${l.title}</h3>
        <p class="muted">${l.course_code} · ${l.course_title} · ${l.teacher_name}</p>
      </article>`
      )
      .join('');
    list.querySelectorAll('[data-id]').forEach((el) =>
      el.addEventListener('click', () => openLesson(el.dataset.id).catch((e) => API.toast(e.message, 'err')))
    );
  }

  async function openLesson(id) {
    view.hidden = false;
    view.innerHTML = '<p class="muted">Loading…</p>';
    const l = await API.get(`/lessons/${id}`);
    const media = l.type === 'video'
      ? `<p>▶ Watch: <a href="${l.content}" target="_blank" rel="noopener">${l.content}</a></p>`
      : `<p style="white-space:pre-wrap">${l.content}</p>`;
    view.innerHTML = `
      <button class="btn btn-ghost btn-sm back-row" id="back-btn">← All lessons</button>
      <h2>${l.title}</h2>
      <p class="muted">${l.course_code} · ${l.teacher_name}</p>
      ${media}
      ${l.notes ? `<p class="muted">Notes: ${l.notes}</p>` : ''}
      ${l.summary ? `<div class="review-card"><strong>🤖 AI summary</strong><p>${l.summary}</p></div>` : ''}
      ${isTeacher ? `<p><a class="btn btn-ghost btn-sm" href="quizzes.html">Add quiz for ${l.course_code} →</a></p>` : ''}`;
    document.getElementById('back-btn').onclick = () => { view.hidden = true; };
    view.scrollIntoView({ behavior: 'smooth' });
  }

  if (isTeacher) {
    pub.hidden = false;
    const courses = await API.get('/courses');
    document.getElementById('pub-course').innerHTML = courses
      .map((c) => `<option value="${c.id}">${c.code} — ${c.title}</option>`)
      .join('');
    pub.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const created = await API.post('/lessons', {
          course_id: Number(document.getElementById('pub-course').value),
          type: document.getElementById('pub-type').value,
          title: document.getElementById('pub-title').value,
          content: document.getElementById('pub-content').value,
          notes: document.getElementById('pub-notes').value,
        });
        API.toast('Lesson published!', 'gold');
        if (created.summary) API.toast(`AI summary: ${created.summary}`, 'info');
        pub.reset();
        await loadList();
      } catch (err) {
        API.toast(err.message, 'err');
      }
    });
  }

  try { await loadList(); } catch (err) { console.error(err); }
})();
