// homework.js — the Homework & Exams center:
//   students: see what's due, take interactive assignments, instant grading (exams go to the gradebook)
//   teachers: build homework/exams manually or publish straight from the AI panel
(async () => {
  const me = API.requireLogin();
  const listView = document.getElementById('hw-list');
  const hwView = document.getElementById('hw-view');
  const hwForm = document.getElementById('hw-form');
  const isTeacher = ['teacher', 'admin'].includes(me.role);

  const fmtDue = (d) => {
    if (!d) return '';
    const dt = new Date(d);
    return dt.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };
  const isOverdue = (q) => q.due_at && !q.attempted && new Date(q.due_at).getTime() < Date.now();

  async function loadList() {
    const all = await API.get('/quizzes');
    const rows = all.filter((q) => q.kind !== 'quiz');
    if (!rows.length) {
      listView.innerHTML = '<p class="muted">No homework or exams published yet.</p>';
      return;
    }
    listView.innerHTML = rows
      .map(
        (q, i) => `<article class="card reveal ann-card" style="cursor:${isTeacher ? 'default' : 'pointer'};--d:${(i * 0.06).toFixed(2)}s" data-id="${q.id}">
        <div class="review-actions">
          <h3>${q.kind === 'exam' ? '📝' : '📒'} ${q.title}</h3>
          <span class="tag">${q.kind}</span>
        </div>
        <p class="muted">${q.course_code} · ${q.question_count} questions · due ${fmtDue(q.due_at)}
          ${q.attempted ? ' · ✅ submitted' : ''}
          ${isOverdue(q) ? ' · ⛔ closed' : ''}</p>
        <p class="muted">${q.kind === 'exam' ? `Exam — pass at 80% to earn ${q.reward_points} pts · grade recorded` : `Full marks earn ${q.reward_points} pts`}</p>
        ${isTeacher ? '<div class="review-actions" style="margin-top:.5rem"><button type="button" class="btn btn-ghost btn-sm keys-btn" data-id="' + q.id + '">🔑 Answer keys</button></div>' : ''}
      </article>`
      )
      .join('');

    if (!isTeacher) {
      listView.querySelectorAll('article[data-id]').forEach((el) =>
        el.addEventListener('click', () => openAssignment(el.dataset.id).catch((e) => API.toast(e.message, 'err')))
      );
    }
    listView.querySelectorAll('.keys-btn').forEach((btn) =>
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        API.get(`/quizzes/${btn.dataset.id}`).then(viewKeys).catch((err) => API.toast(err.message, 'err'));
      })
    );
  }

  function viewKeys(q) {
    hwView.hidden = false;
    hwView.innerHTML = `
      <button class="btn btn-ghost btn-sm back-row" id="hw-back">← All homework</button>
      <h2>🔑 ${q.title} — answer keys</h2>
      ${(q.questions || [])
        .map((qq, i) => `<p>${i + 1}. ${qq.prompt}<br><code>${qq.answer}</code> (${qq.points} pts) · <span class="muted">| separates accepted answers</span></p>`)
        .join('')}`;
    document.getElementById('hw-back').onclick = () => (hwView.hidden = true);
  }

  async function openAssignment(id) {
    const q = await API.get(`/quizzes/${id}`);
    const closed = q.due_at && new Date(q.due_at).getTime() < Date.now();
    hwView.hidden = false;
    hwView.innerHTML = `
      <button class="btn btn-ghost btn-sm back-row" id="hw-back">← All homework</button>
      <h2>${q.kind === 'exam' ? '📝' : '📒'} ${q.title}</h2>
      <p class="muted">${q.course_code} · ${q.kind} · due ${fmtDue(q.due_at)}</p>
      ${closed ? `<div class="form-error">⛔ Closed on ${fmtDue(q.due_at)} — talk to your teacher if you missed it.</div>` : `
      <form id="attempt-form">
        ${q.questions
          .map(
            (question, i) => `<div class="card q-card">
          <div class="q-prompt">${i + 1}. ${question.prompt} <small class="muted">(${question.points} pts)</small></div>
          <input type="text" name="a${i}" placeholder="Your answer" required />
        </div>`
          )
          .join('')}
        <button class="btn btn-primary" type="submit">${q.kind === 'exam' ? 'Submit exam — graded instantly' : 'Turn in — instant grading'}</button>
      </form>`}
      <div id="attempt-result"></div>`;
    document.getElementById('hw-back').onclick = () => (hwView.hidden = true);
    document.getElementById('attempt-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const answers = [...e.target.elements].filter((el) => el.name?.startsWith('a')).map((el) => el.value);
      try {
        const r = await API.post(`/quizzes/${id}/attempts`, { answers });
        const result = document.getElementById('attempt-result');
        const headline = q.kind === 'exam'
          ? r.passed ? `🎉 Passed — ${r.percent}% (grade recorded ✓)` : `${r.percent}% — below the 80% pass mark`
          : r.fullMarks ? '🏆 Full marks!' : 'Keep practicing';
        result.innerHTML = `
          <div class="card">
            <h3>${headline}</h3>
            <p>Score: ${r.score}/${r.maxScore} ·
              <span class="${r.passed ? 'badge-pass' : 'badge-fail'}">${r.passed ? `+${r.earnedPoints} points earned! Balance: ${r.balance}` : 'no points this time'}</span></p>
            ${r.learningTip ? `<div class="review-card"><strong>📌 Tailored by your teacher:</strong><p>${r.learningTip}</p></div>` : ''}
            ${r.results
              .map((x, i) => `<p class="${x.correct ? 'result-ok' : 'result-bad'}">${x.correct ? '✔' : '✘'} Q${i + 1}${x.correct ? '' : ` — accepted answer: <code>${x.key}</code>`}</p>`)
              .join('')}
          </div>`;
        if (r.passed) API.toast(`${q.kind === 'exam' ? 'Exam passed' : 'Full marks'}! +${r.earnedPoints} points`, 'gold');
        else API.toast(`Scored ${r.score}/${r.maxScore}`, 'err');
        await loadList();
      } catch (err) {
        API.toast(err.message, 'err');
      }
    });
    hwView.scrollIntoView({ behavior: 'smooth' });
  }

  // Teacher build form (homework/exam)
  if (isTeacher) {
    hwForm.hidden = false;
    const courses = await API.get('/courses');
    document.getElementById('hw-course').innerHTML = courses
      .map((c) => `<option value="${c.id}">${c.code} — ${c.title}</option>`)
      .join('');

    const wrap = document.getElementById('hw-questions');
    let qi = 0;
    const addQ = () => {
      wrap.insertAdjacentHTML('beforeend', `<div class="card q-card">
        <input type="text" class="q-prompt" placeholder="Question ${qi + 1}" required />
        <input type="text" class="q-answer" placeholder="Strict answer key (| = accepted alternatives)" required />
        <input type="number" class="q-points" min="1" placeholder="Points" /></div>`);
      qi++;
    };
    addQ(); addQ();
    document.getElementById('hw-add-question').onclick = addQ;

    // Default due date = a week out
    const due = document.getElementById('hw-due');
    due.value = new Date(Date.now() + 7 * 864e5 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

    hwForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const questions = [...wrap.querySelectorAll('.q-card')].map((c) => ({
        prompt: c.querySelector('.q-prompt').value,
        answer: c.querySelector('.q-answer').value,
        points: Number(c.querySelector('.q-points').value) || 1,
      }));
      try {
        await API.post('/quizzes', {
          course_id: Number(document.getElementById('hw-course').value),
          title: document.getElementById('hw-title').value,
          kind: document.getElementById('hw-kind').value,
          due_at: due.value ? new Date(due.value).toISOString() : null,
          reward_points: Number(document.getElementById('hw-reward').value) || 2,
          questions,
        });
        API.toast(`${document.getElementById('hw-kind').value === 'exam' ? 'Exam' : 'Homework'} published!`, 'gold');
        hwForm.reset();
        await loadList();
      } catch (err) {
        API.toast(err.message, 'err');
      }
    });
  }

  try { await loadList(); } catch (err) { console.error(err); }
})();
