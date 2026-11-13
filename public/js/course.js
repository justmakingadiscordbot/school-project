// course.js — one lesson: Explanation, Practice (Duolingo-style), AI assistant.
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
    panel.innerHTML = '<div class="panel-card"><p class="muted">Open a lesson from the Subjects page.</p></div>';
    return;
  }

  const fmtDue = (d) => (d ? new Date(d).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
  const isOverdue = (d) => d && new Date(d).getTime() < Date.now();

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

  let active = params.get('t') || 'pdf';

  function activate(tab) {
    active = tab;
    document.querySelectorAll('#ctabs .ctab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    history.replaceState(null, '', `#m=${packId}&t=${tab}`);
    render();
  }
  document.querySelectorAll('#ctabs .ctab').forEach((b) => b.addEventListener('click', () => activate(b.dataset.tab)));

  // ---- exam lock helpers (per-quiz) ----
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
      return lock && String(lock.quiz) === String(quizId) ? lock : null;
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
  window.spExamLock = examLock;

  // ---- explanation tab ----
  function pdfTab() {
    const topics = (pack.keyTopics || [])
      .map((t) => `<span class="tag blue">${esc(t)}</span>`)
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

  // ---- AI assistant tab ----
  function aiTab() {
    if (!isStudent) {
      return `<div class="panel-card"><h2>AI assistant</h2>
        <p class="muted">The assistant is for students — they open their own lesson and chat there. Staff see this panel instead.</p></div>`;
    }
    if (examLock.active()) {
      return `<div class="panel-card"><h2>AI assistant</h2>
        <p><span class="badge-fail">Exam in progress</span> <span class="muted">— the assistant is locked until you hand in your exam paper.</span></p></div>`;
    }
    return `
      <div class="panel-card tutor-panel">
        <h2>AI assistant</h2>
        <p class="muted" style="margin-bottom:.7rem">Ask anything about this lesson — it only answers from the lesson material and your teacher's notes.</p>
        <div class="msg-list chat-flow" id="tutor-list"></div>
        <div class="chat-composer">
          <input type="text" id="tutor-q" placeholder="Ask about this lesson…" autocomplete="off" />
          <button class="btn btn-primary" id="tutor-send">Send</button>
        </div>
      </div>`;
  }

  function wireAiTab() {
    if (!isStudent) return;
    const listBox = document.getElementById('tutor-list');
    if (!listBox) return;
    const render = (msgs) => {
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
      const pending = document.createElement('div');
      pending.className = 'chat-row';
      pending.innerHTML = `<span class="chat-avatar">TA</span><div class="chat-bubble"><span class="chat-who">Assistant</span><span class="muted"></span></div>`;
      pending.querySelector('.muted').textContent = 'Writing the answer… this can take a short while.';
      document.getElementById('tutor-list').appendChild(pending);
      document.getElementById('tutor-list').scrollTop = document.getElementById('tutor-list').scrollHeight;
      try {
        await API.post(`/ai/materials/${packId}/tutor`, { question, lang: 'en' });
        render(await API.get(`/ai/materials/${packId}/tutor`));
      } catch (err) {
        API.toast(err.message, 'err');
        pending.querySelector('.muted').textContent = `Could not answer: ${err.message}. Press send again to retry your question.`;
      }
      button.disabled = false;
    };
    document.getElementById('tutor-send').addEventListener('click', send);
    document.getElementById('tutor-q').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); send(); }
    });
  }

  // ---- practice tab (Duolingo-style) ----

  let practice = null;

  function initPractice() {
    const hw = homework;
    const ex = exam;
    const hwDone = hw ? hw.attempted : true;
    const exDone = ex ? ex.attempted : true;
    const hwTotal = hw ? hw.questions.length : 0;
    const exTotal = ex ? ex.questions.length : 0;
    practice = {
      phase: 'start',
      hw: hw, ex: ex,
      hwDone: hwDone, exDone: exDone,
      hwTotal: hwTotal, exTotal: exTotal,
      current: null, index: 0, answers: {}, feedback: null,
      hwResult: null, exResult: null,
    };
  }

  function inputHTML(q, idx) {
    const n = idx + 1;
    if (q.type === 'true_false') {
      return `<div class="practice-choices">
        <label class="pc-choice"><input type="radio" name="p${n}" value="True" /><span>True</span></label>
        <label class="pc-choice"><input type="radio" name="p${n}" value="False" /><span>False</span></label>
      </div>`;
    }
    if (q.type === 'multiple_choice') {
      const opts = Array.isArray(q.options) ? q.options : [];
      return `<div class="practice-choices">
        ${opts.map((o) => `<label class="pc-choice"><input type="radio" name="p${n}" value="${esc(o)}" /><span>${esc(o)}</span></label>`).join('')}
      </div>`;
    }
    return `<input type="text" class="practice-answer-input" name="p${n}" placeholder="${q.type === 'complete' ? 'Fill in the blank…' : 'Type your answer…'}" autocomplete="off" />`;
  }

  function practiceTab() {
    if (!isStudent) {
      return `<div class="panel-card"><h2>Practice</h2><p class="muted">The practice mode is for students — staff see this panel instead.</p></div>`;
    }
    if (!practice) initPractice();
    const p = practice;

    if (p.phase === 'start') return practiceStart(p);
    if (p.phase === 'question') return practiceQuestion(p);
    if (p.phase === 'quiz-result') return practiceQuizResult(p);
    if (p.phase === 'done') return practiceDone(p);
    return '<div class="panel-card"><p class="muted">Loading…</p></div>';
  }

  function practiceStart(p) {
    const bothDone = p.hwDone && p.exDone;
    const rows = [];
    if (p.hw) rows.push(`<div class="info-row"><span class="label">Homework</span><span class="value">${p.hwTotal} questions${p.hwDone ? ' ✓' : ''}</span></div>`);
    if (p.ex) rows.push(`<div class="info-row"><span class="label">Exam</span><span class="value">${p.exTotal} questions · ${EXAM_MINUTES} min${p.exDone ? ' ✓' : ''}</span></div>`);
    if (!p.hw && !p.ex) rows.push('<div class="info-row"><span class="label">No practice available yet</span><span class="value"></span></div>');

    const hwBtn = p.hw && !p.hwDone ? `<button class="btn btn-primary big-btn" id="start-hw">Start homework — ${p.hwTotal} questions</button>` : '';
    const exBtn = p.ex && !p.exDone ? `<button class="btn btn-blue big-btn" id="start-ex" style="margin-top:.6rem">Start exam — ${p.exTotal} questions · ${EXAM_MINUTES} min</button>` : '';
    const doneMsg = bothDone ? '<div class="badge-pass" style="margin-top:1rem;display:inline-block">Lesson completed</div>' : '';
    const practiceExamBtn = bothDone ? `<div class="practice-create-exam">
      <p>Want to test yourself again? Create a practice run — it won’t affect your gradebook or points.</p>
      <button class="btn btn-blue" id="create-practice-exam">Create a practice exam</button>
    </div>` : '';

    return `<div class="panel-card practice-card">
      <div class="practice-start">
        <h2>Practice this lesson</h2>
        <div style="margin-top:1rem;text-align:left">${rows.join('')}</div>
        ${doneMsg}
        ${practiceExamBtn || ''}
        ${hwBtn}
        ${exBtn}
        ${bothDone ? '<p class="muted" style="margin-top:1rem">You\u2019ve completed everything for this lesson.</p>' : ''}
        ${!p.hw && !p.ex ? '<p class="muted" style="margin-top:1rem">The teacher hasn\u2019t published practice for this lesson yet.</p>' : ''}
      </div>
    </div>`;
  }

  function practiceQuestion(p) {
    const quiz = p.current === 'hw' ? p.hw : p.ex;
    const q = quiz.questions[p.index];
    const total = quiz.questions.length;
    const pct = Math.round((p.index / total) * 100);
    const label = p.current === 'hw' ? 'Homework' : `Exam paper ${quiz.variant || 'A'}`;

    const fb = p.feedback;
    const fbHtml = fb ? `<div class="practice-feedback show ${fb.correct ? 'correct' : 'wrong'}">
      <div class="fb-head">${fb.correct ? '✓ Correct!' : '✗ Not quite'}</div>
      ${!fb.correct ? `<div class="fb-body">Correct answer: <strong>${esc(fb.key)}</strong></div>` : ''}
    </div>` : '';

    const bottomBtn = fb
      ? `<button class="btn btn-primary" id="practice-continue">Continue</button>`
      : `<button class="btn btn-primary" id="practice-check" disabled>Check</button>`;

    return `<div class="panel-card practice-card">
      <div class="practice-topbar">
        <button class="close" id="practice-close" title="Exit practice">✕</button>
        <div class="practice-progress"><div class="fill" style="width:${pct}%"></div></div>
        <span style="font-size:.82rem;color:var(--muted);font-weight:600;white-space:nowrap">${p.index + 1} / ${total}</span>
      </div>
      <div class="practice-type-tag">${label} · ${q.type === 'short' ? 'Short answer' : q.type === 'true_false' ? 'True or false' : q.type === 'multiple_choice' ? 'Multiple choice' : 'Complete the sentence'}</div>
      <div class="practice-question">${esc(q.prompt)}</div>
      ${inputHTML(q, p.index)}
      ${fbHtml}
      <div class="practice-bottombar">${bottomBtn}</div>
      <p class="practice-hint">${fb ? 'Press Continue to go to the next question.' : 'Answer the question, then press Check.'}</p>
    </div>`;
  }

  function practiceQuizResult(p) {
    const quiz = p.current === 'hw' ? p.hw : p.ex;
    const label = p.current === 'hw' ? 'Homework' : 'Exam';
    const result = p.current === 'hw' ? p.hwResult : p.exResult;
    const pct = result.percent;
    const passed = p.current === 'hw' ? result.fullMarks : result.passed;

    return `<div class="panel-card practice-card">
      <div class="practice-done">
        <h2>${label} — ${passed ? 'Passed!' : 'Result'}</h2>
        <div class="score">${result.score}/${result.maxScore} (${pct}%)</div>
        <p class="sub">${result.earnedPoints > 0 ? `+${result.earnedPoints} points earned` : 'No points this time'}</p>
        ${p.current === 'ex' ? '<p class="muted">The grade is recorded in your gradebook.</p>' : ''}
        ${result.learningTip ? `<p class="muted" style="margin-top:.5rem">Teacher tip: ${result.learningTip}</p>` : ''}
      </div>
      <div class="practice-bottombar" style="justify-content:center">
        ${nextActionButton(p)}
      </div>
    </div>`;
  }

  function nextActionButton(p) {
    if (p.current === 'hw' && p.ex && !p.exDone) {
      return `<button class="btn btn-blue" id="practice-next">Start the exam →</button>`;
    }
    return `<button class="btn btn-primary" id="practice-done-btn">Back to the lesson</button>`;
  }

  function practiceDone(p) {
    return `<div class="panel-card practice-card">
      <div class="practice-done">
        <h2>Lesson complete! 🎉</h2>
        <p class="sub">You finished all the practice for this lesson.</p>
        ${p.hwResult ? `<p class="sub">Homework: ${p.hwResult.score}/${p.hwResult.maxScore}</p>` : ''}
        ${p.exResult ? `<p class="sub">Exam: ${p.exResult.score}/${p.exResult.maxScore} (${p.exResult.percent}%)</p>` : ''}
      </div>
      <div class="practice-bottombar" style="justify-content:center">
        <a class="btn btn-primary" href="subjects.html">Back to subjects</a>
      </div>
    </div>`;
  }

  // ---- practice wiring ----

  function wirePractice() {
    if (!isStudent || !practice) return;
    const p = practice;

    const close = document.getElementById('practice-close');
    if (close) close.addEventListener('click', () => { p.phase = 'start'; p.feedback = null; render(); });

    const choices = panel.querySelectorAll('.pc-choice input');
    const checkBtn = document.getElementById('practice-check');
    if (choices.length && checkBtn) {
      choices.forEach((c) => c.addEventListener('change', () => {
        checkBtn.disabled = false;
        panel.querySelectorAll('.pc-choice').forEach((l) => l.classList.remove('selected'));
        c.closest('label').classList.add('selected');
      }));
    }

    const textInput = panel.querySelector('.practice-answer-input');
    if (textInput && checkBtn) {
      textInput.addEventListener('input', () => { checkBtn.disabled = !textInput.value.trim(); });
      textInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !checkBtn.disabled) { e.preventDefault(); checkBtn.click(); }
      });
      textInput.focus();
    }

    const check = document.getElementById('practice-check');
    if (check) check.addEventListener('click', () => {
      const quiz = p.current === 'hw' ? p.hw : p.ex;
      const q = quiz.questions[p.index];
      const n = p.index + 1;
      let given = '';
      if (q.type === 'true_false' || q.type === 'multiple_choice') {
        const sel = panel.querySelector(`input[name="p${n}"]:checked`);
        given = sel ? sel.value : '';
      } else {
        const inp = panel.querySelector(`input[name="p${n}"]`);
        given = inp ? inp.value.trim() : '';
      }
      p.answers[n] = given;
      check.style.display = 'none';

      // server-side check: one answer at a time, key never leaves the server
      API.post(`/quizzes/${quiz.id}/check-answer`, { questionIndex: p.index, answer: given })
        .then((result) => {
          p.feedback = { correct: result.correct, key: result.key, given };
          render();
        })
        .catch((err) => {
          API.toast(err.message, 'err');
          check.style.display = '';
        });
      // hide the input so the feedback is the focus
      const inpEl = panel.querySelector('.practice-answer-input');
      if (inpEl) { inpEl.style.display = 'none'; }
      render();
    });

    const cont = document.getElementById('practice-continue');
    if (cont) cont.addEventListener('click', async () => {
      const quiz = p.current === 'hw' ? p.hw : p.ex;
      const total = quiz.questions.length;
      p.feedback = null;
      p.index += 1;

      if (p.index < total) {
        render();
        return;
      }
      cont.disabled = true;
      const answers = {};
      quiz.questions.forEach((q, i) => { answers[i + 1] = p.answers[i + 1] ?? ''; });

      if (p.practiceMode) {
        // practice mode: score locally, no server submission
        const norm = (t) => String(t ?? '').toLowerCase().trim();
        let score = 0;
        quiz.questions.forEach((q, i) => {
          const keyAlt = String(q.answer || '').split('|').map((k) => norm(k));
          const given = norm(answers[i + 1] ?? '');
          let hit = keyAlt.includes(given);
          if (q.type === 'true_false') {
            const isT = ['true', 't', 'yes'].includes(given);
            const isF = ['false', 'f', 'no'].includes(given);
            hit = keyAlt.includes(isT ? 'true' : isF ? 'false' : given);
          }
          if (hit) score += Number(q.points) || 1;
        });
        const maxScore = quiz.questions.reduce((sum, q) => sum + (Number(q.points) || 1), 0);
        const pct = maxScore ? Math.round((score / maxScore) * 100) : 0;
        const result = { score, maxScore, percent: pct, earnedPoints: 0, fullMarks: score === maxScore, passed: pct >= 80 };
        if (p.current === 'hw') { p.hwResult = result; p.hwDone = true; }
        else { p.exResult = result; p.exDone = true; }
        p.phase = 'quiz-result';
        render();
        cont.disabled = false;
        return;
      }

      try {
        const result = await API.post(`/quizzes/${quiz.id}/attempts`, { answers });
        if (p.current === 'hw') { p.hwResult = result; p.hwDone = true; }
        else { p.exResult = result; p.exDone = true; examLock.end(); }
        p.phase = 'quiz-result';
        render();
      } catch (err) {
        API.toast(err.message, 'err');
        p.phase = 'start';
        render();
      }
      cont.disabled = false;
    });

    const createExam = document.getElementById('create-practice-exam');
    if (createExam) createExam.addEventListener('click', () => {
      // reset the practice state for a fresh run — no server submission
      p.hwDone = false;
      p.exDone = false;
      p.hwResult = null;
      p.exResult = null;
      p.current = 'hw';
      p.index = 0;
      p.answers = {};
      p.feedback = null;
      p.phase = 'question';
      p.practiceMode = true;
      API.toast('Practice exam started — your real results won’t change', 'info');
      render();
    });

    const startHw = document.getElementById('start-hw');
    if (startHw) startHw.addEventListener('click', () => {
      p.current = 'hw';
      p.index = 0;
      p.answers = {};
      p.feedback = null;
      p.phase = 'question';
      render();
    });

    const startEx = document.getElementById('start-ex');
    if (startEx) startEx.addEventListener('click', () => {
      examLock.start(p.ex.id);
      p.current = 'ex';
      p.index = 0;
      p.answers = {};
      p.feedback = null;
      p.phase = 'question';
      render();
    });

    const next = document.getElementById('practice-next');
    if (next) next.addEventListener('click', () => {
      p.current = 'ex';
      p.index = 0;
      p.answers = {};
      p.feedback = null;
      p.phase = 'start';
      render();
    });

    const doneBtn = document.getElementById('practice-done-btn');
    if (doneBtn) doneBtn.addEventListener('click', () => {
      p.phase = 'done';
      render();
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
    } else if (active === 'practice') {
      panel.innerHTML = practiceTab();
      wirePractice();
    }
    window.scrollTo({ top: tabsNav.offsetTop - 80, behavior: 'smooth' });
  }

  render();
})();
