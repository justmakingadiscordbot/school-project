// lessons.js — lesson list/detail + the per-lesson study assistant for students.
// Teachers do their material work in the Teacher Zone (teacher.html).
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

  // ---------------- Open lesson ----------------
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
      ${l.summary ? `<div class="review-card"><strong>📘 Summary</strong><p>${l.summary}</p></div>` : ''}
      ${!isTeacher ? aiTutorPanel() : ''}`;
    document.getElementById('back-btn').onclick = () => { view.hidden = true; };
    view.scrollIntoView({ behavior: 'smooth' });

    if (!isTeacher) wireTutor(id);
  }

  const aiTutorPanel = () => `
    <section class="card" style="margin-top:1rem">
      <h2>💬 Ask the study assistant</h2>
      <p class="muted">Stuck on something? Ask anything about this lesson — answers come from the material and your teacher's notes.</p>
      <div class="msg-list" id="tutor-list" style="max-height:40vh"></div>
      <div class="chat-input">
        <input type="text" id="tutor-q" placeholder="e.g. Explain variables like I'm five…" autocomplete="off" />
        <button class="btn btn-primary" id="tutor-send">Ask</button>
      </div>
    </section>`;

  // ---------------- Student assistant chat ----------------
  function wireTutor(lessonId) {
    const listBox = document.getElementById('tutor-list');
    const render = (msgs) => {
      listBox.innerHTML = msgs
        .map(
          (m) => `<div class="msg ${m.role === 'student' ? 'me' : ''}">
        ${m.role === 'ai' ? '<span class="sender">🧑‍🏫 Assistant</span>' : ''}
        ${m.text}
        <span class="time">${m.created_at?.slice(11, 16) ?? ''}</span></div>`
        )
        .join('') || '<p class="muted">Ask your first question below!</p>';
      listBox.scrollTop = listBox.scrollHeight;
    };

    API.get(`/ai/lessons/${lessonId}/tutor`).then(render).catch(console.error);

    const send = async () => {
      const input = document.getElementById('tutor-q');
      const question = input.value.trim();
      if (!question) return;
      input.value = '';
      try {
        const r = await API.post(`/ai/lessons/${lessonId}/tutor`, { question });
        render(await API.get(`/ai/lessons/${lessonId}/tutor`));
      } catch (err) {
        API.toast(err.message, 'err');
      }
    };
    document.getElementById('tutor-send').addEventListener('click', send);
    document.getElementById('tutor-q').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); send(); }
    });
  }

  // ---------------- Publish lesson form (teachers) ----------------
  if (isTeacher) {
    pub.hidden = false;
    const courses = await API.get('/courses');
    document.getElementById('pub-course').innerHTML = courses
      .map((c) => `<option value="${c.id}">${c.code} — ${c.title}</option>`)
      .join('');
    pub.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await API.post('/lessons', {
          course_id: Number(document.getElementById('pub-course').value),
          type: document.getElementById('pub-type').value,
          title: document.getElementById('pub-title').value,
          content: document.getElementById('pub-content').value,
          notes: document.getElementById('pub-notes').value,
        });
        API.toast('Lesson published!', 'gold');
        pub.reset();
        await loadList();
      } catch (err) {
        API.toast(err.message, 'err');
      }
    });
  }

  try { await loadList(); } catch (err) { console.error(err); }
})();
