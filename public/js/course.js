// course.js — one course pack, four panels: explanation, AI assistant, exam, homework.
(async () => {
  const me = API.requireLogin();
  const esc = API.esc;
  const isStudent = me.role === 'student';

  const params = new URLSearchParams(location.hash.replace(/^#/, ''));
  const packId = Number(params.get('m'));
  const panel = document.getElementById('cpanel');
  const tabsNav = document.getElementById('ctabs');

  if (!packId) {
    tabsNav.hidden = true;
    panel.innerHTML = '<div class="panel-card"><p class="muted">Open a course from the Courses page.</p></div>';
    return;
  }

  const fmtDue = (d) => (d ? new Date(d).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
  const isOverdue = (d) => d && new Date(d).getTime() < Date.now();

  // exam session: a 20-minute window; while it runs, the AI assistant is locked
  const EXAM_MINUTES = 20;
  const examLock = {
    start(quizId) {
      localStorage.setItem('sp_exam_lock', JSON.stringify({ quiz: quizId, until: Date.now() + EXAM_MINUTES * 60000 }));
    },
    active() {
      try {
        const lock = JSON.parse(localStorage.getItem('sp_exam_lock') || 'null');
        return lock && lock.until > Date.now() ? lock : null;
      } catch { return null; }
    },
    forQuiz(quizId) {
      const lock = this.active();
      return lock && lock.quiz === quizId ? lock : null;
    },
    remainingSec(quizId) {
      const lock = this.forQuiz(quizId);
      if (lock) return Math.max(1, Math.round((lock.until - Date.now()) / 1000));
      return EXAM_MINUTES * 60;
    },
    end() {
      localStorage.removeItem('sp_exam_lock');
    },
  };
  window.spExamLock = examLock; // the assistant page reads the same lock

  let data;
  try {
    data = await API.get(`/ai/course-packs/${packId}`);
  } catch (err) {
    tabsNav.hidden = true;
    panel.innerHTML = `<div class="panel-card"><p>${err.message}</p></div>`;
    return;
  }

  const { pack, homework, exam, docs } = data;
  const isOwner = data.isOwner;

  document.getElementById('c-title').textContent = pack.title || 'Lesson';
  document.getElementById('c-meta').textContent =
    `${pack.subject_name ? 'subject: ' + pack.subject_name + ' · ' : ''}teacher: ${pack.teacher_name}`;

  tabsNav.hidden = false;
  // completed banner: the student solved both the homework and the exam
  if (data.completed && isStudent) {
    const banner = document.createElement('div');
    banner.className = 'panel-card result-ok reveal';
    banner.style.marginBottom = '1rem';
    banner.innerHTML = '<span class="badge-pass">Lesson completed</span> <span class="muted"> — you solved the homework and the exam. Nicely done!</span>';
    tabsNav.before(banner);
  }
  let active = params.get('t') || 'pdf';

  function activate(tab) {
    active = tab;
    document.querySelectorAll('#ctabs .ctab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    history.replaceState(null, '', `#m=${packId}&t=${tab}`);
    render();
  }
  document.querySelectorAll('#ctabs .ctab').forEach((b) => b.addEventListener('click', () => activate(b.dataset.tab)));

  // ---- explanation panel ----
  function pdfTab() {
    const topics = (pack.keyTopics || [])
      .map((t) => `<span class="tag blue">${t}</span>`)
      .join(' ');
    const docLinks = (docs || []).length
      ? `<a class="btn btn-primary btn-sm" href="${API.authedUrl(`/api/ai/docs/${docs[docs.length - 1].id}/download`)}" target="_blank" rel="noopener">Open the explainer PDF</a>`
      : '';
    return `
      <div class="panel-card">
        <h2>Explained</h2>
        <p class="muted" style="margin:.35rem 0 .8rem">Read the summary first, then open the PDF for the full lesson.</p>
        <div style="white-space:pre-wrap">${esc(pack.summary || 'The explainer text comes with the next publish.')}</div>
        ${topics ? `<div style="margin-top:.7rem">${topics}</div>` : ''}
        ${docLinks ? `<div style="margin-top:.9rem">${docLinks}</div>` : ''}
        ${isOwner && !(docs || []).length
          ? `<button class="btn btn-ghost" id="gen-pdf" style="margin-top:.9rem">Generate the explainer PDF</button>`
          : ''}
      </div>`;
  }

  function wirePdfTab() {
    const gen = document.getElementById('gen-pdf');
    if (!gen) return;
    gen.addEventListener('click', async () => {
      gen.disabled = true;
      API.toast('Writing the explainer PDF…', 'info');
      try {
        await API.post(`/ai/materials/${packId}/pdf`);
        data = await API.get(`/ai/course-packs/${packId}`);
        API.toast('PDF ready — it now lives in the Explanation tab', 'gold');
        render();
      } catch (err) {
        API.toast(err.message, 'err');
      }
      gen.disabled = false;
    });
  }

  // ---- AI assistant panel ----
  function aiTab() {
    if (!isStudent) {
      return `<div class="panel-card"><h2>AI assistant</h2>
        <p class="muted">The assistant is for students of this group: they open their own course pack and chat there. Staff see this panel instead — the student conversations and explanations are private. Test it by logging in with a student account.</p></div>`;
    }
    if (examLock.active()) {
      return `<div class="panel-card"><h2>AI assistant</h2>
        <p><span class="badge-fail">Exam in progress</span> <span class="muted">— the assistant is locked until you hand in your exam paper.</span></p></div>`;
    }
    return `
      <div class="panel-card tutor-panel">
        <h2>AI assistant</h2>
        <p class="muted" style="margin-bottom:.7rem">Ask anything about this course — it only answers from the course material and your teacher's notes.</p>
        <div class="msg-list chat-flow" id="tutor-list"></div>
        <div class="chat-composer">
          <input type="text" id="tutor-q" placeholder="Ask about this course…" autocomplete="off" />
          <button class="btn btn-primary" id="tutor-send">Send</button>
        </div>
      </div>`;
  }

  function wireAiTab() {
    if (!isStudent) return;
    const listBox = document.getElementById('tutor-list');
    if (!listBox) return;
    const render = (msgs) => {
      // only show consecutive sender labels + group consecutive bubbles like a messenger
      let last = null;
      listBox.innerHTML =
        msgs
          .map((m) => {
            const mine = m.role === 'student';
            const time = (m.created_at || '').slice(11, 16);
            const grouped = last !== null && last.mine === mine && last.day === (m.created_at || '').slice(0, 10);
            last = { mine, day: (m.created_at || '').slice(0, 10) };
            return `<div class="chat-row ${mine ? 'me' : ''}">
          <span class="chat-avatar">${mine ? (API.user()?.name || 'S').slice(0, 2).toUpperCase() : 'TA'}</span>
          <div class="chat-bubble ${mine ? 'mine' : ''} ${grouped ? 'grouped' : ''}">
            ${grouped ? '' : `<span class="chat-who">${mine ? 'You' : 'Assistant'}</span>`}
            ${esc(m.text)}
            <span class="chat-time">${time}</span>
          </div>
        </div>`;
          })
          .join('') || '<p class="muted">Ask your first question below!</p>';
      listBox.scrollTop = listBox.scrollHeight;
    };
    API.get(`/ai/materials/${packId}/tutor`).then(render).catch(console.error);
    const send = async () => {
      const input = document.getElementById('tutor-q');
      const button = document.getElementById('tutor-send');
      const question = input.value.trim();
      if (!question) return;
      input.value = '';
      button.disabled = true;
      render((await API.get(`/ai/materials/${packId}/tutor`)).concat([{ role: 'student', text: question, created_at: '…sent' }]));
      // the answer can take well over ten seconds — make the wait visible
      const pending = document.createElement('div');
      pending.className = 'chat-row';
      pending.innerHTML = `<span class="chat-avatar">TA</span><div class="chat-bubble"><span class="chat-who">Assistant</span><span class="muted"></span></div>`;
      pending.querySelector('.muted').textContent = 'Writing the answer… this can take a short while.';
      document.getElementById('tutor-list').appendChild(pending);
      document.getElementById('tutor-list').scrollTop = document.getElementById('tutor-list').scrollHeight;
      try {
        await API.post(`/ai/materials/${packId}/tutor`, { question });
        render(await API.get(`/ai/materials/${packId}/tutor`));
      } catch (err) {
        API.toast(err.message, 'err');
        // show the failure in the thread itself so it cannot be missed
        pending.innerHTML = `<span class="chat-avatar">TA</span><div class="chat-bubble"><span class="chat-who">Assistant</span><span class="muted"></span></div>`;
        pending.querySelector('.muted').textContent = `Could not answer: ${err.message}. Press send again to retry your question.`;
      }
      button.disabled = false;
    };
    document.getElementById('tutor-send').addEventListener('click', send);
    document.getElementById('tutor-q').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); send(); }
    });
  }

  // ---- exam start button ----
  function wireExamStart(kindQuiz) {
    const btn = document.getElementById('exam-start');
    if (!btn || !kindQuiz) return;
    btn.addEventListener('click', () => {
      examLock.start(kindQuiz.id);
      render(); // re-render into the live-paper view with the timer running
    });
  }

  // ---- quiz panel (shared by exam + homework) ----
  function quizTab(kindQuiz, label, blurb) {
    if (!kindQuiz) {
      return `<div class="panel-card"><h2>${label}</h2><p class="muted">Nothing published in this panel yet.</p></div>`;
    }
    if (kindQuiz.attempted && isStudent) {
      return `<div class="panel-card"><h2>${label}</h2>
        <p><span class="badge-pass">Completed</span> <span class="muted">— one attempt only, results stay graded.</span></p></div>`;
    }
    const typeLabel = { short: 'Short answer', true_false: 'True or false', multiple_choice: 'Multiple choice', complete: 'Complete the sentence' };
    const qInputs = kindQuiz.questions
      .map(
        (q, i) => `<div class="card q-card" style="--d:${(i * 0.06).toFixed(2)}s">
          <div style="display:flex;gap:.6rem;align-items:baseline">
            <span style="font-family:var(--serif);font-weight:700">${i + 1}.</span>
            <div style="flex:1">
              <div class="q-prompt">${esc(q.prompt)}</div>
              ${inputFor(q, i)}
              <div class="muted" style="font-size:.72rem;margin-top:.2rem">${typeLabel[q.type] || typeLabel.short}</div>
              ${isOwner && q.answer != null ? `<div class="q-key" style="margin-top:.3rem">answer key: <code>${q.answer}</code></div>` : ''}
            </div>
          </div>
        </div>`
      )
      .join('');
    const dueLine = kindQuiz.due_at
      ? isOverdue(kindQuiz.due_at)
        ? `<p class="state-due">Closed ${fmtDue(kindQuiz.due_at)}</p>`
        : `<p class="muted">Open until <strong>${fmtDue(kindQuiz.due_at)}</strong></p>`
      : '';
    const isExam = kindQuiz.kind === 'exam';
    if (isExam && isStudent && !examLock.forQuiz(kindQuiz.id)) {
      // not started yet: rules screen — the timer only runs after the button
      return `
      <div class="panel-card">
        <h2>${label}</h2>
        <p class="muted" style="margin:.3rem 0 .6rem">${blurb}</p>
        ${dueLine}
        <div class="review-actions" style="justify-content:space-between;align-items:center;background:var(--accent-soft);border:1.5px solid rgba(10,127,235,.35);border-radius:12px;padding:.6rem .9rem;margin:.4rem 0 .2rem">
          <span class="tag blue">exam paper ${kindQuiz.variant || 'A'}${kindQuiz.variant ? ' — your personal paper' : ''}</span>
          <span style="font-family:var(--serif);font-weight:700;font-size:1.3rem;color:var(--accent)">${EXAM_MINUTES}:00</span>
        </div>
        <p class="muted">Reward: <strong style="color:var(--amber)">${kindQuiz.reward_points}</strong> points</p>
        <button id="exam-start" class="btn btn-primary btn-block" style="margin-top:.9rem">Start the exam — ${EXAM_MINUTES} minutes</button>
        <p class="muted" style="font-size:.8rem;margin-top:.6rem">The timer starts the moment you press this. The AI assistant locks while the exam runs, and the paper hands itself in when time runs out. One attempt.</p>
      </div>`;
    }
    const startedLock = isExam ? examLock.forQuiz(kindQuiz.id) : null;
    const timerText = startedLock
      ? `${String(Math.floor(examLock.remainingSec(kindQuiz.id) / 60)).padStart(2, '0')}:${String(examLock.remainingSec(kindQuiz.id) % 60).padStart(2, '0')}`
      : '20:00';
    const examHead = isExam
      ? `<div class="review-actions" style="justify-content:space-between;align-items:center;background:var(--accent-soft);border:1.5px solid rgba(10,127,235,.35);border-radius:12px;padding:.6rem .9rem;margin:.4rem 0 .2rem">
          <span class="tag blue">exam paper ${kindQuiz.variant || 'A'}${kindQuiz.variant ? ' — your personal paper' : ''}</span>
          <span id="exam-timer" style="font-family:var(--serif);font-weight:700;font-size:1.3rem;color:var(--accent);font-variant-numeric:tabular-nums">${timerText}</span>
        </div>
        <p class="muted" style="font-size:.8rem">You have ${EXAM_MINUTES} minutes. The AI assistant is locked while this exam is open — the paper hands itself in when time runs out.</p>`
      : '';
    return `
      <div class="panel-card">
        <h2>${label}</h2>
        <p class="muted" style="margin:.3rem 0 .6rem">${blurb}</p>
        ${dueLine}
        ${examHead}
        <p class="muted">Reward: <strong style="color:var(--amber)">${kindQuiz.reward_points}</strong> points</p>
        <form id="attempt-form" style="margin-top:.8rem">
          ${qInputs}
          <div class="review-actions" style="margin-top:.9rem">
            <button class="btn btn-primary" type="submit">Hand in my answers</button>
            ${isOwner ? '<span class="muted" style="align-self:center">Keys are visible to the author only.</span>' : ''}
          </div>
        </form>
        <div id="attempt-result"></div>
      </div>`;
  }

  // answer input depends on the question type
  function inputFor(q, i) {
    const n = i + 1;
    if (q.type === 'true_false') {
      return `<div class="q-choices">
        <label><input type="radio" name="a${n}" value="True" required /><span>True</span></label>
        <label><input type="radio" name="a${n}" value="False" /><span>False</span></label>
      </div>`;
    }
    if (q.type === 'multiple_choice') {
      const opts = Array.isArray(q.options) ? q.options : [];
      return `<div class="q-choices">
        ${opts.map((o) => `<label><input type="radio" name="a${n}" value="${String(o).replace(/"/g, '&quot;')}" required /><span>${o}</span></label>`).join('')}
      </div>`;
    }
    const hint = q.type === 'complete' ? 'Missing word…' : 'Your answer…';
    return `<input name="a${n}" placeholder="${hint}" autocomplete="off" />`;
  }

  function wireQuizTab(kindQuiz) {
    const form = document.getElementById('attempt-form');
    if (!form || !kindQuiz || !isStudent) return;

    // exam session: the timer only runs after "Start the exam" was pressed
    let timerInt = null;
    if (kindQuiz.kind === 'exam') {
      const lock = examLock.forQuiz(kindQuiz.id);
      if (!lock) return; // start screen — the start button drives everything
      let left = examLock.remainingSec(kindQuiz.id);
      const timerEl = document.getElementById('exam-timer');
      timerInt = setInterval(() => {
        left -= 1;
        if (timerEl) {
          timerEl.textContent = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
          if (left <= 60) timerEl.style.color = 'var(--bad)';
        }
        if (left <= 0) {
          clearInterval(timerInt);
          API.toast('Time is up — handing in your paper', 'info');
          form.requestSubmit();
        }
      }, 1000);
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const answers = {};
      kindQuiz.questions.forEach((q, i) => {
        if (q.type === 'true_false' || q.type === 'multiple_choice') {
          const checked = form.querySelector(`input[name="a${i + 1}"]:checked`);
          answers[i + 1] = checked ? checked.value : '';
        } else {
          const inp = form.querySelector(`input[name="a${i + 1}"]:not([type=radio])`);
          answers[i + 1] = inp ? inp.value.trim() : '';
        }
      });
      const submitBtn = form.querySelector('button[type=submit]');
      submitBtn.disabled = true;
      API.toast('Marking your answers…', 'info');
      try {
        const r = await API.post(`/quizzes/${kindQuiz.id}/attempts`, { answers });
        if (timerInt) clearInterval(timerInt);
        examLock.end();
        form.hidden = true;
        const box = document.getElementById('attempt-result');
        const rows = (r.results || [])
          .map(
            (res, i) => `<div class="card q-card ${res.correct ? 'result-ok' : 'result-bad'}" style="margin-bottom:.6rem;--d:${(i * 0.05).toFixed(2)}s">
            <div class="review-actions" style="justify-content:space-between;align-items:baseline">
              <span class="q-prompt">${i + 1}. ${esc(res.prompt)}</span>
              <span>${res.correct ? '<span class="badge-pass">right</span>' : '<span class="badge-fail">wrong</span>'}</span>
            </div>
            <p class="muted" style="margin:.35rem 0 0;font-size:.86rem">Your answer: <strong>${esc(res.given ? res.given : '(blank)')}</strong>
              ${res.aiGraded ? ' · <span class="state-done">accepted by the AI — same meaning, different wording</span>' : ''}
              · ${res.earned}/${res.value} pt</p>
            ${!res.correct && res.key ? `<p class="q-key">accepted answer: <code>${esc(res.key)}</code></p>` : ''}
          </div>`
          )
          .join('');
        box.innerHTML = `
          <div class="card review-card ${r.passed ? 'result-ok' : 'result-bad'}">
            <h3 style="margin-bottom:.4rem">${r.passed ? 'Passed the check' : 'Not yet — see the marks below'}</h3>
            <p><strong>${r.score}/${r.maxScore}</strong> (${r.percent}%) · earned <strong style="color:var(--amber)">${r.earnedPoints}</strong> pts · wallet ${r.balance} pts</p>
            ${kindQuiz.kind === 'exam' ? '<p class="muted">Exam marked — the grade is recorded in your record.</p>' : ''}
            ${r.learningTip ? `<p class="muted">Teacher tip: ${r.learningTip}</p>` : ''}
          </div>
          ${rows ? `<h3 style="margin:.9rem 0 .6rem">Every question, marked</h3>${rows}` : ''}`;
        box.scrollIntoView({ behavior: 'smooth' });
        API.toast(r.passed ? `Passed — +${r.earnedPoints} points` : `Marked: ${r.score}/${r.maxScore}`, r.passed ? 'gold' : 'info');
      } catch (err) {
        API.toast(err.message, 'err');
        if (timerInt) clearInterval(timerInt);
        examLock.end(); // the paper is handed in (or refused) — the assistant unlocks
      }
      submitBtn.disabled = false;
    });
  }

  // ---- render switch ----
  function render() {
    if (active === 'pdf') {
      panel.innerHTML = pdfTab();
      wirePdfTab();
    } else if (active === 'ai') {
      panel.innerHTML = aiTab();
      wireAiTab();
    } else if (active === 'exam') {
      panel.innerHTML = quizTab(exam, 'Exam', 'Graded at 80% to pass — a pass goes straight into your grades.');
      wireExamStart(exam);
      wireQuizTab(exam);
    } else {
      panel.innerHTML = quizTab(homework, 'Homework', 'Full marks to earn the points — attempt once, hand in before the deadline.');
      wireQuizTab(homework);
    }
    window.scrollTo({ top: tabsNav.offsetTop - 80, behavior: 'smooth' });
  }

  render();
})();
