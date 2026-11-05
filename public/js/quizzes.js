// quizzes.js — browse quizzes, take with instant strict grading, teachers manage (boost / keys).
(async () => {
  const me = API.requireLogin();
  const listView = document.getElementById('quiz-list');
  const quizView = document.getElementById('quiz-view');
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
        <p class="muted">${q.course_code} · ${q.question_count} questions · reward: ${q.reward_points} pts ${q.attempted ? '· completed' : ''}</p>
        ${isTeacher ? `<button type="button" class="btn btn-ghost btn-sm boost-btn" data-id="${q.id}">Boost reward</button>
          <button type="button" class="btn btn-ghost btn-sm keys-btn" data-id="${q.id}">Answer keys</button>` : ''}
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
      <h2>${quiz.title} — answer keys</h2>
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
            <h3>${r.fullMarks ? 'Full marks' : 'Keep practicing'}</h3>
            <p>Score: ${r.score}/${r.maxScore} · <span class="${r.fullMarks ? 'badge-pass' : 'badge-fail'}">${r.fullMarks ? `+${r.earnedPoints} points earned! Balance: ${r.balance}` : 'no points — full marks required'}</span></p>
            ${r.learningTip ? `<div class="review-card"><strong>Tailored by your teacher:</strong><p>${r.learningTip}</p></div>` : ''}
            ${r.results
              .map((x, i) => `<p class="${x.correct ? 'result-ok' : 'result-bad'}">${x.correct ? 'Correct' : 'Incorrect'} · Q${i + 1}${x.correct ? '' : ` — accepted answer: <code>${x.key}</code>`}</p>`)
              .join('')}
          </div>`;
        if (r.fullMarks) API.toast(`Full marks! +${r.earnedPoints} points`, 'gold');
        else API.toast(`Scored ${r.score}/${r.maxScore}`, 'err');
        await loadList();
      } catch (err) {
        API.toast(err.message, 'err');
      }
    };
    quizView.scrollIntoView({ behavior: 'smooth' });
  }

  if (isTeacher) {
    // Material creation happens in the Teacher Zone (teacher.html) — no manual form here.
    document.getElementById('qz-sub').textContent = 'Strict answer-key grading — instant, objective results. Build material in the Teacher Zone.';
  }

  try { await loadList(); } catch (err) { console.error(err); }
})();
