// quizzes.js — list quizzes, take with instant strict grading, teachers create & boost.
(async () => {
  const me = API.requireLogin();
  const listView = document.getElementById('quiz-list');
  const quizView = document.getElementById('quiz-view');
  const quizForm = document.getElementById('quiz-form');
  const isTeacher = ['teacher', 'admin'].includes(me.role);

  async function loadList() {
    const quizzes = await API.get('/quizzes');
    if (!quizzes.length) { listView.innerHTML = '<p class="muted">No quizzes yet.</p>'; return; }
    listView.innerHTML = quizzes
      .map(
        (q, i) => `<article class="card reveal" style="cursor:pointer;--d:${(i * 0.07).toFixed(2)}s" data-id="${q.id}">
        <div class="review-actions">
          <h3>${q.title}</h3>
          ${q.kind !== 'quiz' ? `<span class="tag">${q.kind}</span>` : ''}
        </div>
        <p class="muted">${q.course_code} · ${q.question_count} questions · reward: ${q.reward_points} pts ${q.attempted ? '· ✅ completed' : ''}</p>
        ${isTeacher ? `<button type="button" class="btn btn-ghost btn-sm boost-btn" data-id="${q.id}">⚡ Boost reward</button>
          <button type="button" class="btn btn-ghost btn-sm keys-btn" data-id="${q.id}">🔑 Answer keys</button>` : ''}
      </article>`
      )
      .join('');

    if (!isTeacher) {
      listView.querySelectorAll('article[data-id]').forEach((el) =>
        el.addEventListener('click', () => openQuiz(el.dataset.id).catch((e) => API.toast(e.message, 'err')))
      );
    }
    listView.querySelectorAll('.boost-btn').forEach((btn) =>
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const extra = Number(prompt('Spend how many of YOUR points to boost this quiz reward?'));
        if (!extra) return;
        try {
          const r = await API.post(`/quizzes/${btn.dataset.id}/boost`, { points: extra });
          API.toast(r.message, 'gold');
          API.toast(`Your balance: ${r.teacherBalance}`, 'info');
          await loadList();
        } catch (err) { API.toast(err.message, 'err'); }
      })
    );
    listView.querySelectorAll('.keys-btn').forEach((btn) =>
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const q = await API.get(`/quizzes/${btn.dataset.id}`);
        viewKeys(q);
      })
    );
  }

  function viewKeys(quiz) {
    quizView.hidden = false;
    quizView.innerHTML = `
      <h2>🔑 ${quiz.title} — answer keys</h2>
      ${(quiz.questions || [])
        .map((q, i) => `<p>${i + 1}. ${q.prompt}<br><code>${q.answer}</code> (${q.points} pts) — <span class="muted">| separates accepted answers</span></p>`)
        .join('')}`;
    quizView.scrollIntoView({ behavior: 'smooth' });
  }

  async function openQuiz(id) {
    const q = await API.get(`/quizzes/${id}`);
    quizView.hidden = false;
    quizView.innerHTML = `
      <button class="btn btn-ghost btn-sm back-row" id="quiz-back">← All quizzes</button>
      <h2>${q.title}</h2>
      <p class="muted">${q.course_code} · ${q.reward_points} pts for full marks</p>
      <form id="attempt-form">
        ${q.questions
          .map(
            (question, i) => `<div class="card q-card">
          <div class="q-prompt">${i + 1}. ${question.prompt} <small class="muted">(${question.points} pts)</small></div>
          <input type="text" name="a${i}" placeholder="Your answer" required />
        </div>`
          )
          .join('')}
        <button class="btn btn-primary" type="submit">Submit — instant grading</button>
      </form>
      <div id="attempt-result"></div>`;
    document.getElementById('quiz-back').onclick = () => { quizView.hidden = true; };
    document.getElementById('attempt-form').onsubmit = async (e) => {
      e.preventDefault();
      const answers = [...e.target.elements].filter((el) => el.name?.startsWith('a')).map((el) => el.value);
      try {
        const r = await API.post(`/quizzes/${id}/attempts`, { answers });
        const result = document.getElementById('attempt-result');
        result.innerHTML = `
          <div class="card">
            <h3>${r.fullMarks ? '🏆 Full marks!' : 'Keep practicing'}</h3>
            <p>Score: ${r.score}/${r.maxScore} · <span class="${r.fullMarks ? 'badge-pass' : 'badge-fail'}">${r.fullMarks ? `+${r.earnedPoints} points earned! Balance: ${r.balance}` : 'no points — full marks required'}</span></p>
            ${r.learningTip ? `<div class="review-card"><strong>📌 Tailored by your teacher:</strong><p>${r.learningTip}</p></div>` : ''}
            ${r.results
              .map((x, i) => `<p class="${x.correct ? 'result-ok' : 'result-bad'}">${x.correct ? '✔' : '✘'} Q${i + 1}${x.correct ? '' : ` — accepted answer: <code>${x.key}</code>`}</p>`)
              .join('')}
          </div>`;
        if (r.fullMarks) API.toast(`🏆 Full marks! +${r.earnedPoints} points`, 'gold');
        else API.toast(`Scored ${r.score}/${r.maxScore}`, 'err');
        await loadList();
      } catch (err) {
        API.toast(err.message, 'err');
      }
    };
    quizView.scrollIntoView({ behavior: 'smooth' });
  }

  if (isTeacher) {
    quizForm.hidden = false;
    const courses = await API.get('/courses');
    document.getElementById('qz-course').innerHTML = courses
      .map((c) => `<option value="${c.id}">${c.code} — ${c.title}</option>`)
      .join('');

    const wrap = document.getElementById('qz-questions');
    let qi = 0;
    const addQ = () => {
      wrap.insertAdjacentHTML('beforeend', `<div class="card q-card">
        <input type="text" class="q-prompt" placeholder="Question ${qi + 1}" required />
        <input type="text" class="q-answer" placeholder="Strict answer key (use | for accepted alternatives)" required />
        <input type="number" class="q-points" min="1" placeholder="Points" /></div>`);
      qi++;
    };
    addQ(); addQ();
    document.getElementById('add-question').onclick = addQ;

    quizForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const questions = [...wrap.querySelectorAll('.q-card')].map((c) => ({
        prompt: c.querySelector('.q-prompt').value,
        answer: c.querySelector('.q-answer').value,
        points: Number(c.querySelector('.q-points').value) || 1,
      }));
      try {
        await API.post('/quizzes', {
          course_id: Number(document.getElementById('qz-course').value),
          title: document.getElementById('qz-title').value,
          reward_points: Number(document.getElementById('qz-reward').value) || 2,
          questions,
        });
        API.toast('Quiz published!', 'ok');
        quizForm.reset();
        await loadList();
      } catch (err) {
        API.toast(err.message, 'err');
      }
    });
  }

  try { await loadList(); } catch (err) { console.error(err); }
})();
