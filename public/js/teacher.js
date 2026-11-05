// teacher.js — the no-typing flow: photos in → homework draft + test draft + PDF out.
(async () => {
  const me = API.requireLogin();
  if (!['teacher', 'admin'].includes(me.role)) location.href = 'dashboard.html';

  const courseSel = document.getElementById('tz-course');
  const lessonSel = document.getElementById('tz-lesson');
  const fileInput = document.getElementById('tz-images');
  const analyzeBtn = document.getElementById('tz-analyze');
  const previews = document.getElementById('tz-previews');
  const work = document.getElementById('tz-work');

  const fmtDue = (d) => (d ? new Date(d).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
  const plusWeek = () => new Date(Date.now() + 7 * 864e5 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

  // ---------- 1. course → lesson pickers ----------
  let lessons = [];
  try { lessons = await API.get('/lessons'); } catch (err) { API.toast(err.message, 'err'); }
  const byCourse = new Map();
  for (const l of lessons) {
    if (!byCourse.has(l.course_code)) byCourse.set(l.course_code, { code: l.course_code, title: l.course_title, lessons: [] });
    byCourse.get(l.course_code).lessons.push(l);
  }
  courseSel.innerHTML = [...byCourse.values()]
    .map((c) => `<option value="${c.code}">${c.code} — ${c.title}</option>`)
    .join('');

  function fillLessons() {
    const courses = byCourse.get(courseSel.value);
    lessonSel.innerHTML = (courses?.lessons || [])
      .map((l) => `<option value="${l.id}">${l.type === 'video' ? '🎬' : '📄'} ${l.title}</option>`)
      .join('');
  }
  courseSel.addEventListener('change', fillLessons);
  fillLessons();
  if (!lessons.length) API.toast('Publish a lesson first — Teacher Zone works per lesson', 'err');

  // ---------- 2. photos ----------
  let files = [];
  fileInput.addEventListener('change', () => {
    files = [...fileInput.files];
    previews.innerHTML = files
      .map((f) => `<img src="${URL.createObjectURL(f)}" alt="" style="width:74px;height:74px;object-fit:cover;border-radius:10px;border:1px solid var(--border)" />`)
      .join('');
    analyzeBtn.disabled = !files.length;
  });

  const fileToDataUrl = (f) =>
    new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(f);
    });

  let material = null;
  const slots = new Map(); // question id → 'homework' | 'test' | 'off'

  analyzeBtn.addEventListener('click', async () => {
    analyzeBtn.disabled = true;
    API.toast('Reading your photos…', 'info');
    try {
      const images = await Promise.all(files.map(fileToDataUrl));
      const r = await API.post(`/ai/lessons/${lessonSel.value}/analyze`, { images });
      material = r.materialId;
      API.toast('Drafts ready — review below', 'gold');
      work.hidden = false;
      await loadWork();
      work.scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      API.toast(err.message, 'err');
    }
    analyzeBtn.disabled = false;
  });

  // ---------- 3. review drafts ----------
  async function loadWork() {
    if (!material) return;
    const m = await API.get(`/ai/materials/${material}`);
    let topics = [];
    try { topics = (JSON.parse(m.extracted || '{}').keyTopics || []).slice(0, 8); } catch { /* ignore */ }

    document.getElementById('tz-summary').innerHTML = `
      <div class="review-card"><strong>📖 Summary of the material</strong><p style="white-space:pre-wrap">${m.summary || '-'}</p></div>
      ${topics.length ? `<div class="review-actions">${topics.map((t) => `<span class="tag">${t}</span>`).join('')}</div>` : ''}`;

    document.getElementById('tz-questions').innerHTML = m.questions
      .map(
        (q) => `<div class="review-card q-row">
        <div>
          <div class="q-prompt">${q.prompt}</div>
          <div class="q-key">answer key: <code>${q.answer}</code> · ${q.points} pt
            ${q.status === 'published' ? ' · <span class="badge-pass">published ✓</span>' : ''}</div>
        </div>
        ${q.status === 'published'
          ? '<a class="btn btn-ghost btn-sm" href="/quizzes.html">view</a>'
          : `<select data-qid="${q.id}" data-qkey="${q.answer}">
              <option value="homework">📒 homework</option>
              <option value="test">📝 test</option>
              <option value="off">✖ left out</option>
            </select>`}
      </div>`
      )
      .join('');

    // restore / default slots
    document.querySelectorAll('#tz-questions select[data-qid]').forEach((sel) => {
      const key = Number(sel.dataset.qid);
      if (!slots.has(key)) slots.set(key, 'homework');
      sel.value = slots.get(key);
      sel.addEventListener('change', () => {
        slots.set(key, sel.value);
        syncPanels(m.questions);
      });
    });
    syncPanels(m.questions);

    document.getElementById('tz-docs').innerHTML = (m.docs || [])
      .map((d) => `<a class="btn btn-ghost btn-sm" href="/api/ai/docs/${d.id}/download" target="_blank">⬇ PDF</a>`)
      .join('');
  }

  function pick(def) {
    const chosen = [];
    document.querySelectorAll('#tz-questions select[data-qid]').forEach((sel) => {
      if (sel.value === def) {
        chosen.push({
          id: Number(sel.dataset.qid),
          prompt: sel.closest('.q-row').querySelector('.q-prompt').textContent,
          answer: sel.dataset.qkey,
          points: 1,
        });
      }
    });
    return chosen;
  }

  function syncPanels(questions) {
    const hw = pick('homework'), test = pick('test');
    const lessonTitle = lessonSel.selectedOptions[0]?.textContent.replace(/^[^\s]+\s/, '') || 'this lesson';
    const hwT = document.getElementById('tz-hw-title');
    const teT = document.getElementById('tz-test-title');
    if (!hwT.value) hwT.value = `${lessonTitle} — Homework`;
    if (!teT.value) teT.value = `${lessonTitle} — Test`;
    document.getElementById('tz-hw-go').disabled = hw.length === 0;
    document.getElementById('tz-test-go').disabled = test.length === 0;
    document.getElementById('tz-hw-go').textContent = `Publish homework (${hw.length} questions)`;
    document.getElementById('tz-test-go').textContent = `Publish test (${test.length} questions)`;
    void questions;
  }

  // ---------- 4. publish panels ----------
  document.getElementById('tz-hw-go').addEventListener('click', async () => {
    await publishNow('homework', document.getElementById('tz-hw-title').value, document.getElementById('tz-hw-due').value, document.getElementById('tz-hw-reward').value);
  });
  document.getElementById('tz-test-go').addEventListener('click', async () => {
    await publishNow('exam', document.getElementById('tz-test-title').value, null, document.getElementById('tz-test-reward').value);
  });

  async function publishNow(kind, title, due, reward) {
    const chosen = pick(kind).map((q) => q.id);
    if (!chosen.length) return;
    try {
      const r = await API.post(`/ai/materials/${material}/publish`, {
        title,
        kind,
        due_at: kind === 'homework' && due ? new Date(due).toISOString() : null,
        reward_points: Number(reward) || 2,
        question_ids: chosen,
      });
      API.toast(`${kind === 'exam' ? 'Test' : 'Homework'} published — ${r.published} questions, students see it now`, 'gold');
      await loadWork();
    } catch (err) {
      API.toast(err.message, 'err');
    }
  }

  // default due date when the panel shows
  document.getElementById('tz-hw-due').value = plusWeek();

  // ---------- 5. PDF explainer ----------
  document.getElementById('tz-pdf').addEventListener('click', async () => {
    const btn = document.getElementById('tz-pdf');
    if (!material) return API.toast('Run a photo analysis first', 'err');
    btn.disabled = true;
    API.toast('Writing the explainer PDF…', 'info');
    try {
      const r = await API.post(`/ai/materials/${material}/pdf`);
      API.toast('PDF ready!', 'gold');
      window.open(r.download, '_blank');
      await loadWork();
    } catch (err) {
      API.toast(err.message, 'err');
    }
    btn.disabled = false;
  });
})();
