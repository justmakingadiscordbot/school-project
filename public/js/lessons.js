// lessons.js — lesson list/detail + the Gemini pipeline:
//   teacher: upload curriculum photos → AI analyze → review questions → publish quiz → PDF explainer
//   student: open lesson → chat with the AI tutor (uses lesson + teacher notes as context)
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
      ${isTeacher ? aiTeacherPanel(l) : aiTutorPanel()}`;
    document.getElementById('back-btn').onclick = () => { view.hidden = true; };
    view.scrollIntoView({ behavior: 'smooth' });

    if (isTeacher) wireTeacherPanel(l);
    else wireTutor(id);
  }

  const aiTeacherPanel = (l) => `
    <section class="card" style="margin-top:1rem">
      <h2>📚 Material tools</h2>
      <p class="muted">Take photos of your teaching material — it reads them, drafts questions for you to review, and can write a full PDF explainer.</p>
      <label class="btn btn-ghost" style="display:inline-flex;margin:.4rem 0">📷 Choose photos
        <input id="ai-images" type="file" accept="image/*" multiple hidden />
      </label>
      <span class="muted" id="ai-count">0 selected</span>
      <button class="btn btn-primary" id="ai-analyze">📷 Analyze photos</button>
      <div id="ai-result"></div>
    </section>`;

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

  // ---------------- Teacher AI panel ----------------
  function wireTeacherPanel(lesson) {
    let files = [];
    const input = document.getElementById('ai-images');
    const count = document.getElementById('ai-count');
    input?.addEventListener('change', () => {
      files = [...input.files];
      count.textContent = `${files.length} selected`;
    });

    document.getElementById('ai-analyze')?.addEventListener('click', async () => {
      if (!files.length) return API.toast('Pick curriculum photos first', 'err');
      const btn = document.getElementById('ai-analyze');
      btn.disabled = true;
      API.toast('Reading your photos…', 'info');
      try {
        const images = await Promise.all(files.map(fileToDataUrl));
        const r = await API.post(`/ai/lessons/${lesson.id}/analyze`, { images });
        renderMaterial(lesson, r.materialId);
        API.toast('Analysis complete — review the proposed questions below!', 'ok');
      } catch (err) {
        API.toast(err.message, 'err');
      }
      btn.disabled = false;
    });
  }

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function renderMaterial(lesson, materialId) {
    const box = document.getElementById('ai-result');
    box.innerHTML = '<p class="muted">Loading material…</p>';
    const m = await API.get(`/ai/materials/${materialId}`);

    box.innerHTML = `
      <div class="review-card"><strong>📖 Summary of the material</strong><p style="white-space:pre-wrap">${m.summary || '-'}</p></div>
      <h3 style="margin:.8rem 0 .4rem">✅ Proposed quiz questions</h3>
      ${m.questions
        .map(
          (q) => `<div class="review-card">
        <strong>${q.prompt}</strong>
        <p class="muted">answer key: <code>${q.answer}</code> · ${q.points} pt · <span class="tag">${q.status}</span></p>
        ${q.status === 'pending' ? `<div class="review-actions"><button class="btn btn-primary btn-sm" data-approve="${q.id}">✅ Approve</button></div>` : ''}
        ${q.status === 'published' ? '<p class="muted">published 🎉</p>' : ''}
      </div>`
        )
        .join('')}
      <div class="review-actions" style="margin-top:.8rem">
        <input type="text" id="pub-quiz-title" placeholder="Title (e.g. ${lesson.title} Check)" value="${lesson.title} Check" style="flex:1;min-width:12rem" />
        <select id="pub-quiz-kind" style="max-width:11rem">
          <option value="quiz">Quiz</option>
          <option value="homework">Homework (due date)</option>
          <option value="exam">Exam (graded, 80% pass)</option>
        </select>
        <input type="datetime-local" id="pub-quiz-due" style="max-width:13rem; display:none" />
        <button class="btn btn-primary" id="pub-quiz-btn">📤 Publish</button>
      </div>
      <div class="review-actions" style="margin-top:.5rem">
        <button class="btn btn-ghost" id="pdf-btn">📄 Generate PDF explainer</button>
        ${m.docs.map((d) => `<a class="btn btn-ghost btn-sm" href="/api/ai/docs/${d.id}/download" target="_blank">⬇ Download PDF</a>`).join('')}
      </div>`;

    box.querySelectorAll('[data-approve]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        try {
          await API.post(`/ai/questions/${btn.dataset.approve}/approve`);
          API.toast('Question approved', 'ok');
          await renderMaterial(lesson, materialId);
        } catch (err) { API.toast(err.message, 'err'); }
      })
    );

    const kindSel = document.getElementById('pub-quiz-kind');
    const dueInput = document.getElementById('pub-quiz-due');
    const syncDue = () => { dueInput.style.display = kindSel.value === 'quiz' ? 'none' : 'inline-flex'; };
    kindSel.addEventListener('change', syncDue);
    dueInput.value = new Date(Date.now() + 7 * 864e5 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

    document.getElementById('pub-quiz-btn')?.addEventListener('click', async () => {
      try {
        const title = document.getElementById('pub-quiz-title').value || `${lesson.title} Check`;
        const kind = kindSel.value;
        const r = await API.post(`/ai/materials/${materialId}/publish`, {
          title,
          kind,
          due_at: kind === 'quiz' ? null : new Date(dueInput.value).toISOString(),
          reward_points: 2,
        });
        API.toast(`${kind === 'quiz' ? 'Quiz' : kind === 'exam' ? 'Exam' : 'Homework'} published — ${r.published} questions! 🎉`, 'gold');
        await renderMaterial(lesson, materialId);
      } catch (err) { API.toast(err.message, 'err'); }
    });

    document.getElementById('pdf-btn')?.addEventListener('click', async () => {
      const btn = document.getElementById('pdf-btn');
      btn.disabled = true;
      API.toast('Writing the explainer PDF…', 'info');
      try {
        const r = await API.post(`/ai/materials/${materialId}/pdf`);
        API.toast('PDF ready!', 'gold');
        window.open(r.download, '_blank');
        await renderMaterial(lesson, materialId);
      } catch (err) {
        API.toast(err.message, 'err');
      }
      btn.disabled = false;
    });
  }

  // ---------------- Student tutor chat ----------------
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
        const created = await API.post('/lessons', {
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
