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

  // ---- lesson language (English / العربية) ----
  // The switch only changes lesson CONTENT (title, explanation, questions,
  // options); the portal chrome stays as the student set it in the rail.
  let lang = localStorage.getItem('sp_course_lang') === 'ar' ? 'ar' : 'en';
  const isAr = () => lang === 'ar';
  const T = (en, ar) => (isAr() && ar ? ar : en);
  const qPrompt = (q) => T(q.prompt, q.prompt_ar);
  // Arabic options stay index-aligned with the English list, so the radio VALUE
  // is always the English option (what the server grades) and only the label flips.
  const qOptions = (q) => {
    const en = Array.isArray(q.options) ? q.options : [];
    return isAr() && Array.isArray(q.options_ar) && q.options_ar.length === en.length ? q.options_ar : en;
  };
  const qOptionValue = (q, i) => (Array.isArray(q.options) ? q.options[i] : '');

  function applyLanguage() {
    document.getElementById('c-title').textContent = T(pack.title, pack.title_ar) || 'Lesson';
    document.getElementById('c-meta').textContent = isAr()
      ? `${pack.subject_name ? 'المادة: ' + pack.subject_name + ' · ' : ''}المعلّم: ${pack.teacher_name}`
      : `${pack.subject_name ? 'subject: ' + pack.subject_name + ' · ' : ''}teacher: ${pack.teacher_name}`;
    panel.dir = isAr() ? 'rtl' : 'ltr';
    document.querySelectorAll('#lang-switch [data-lang]').forEach((b) => {
      b.classList.toggle('active', b.dataset.lang === lang);
    });
  }

  document.querySelectorAll('#lang-switch [data-lang]').forEach((b) => {
    b.addEventListener('click', () => {
      if (b.dataset.lang === lang) return;
      lang = b.dataset.lang;
      localStorage.setItem('sp_course_lang', lang);
      applyLanguage();
      render();
    });
  });
  applyLanguage();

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
      ? `<a class="btn btn-primary btn-sm" href="${API.authedUrl(`/api/ai/docs/${docs[docs.length - 1].id}/download`)}" target="_blank" rel="noopener">${T('Open the explainer PDF', 'افتح ملف الشرح PDF')}</a>`
      : '';
    return `
      <div class="panel-card">
        <h2>${T('Explained', 'الشرح')}</h2>
        <p class="muted" style="margin:.35rem 0 .8rem">${T('Read the summary first, then open the PDF for the full lesson.', 'اقرأ الملخّص أولًا، ثم افتح ملف الـ PDF للدرس الكامل.')}</p>
        <div class="lesson-summary" style="white-space:pre-wrap">${esc(T(pack.summary, pack.summary_ar) || T('The explainer text comes with the next publish.', 'سيظهر شرح الدرس بعد النشر.'))}</div>
        ${topics ? `<div style="margin-top:.7rem">${topics}</div>` : ''}
        ${docLinks ? `<div style="margin-top:.9rem">${docLinks}</div>` : ''}
        ${isOwner && !(docs || []).length
          ? `<button class="btn btn-ghost" id="gen-pdf" style="margin-top:.9rem">${T('Generate the explainer PDF', 'أنشئ ملف الشرح PDF')}</button>`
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
        <p class="muted" style="margin-bottom:.7rem">Ask anything about this lesson — or photograph a page of your book and it explains it for you.</p>
        <div class="msg-list chat-flow" id="tutor-list"></div>
        <div class="chat-composer">
          <input type="text" id="tutor-q" placeholder="Ask about this lesson…" autocomplete="off" />
          <button type="button" class="btn btn-ghost btn-sm" id="tutor-photo-btn" title="Photograph a lesson page">Photo</button>
          <input type="file" id="tutor-photo-file" accept="image/*" hidden />
          <button class="btn btn-primary" id="tutor-send">Send</button>
        </div>
        <p class="practice-hint" id="tutor-photo-note" hidden></p>
      </div>`;
  }

  function wireAiTab() {
    if (!isStudent) return;
    const listBox = document.getElementById('tutor-list');
    if (!listBox) return;
    let pendingImage = null;
    const photoBtn = document.getElementById('tutor-photo-btn');
    const photoFile = document.getElementById('tutor-photo-file');
    const photoNote = document.getElementById('tutor-photo-note');
    if (photoBtn && photoFile) {
      photoBtn.addEventListener('click', () => photoFile.click());
      photoFile.addEventListener('change', async () => {
        const f = photoFile.files[0];
        if (!f) return;
        try {
          pendingImage = await API.imageToDataUrl(f);
          photoNote.hidden = false;
          photoNote.textContent = 'Photo attached — it will be read and explained. Press Send.';
        } catch {
          API.toast('Could not read that photo', 'err');
        }
      });
    }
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
      if (!question && !pendingImage) return;
      input.value = '';
      button.disabled = true;
      const sentText = question || '[sent a photo of a lesson page]';
      render((await API.get(`/ai/materials/${packId}/tutor`)).concat([{ role: 'student', text: sentText, created_at: '…sent' }]));
      const pending = document.createElement('div');
      pending.className = 'chat-row';
      pending.innerHTML = `<span class="chat-avatar">TA</span><div class="chat-bubble"><span class="chat-who">Assistant</span><span class="muted"></span></div>`;
      pending.querySelector('.muted').textContent = pendingImage
        ? 'Reading the photo and writing the explanation… this can take a short while.'
        : 'Writing the answer… this can take a short while.';
      document.getElementById('tutor-list').appendChild(pending);
      document.getElementById('tutor-list').scrollTop = document.getElementById('tutor-list').scrollHeight;
      try {
        await API.post(`/ai/materials/${packId}/tutor`, { question, lang: 'en', image: pendingImage });
        pendingImage = null;
        photoNote.hidden = true;
        photoFile.value = '';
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

  const TYPE_TAG = {
    diagram: 'Geometry / diagram',
    equation: 'Math equation',
    short: 'Short answer',
    true_false: 'True or false',
    multiple_choice: 'Multiple choice',
    complete: 'Complete the sentence',
  };
  const AR_TYPE_TAG = {
    diagram: 'هندسة / رسم',
    equation: 'معادلة رياضية',
    short: 'إجابة قصيرة',
    true_false: 'صح أم خطأ',
    multiple_choice: 'اختيار من متعدد',
    complete: 'أكمل الجملة',
  };
  // typed questions can be answered from pen and paper — a photo is read by the AI
  const PHOTO_TYPES = ['short', 'complete', 'diagram', 'equation'];

  function inputHTML(q, idx) {
    const n = idx + 1;
    if (q.type === 'true_false') {
      return `<div class="practice-choices">
        <label class="pc-choice"><input type="radio" name="p${n}" value="True" /><span>${T('True', 'صح')}</span></label>
        <label class="pc-choice"><input type="radio" name="p${n}" value="False" /><span>${T('False', 'خطأ')}</span></label>
      </div>`;
    }
    if (q.type === 'multiple_choice') {
      const labels = qOptions(q);
      return `<div class="practice-choices">
        ${labels.map((o, i) => `<label class="pc-choice"><input type="radio" name="p${n}" value="${esc(qOptionValue(q, i))}" /><span>${esc(o)}</span></label>`).join('')}
      </div>`;
    }
    const placeholder = q.type === 'complete'
      ? T('Fill in the blank…', 'أكمل الفراغ…')
      : q.type === 'equation'
        ? T('Your answer (a number or value)…', 'إجابتك (رقم أو قيمة)…')
        : T('Type your answer…', 'اكتب إجابتك…');
    const photo = PHOTO_TYPES.includes(q.type)
      ? `<div class="practice-photo-row">
          <input type="text" class="practice-answer-input" name="p${n}" placeholder="${placeholder}" autocomplete="off" />
          <button type="button" class="btn btn-ghost btn-sm" id="practice-photo-btn" title="${T('Answer on paper', 'أجب على ورقة')}">${T('Photo answer', 'إجابة بصورة')}</button>
          <input type="file" id="practice-photo-file" accept="image/*" hidden />
        </div>
        <p class="practice-hint">${T('Wrote it on paper? Press Photo answer and the AI reads your handwriting.', 'كتبتها على ورقة؟ اضغط «إجابة بصورة» وسيقرأ الذكاء الاصطناعي خطّك.')}</p>`
      : `<input type="text" class="practice-answer-input" name="p${n}" placeholder="${placeholder}" autocomplete="off" />`;
    return photo;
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
    if (p.hw) rows.push(`<div class="info-row"><span class="label">${T('Homework', 'الواجب')}</span><span class="value">${p.hwTotal} ${T('questions', 'سؤالًا')}${p.hwDone ? ' ✓' : ''}</span></div>`);
    if (p.ex) rows.push(`<div class="info-row"><span class="label">${T('Exam', 'الامتحان')}</span><span class="value">${p.exTotal} ${T('questions', 'سؤالًا')} · ${EXAM_MINUTES} ${T('min', 'دقيقة')}${p.exDone ? ' ✓' : ''}</span></div>`);
    if (!p.hw && !p.ex) rows.push(`<div class="info-row"><span class="label">${T('No practice available yet', 'لا يوجد تدريب متاح بعد')}</span><span class="value"></span></div>`);

    const hwBtn = p.hw && !p.hwDone ? `<button class="btn btn-primary big-btn" id="start-hw">${T(`Start homework — ${p.hwTotal} questions`, `ابدأ الواجب — ${p.hwTotal} سؤالًا`)}</button>` : '';
    const exBtn = p.ex && !p.exDone ? `<button class="btn btn-blue big-btn" id="start-ex" style="margin-top:.6rem">${T(`Start exam — ${p.exTotal} questions · ${EXAM_MINUTES} min`, `ابدأ الامتحان — ${p.exTotal} سؤالًا · ${EXAM_MINUTES} دقيقة`)}</button>` : '';
    const doneMsg = bothDone ? `<div class="badge-pass" style="margin-top:1rem;display:inline-block">${T('Lesson completed', 'اكتمل الدرس')}</div>` : '';
    const practiceExamBtn = bothDone ? `<div class="practice-create-exam">
      <p>${T('Want to test yourself again? Create a practice run — it won’t affect your gradebook or points.', 'تريد اختبار نفسك مرة أخرى؟ ابدأ تدريبًا حرًا — لن يؤثر على درجاتك أو نقاطك.')}</p>
      <button class="btn btn-blue" id="create-practice-exam">${T('Create a practice exam', 'أنشئ امتحانًا تدريبيًا')}</button>
    </div>` : '';

    return `<div class="panel-card practice-card">
      <div class="practice-start">
        <h2>${T('Practice this lesson', 'تدرّب على هذا الدرس')}</h2>
        <div style="margin-top:1rem;text-align:left">${rows.join('')}</div>
        ${doneMsg}
        ${practiceExamBtn || ''}
        ${hwBtn}
        ${exBtn}
        ${bothDone ? `<p class="muted" style="margin-top:1rem">${T('You’ve completed everything for this lesson.', 'أكملت كل شيء في هذا الدرس.')}</p>` : ''}
        ${!p.hw && !p.ex ? `<p class="muted" style="margin-top:1rem">${T('The teacher hasn’t published practice for this lesson yet.', 'لم ينشر المعلّم تدريبات هذا الدرس بعد.')}</p>` : ''}
      </div>
    </div>`;
  }

  function practiceQuestion(p) {
    const quiz = p.current === 'hw' ? p.hw : p.ex;
    const q = quiz.questions[p.index];
    const total = quiz.questions.length;
    const pct = Math.round((p.index / total) * 100);
    const label = p.current === 'hw' ? T('Homework', 'الواجب') : T(`Exam paper ${quiz.variant || 'A'}`, `ورقة الامتحان ${quiz.variant || 'A'}`);

    const fb = p.feedback;
    // the AI meaning pass can take a little while — show it, never a frozen screen
    const fbHtml = p.checking
      ? `<div class="practice-feedback show pending"><div class="fb-head">${T('Checking your answer…', 'جارٍ تصحيح إجابتك…')}</div><div class="fb-body muted">${T('Reading your answer fairly — this can take a few seconds.', 'نقرأ إجابتك بإنصاف — قد يستغرق ذلك ثوانٍ.')}</div></div>`
      : fb ? `<div class="practice-feedback show ${fb.correct ? 'correct' : 'wrong'}">
      <div class="fb-head">${fb.correct ? T('✓ Correct!', '✓ إجابة صحيحة!') : T('✗ Not quite', '✗ ليست صحيحة تمامًا')}</div>
      ${fb.read ? `<div class="fb-body">${T('We read from your paper:', 'قرأنا من ورقتك:')} <strong>${esc(fb.read)}</strong></div>` : ''}
      ${!fb.correct ? `<div class="fb-body">${T('Correct answer:', 'الإجابة الصحيحة:')} <strong>${esc(String(fb.key || '').split('|').join(T('  or  ', '  أو  ')))}</strong></div>` : ''}
      ${fb.explanation ? `<div class="fb-explanation">${esc(fb.explanation)}</div>` : ''}
    </div>` : '';

    const bottomBtn = p.checking
      ? `<button class="btn btn-primary" disabled>${T('Checking…', 'جارٍ التصحيح…')}</button>`
      : fb
      ? `<button class="btn btn-primary" id="practice-continue">${T('Continue', 'متابعة')}</button>`
      : `<button class="btn btn-primary" id="practice-check" disabled>${T('Check', 'تحقّق')}</button>`;

    // render the diagram if the question has one
    const diagramHtml = q.diagram ? `<div class="diagram-container">${renderDiagramSVG(q.diagram)}</div>` : '';

    // book-sourced questions carry a small gold bookmark ribbon on their header,
    // with the exact unit/lesson/page reference in the tooltip
    const bookChip = q.from_book
      ? `<span class="q-bookmark" title="${esc(q.book_ref || T('From the school book', 'من كتاب المدرسة'))}">
           <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M6 2h12a1 1 0 0 1 1 1v18l-7-4.2L5 21V3a1 1 0 0 1 1-1z"/></svg>
           <span>${T('From the book', 'من الكتاب')}</span>
         </span>`
      : '';

    return `<div class="panel-card practice-card">
      <div class="practice-topbar">
        <button class="close" id="practice-close" title="${T('Exit practice', 'إنهاء التدريب')}">✕</button>
        <div class="practice-progress"><div class="fill" style="width:${pct}%"></div></div>
        <span style="font-size:.82rem;color:var(--muted);font-weight:600;white-space:nowrap">${p.index + 1} / ${total}</span>
      </div>
      <div class="practice-qhead">
        <div class="practice-type-tag">${label} · ${T(TYPE_TAG[q.type] || 'Question', AR_TYPE_TAG[q.type] || 'سؤال')}</div>
        ${bookChip}
      </div>
      <div class="practice-question">${esc(qPrompt(q))}</div>
      ${diagramHtml}
      ${inputHTML(q, p.index)}
      ${fbHtml}
      <div class="practice-bottombar">${bottomBtn}</div>
      <p class="practice-hint">${fb ? T('Press Continue to go to the next question.', 'اضغط «متابعة» للانتقال إلى السؤال التالي.') : T('Answer the question, then press Check.', 'أجب عن السؤال ثم اضغط «تحقّق».')}</p>
    </div>`;
  }

  // ---- SVG diagram renderer — draws ANY figure from diagram JSON data ----
  // Priority 1: semantic figure specs {"figure":"triangle","sides":{…}} — built by the
  // geometry.js constraint engine so every angle/length is drawn EXACTLY to scale.
  // Priority 2: raw element lists; legacy triangle data still renders.
  function renderDiagramSVG(diagram) {
    let d;
    try { d = typeof diagram === 'string' ? JSON.parse(diagram) : diagram; } catch { return '<p class="muted">Diagram unavailable</p>'; }
    if (!d) return '';
    if (d.figure && window.Geometry) {
      const W = d.w || 260, H = d.h || 200;
      const els = window.Geometry.build(d, W, H);
      if (els) return renderElementsSVG(d, els, W, H);
    }
    if (Array.isArray(d.elements)) return renderElementsSVG(d, d.elements, d.w || 240, d.h || 180);
    if (Array.isArray(d.vertices)) return renderLegacyTriangle(d);
    return '';
  }

  function renderElementsSVG(spec, elements, W, H) {
    const uid = 'a' + Math.random().toString(36).slice(2, 8);
    const num = (v) => (Array.isArray(v) ? v.map((n) => Number(n) || 0) : [Number(v?.x) || 0, Number(v?.y) || 0]);
    const SHAPE = 'stroke="#c9961c" fill="#fbf3dd" stroke-width="2.5" stroke-linejoin="round"';
    const LINE = 'stroke="#0d1321" stroke-width="2"';

    // angle arc between two arms at a vertex — the interior (smaller) angle
    function angleArc(v, a, b, r) {
      const a1 = Math.atan2(a[1] - v[1], a[0] - v[0]);
      const a2 = Math.atan2(b[1] - v[1], b[0] - v[0]);
      let diff = a2 - a1;
      while (diff <= -Math.PI) diff += 2 * Math.PI;
      while (diff > Math.PI) diff -= 2 * Math.PI;
      const sweep = diff > 0 ? 1 : 0;
      const s = [v[0] + r * Math.cos(a1), v[1] + r * Math.sin(a1)];
      const e = [v[0] + r * Math.cos(a2), v[1] + r * Math.sin(a2)];
      const mid = a1 + diff / 2;
      const lp = [v[0] + (r + 13) * Math.cos(mid), v[1] + (r + 13) * Math.sin(mid)];
      return { path: `M ${s.map((n) => n.toFixed(1))} A ${r} ${r} 0 0 ${sweep} ${e.map((n) => n.toFixed(1))}`, label: lp, a1, diff };
    }

    // true right-angle square marker at a vertex between two arms
    function rightSquare(v, a, b, s = 9) {
      const u1 = unit(sub(a, v)), u2 = unit(sub(b, v));
      const p1 = [v[0] + u1[0] * s, v[1] + u1[1] * s];
      const p2 = [v[0] + (u1[0] + u2[0]) * s, v[1] + (u1[1] + u2[1]) * s];
      const p3 = [v[0] + u2[0] * s, v[1] + u2[1] * s];
      return `M ${p1.map((n) => n.toFixed(1))} L ${p2.map((n) => n.toFixed(1))} L ${p3.map((n) => n.toFixed(1))}`;
    }
    const sub = (p, q) => [p[0] - q[0], p[1] - q[1]];
    const unit = (p) => { const l = Math.hypot(p[0], p[1]) || 1; return [p[0] / l, p[1] / l]; };

    let inner = '';
    for (const el of elements) {
      if (!el || !el.t) continue;
      const color = el.color || null;
      const dash = el.dash ? 'stroke-dasharray="6 4"' : '';
      if (el.t === 'polygon' && Array.isArray(el.pts) && el.pts.length >= 3) {
        const pts = el.pts.map((p) => num(p, true).join(',')).join(' ');
        inner += `<polygon points="${pts}" ${el.fill === false ? `fill="none" stroke="${color || '#c9961c'}" stroke-width="2.5" stroke-linejoin="round"` : SHAPE}/>`;
      } else if ((el.t === 'line' || el.t === 'ray') && el.from && el.to) {
        const f = num(el.from, true), t = num(el.to, true);
        const arrow = el.arrow === 'end' ? `marker-end="url(#${uid})"` : el.arrow === 'start' ? `marker-start="url(#${uid})"` : '';
        inner += `<line x1="${f[0]}" y1="${f[1]}" x2="${t[0]}" y2="${t[1]}" ${LINE} ${color ? `stroke="${color}"` : ''} ${dash} ${arrow}/>`;
        if (el.arrow === 'both') inner = inner.replace(markerOnce(uid), markerBoth(uid));
      } else if (el.t === 'polyline' && Array.isArray(el.pts) && el.pts.length > 1) {
        // dense sampled curve (function graphs) — exact samples joined as a path
        const d = el.pts.map((p, i) => `${i ? 'L' : 'M'} ${num(p)[0].toFixed(1)} ${num(p)[1].toFixed(1)}`).join(' ');
        inner += `<path d="${d}" fill="none" stroke="${color || '#c9961c'}" stroke-width="2.2" ${dash} stroke-linejoin="round"/>`;
      } else if (el.t === 'circle' && el.c && el.r) {
        const c = num(el.c, true);
        inner += `<circle cx="${c[0]}" cy="${c[1]}" r="${Number(el.r)}" ${el.fill === false ? `fill="none" stroke="${color || '#c9961c'}" stroke-width="2.5"` : SHAPE}/>`;
      } else if (el.t === 'rect' && el.from && el.to) {
        const f = num(el.from, true), t = num(el.to, true);
        const x = Math.min(f[0], t[0]), y = Math.min(f[1], t[1]);
        const w = Math.abs(t[0] - f[0]), h = Math.abs(t[1] - f[1]);
        inner += `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${el.fill === false ? `fill="none" stroke="${color || '#c9961c'}" stroke-width="2.5"` : SHAPE}/>`;
      } else if (el.t === 'angle' && el.at && el.b1 && el.b2) {
        const v = num(el.at, true), b1 = num(el.b1, true), b2 = num(el.b2, true);
        const { path } = angleArc(v, b1, b2, 14);
        // label on the interior bisector — always inside the figure
        const u1 = unit(sub(b1, v)), u2 = unit(sub(b2, v));
        const bis = unit([u1[0] + u2[0], u1[1] + u2[1]]);
        const lp = [v[0] + bis[0] * 27, v[1] + bis[1] * 27];
        if (el.square) {
          // a real right angle gets the classic square marker — honest 90°
          inner += `<path d="${rightSquare(v, b1, b2)}" fill="none" stroke="${color || '#d97706'}" stroke-width="1.6"/>`;
        } else {
          inner += `<path d="${path}" fill="none" stroke="${color || '#d97706'}" stroke-width="1.6"/>`;
        }
        if (el.text) inner += `<text x="${lp[0].toFixed(1)}" y="${lp[1].toFixed(1)}" font-family="Segoe UI" font-size="11" fill="${color || '#d97706'}" font-weight="700" text-anchor="middle">${esc(el.text)}</text>`;
      } else if (el.t === 'label') {
        inner += `<text x="${num([el.x, el.y], true)[0]}" y="${num([el.x, el.y], true)[1]}" font-family="Segoe UI" font-size="11.5" fill="${color || '#0d1321'}" font-weight="700" text-anchor="middle">${esc(String(el.text ?? ''))}</text>`;
      } else if (el.t === 'point' && el.at) {
        const p = num(el.at, true);
        inner += `<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="${color || '#0d1321'}"/>`;
        if (el.label) {
          const lx = p[0] + (el.dx || 0), ly = p[1] + (el.dy ?? -10);
          inner += `<text x="${lx}" y="${ly}" font-family="Segoe UI" font-size="12" fill="${color || '#0d1321'}" font-weight="700" text-anchor="middle">${esc(el.label)}</text>`;
        }
      }
    }

    // faint blueprint dot grid behind the figure — technical-drawing feel
    const grid = spec.grid === false ? '' : `<pattern id="${uid}-grid" width="16" height="16" patternUnits="userSpaceOnUse">
      <circle cx="8" cy="8" r="0.9" fill="#c9961c" opacity="0.14"/>
    </pattern><rect width="${W}" height="${H}" fill="url(#${uid}-grid)"/>`;

    return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <marker id="${uid}" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto" markerUnits="strokeWidth">
          <path d="M0,0 L7,3 L0,6 Z" fill="#0d1321"/>
        </marker>
      </defs>
      ${grid}
      ${inner}
    </svg>`;
  }

  function markerOnce(uid) { return `marker-end="url(#${uid})"`; }
  function markerBoth(uid) { return `marker-start="url(#${uid})" marker-end="url(#${uid})"`; }

  // old triangle-only diagram data (pre-upgrade questions keep their figures)
  function renderLegacyTriangle(d) {
    const { vertices, angleLabels, sideLabels } = d;
    if (!vertices || vertices.length < 3) return '';
    const points = vertices.map((v) => `${v.x},${v.y}`).join(' ');
    let svg = `<svg viewBox="0 0 240 180" xmlns="http://www.w3.org/2000/svg">`;
    svg += `<polygon points="${points}" fill="#fbf3dd" stroke="#c9961c" stroke-width="2.5" stroke-linejoin="round"/>`;
    const cx = vertices.reduce((s, v) => s + v.x, 0) / vertices.length;
    const cy = vertices.reduce((s, v) => s + v.y, 0) / vertices.length;
    vertices.forEach((v) => {
      const dx = v.x - cx, dy = v.y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const lx = v.x + (dx / dist) * 16, ly = v.y + (dy / dist) * 16;
      svg += `<text x="${lx}" y="${ly}" font-family="Segoe UI" font-size="13" fill="#0d1321" font-weight="700" text-anchor="middle">${esc(v.label)}</text>`;
    });
    (angleLabels || []).forEach((al) => {
      const v = vertices[al.vertex];
      if (!v) return;
      const dx = cx - v.x, dy = cy - v.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const lx = v.x + (dx / dist) * 22, ly = v.y + (dy / dist) * 22;
      svg += `<text x="${lx}" y="${ly}" font-family="Segoe UI" font-size="11" fill="#d97706" font-weight="700" text-anchor="middle">${esc(al.text)}</text>`;
      svg += `<circle cx="${v.x}" cy="${v.y}" r="4" fill="none" stroke="#d97706" stroke-width="1.2"/>`;
    });
    (sideLabels || []).forEach((sl) => {
      svg += `<text x="${sl.x}" y="${sl.y}" font-family="Segoe UI" font-size="11" fill="#d4a017" font-weight="700" text-anchor="middle">${esc(sl.text)}</text>`;
    });
    svg += '</svg>';
    return svg;
  }

  function practiceQuizResult(p) {
    const quiz = p.current === 'hw' ? p.hw : p.ex;
    const label = p.current === 'hw' ? T('Homework', 'الواجب') : T('Exam', 'الامتحان');
    const result = p.current === 'hw' ? p.hwResult : p.exResult;
    const pct = result.percent;
    const passed = p.current === 'hw' ? result.fullMarks : result.passed;
    const wrongCount = (result.results || []).filter((r) => !r.correct).length;

    return `<div class="panel-card practice-card">
      <div class="practice-done">
        <h2>${label} — ${passed ? T('Passed!', 'ناجح!') : T('Result', 'النتيجة')}</h2>
        <div class="score" id="practice-score">${result.score}/${result.maxScore} (${pct}%)</div>
        <p class="sub" id="practice-points">${result.earnedPoints > 0 ? T(`+${result.earnedPoints} points earned`, `+${result.earnedPoints} نقطة`): T('No points this time', 'لا نقاط هذه المرة')}</p>
        ${p.current === 'ex' ? `<p class="muted">${T('The grade is recorded in your gradebook.', 'تم تسجيل الدرجة في سجل الدرجات.')}</p>` : ''}
        ${result.learningTip ? `<p class="muted" style="margin-top:.5rem">${T('Teacher tip:', 'ملاحظة المعلّم:')} ${result.learningTip}</p>` : ''}
      </div>
      <div class="practice-analysis" id="practice-analysis">
        ${wrongCount
          ? `<h3>${T('Why your answers were wrong', 'لماذا كانت إجاباتك خاطئة')}</h3>
             <p class="muted">${T('The AI tutor looked at every miss — here is what likely went wrong and the correct way to solve it.', 'راجع المدرّس الذكي كل خطأ — إليك السبب المحتمل والطريقة الصحيحة للحل.')}</p>
             <div id="analysis-list"><p class="muted">${T('Analyzing your mistakes…', 'جارٍ تحليل أخطائك…')}</p></div>`
          : `<p class="muted">${T('Perfect paper — nothing to review!', 'ورقة كاملة — لا شيء لمراجعته!')}</p>`}
      </div>
      <div class="practice-bottombar" style="justify-content:center">
        ${nextActionButton(p)}
      </div>
    </div>`;
  }

  // fills the "why wrong" list after the result screen renders — one AI call,
  // cached server-side; each item gets a "Rethink my answer" regrade button
  async function loadAnalysis(p) {
    const result = p.current === 'hw' ? p.hwResult : p.exResult;
    const list = document.getElementById('analysis-list');
    if (!list || !result?.attemptId) return;
    const wrongIdx = (result.results || []).map((r, i) => (r.correct ? null : i)).filter((v) => v !== null);
    try {
      const { items } = await API.post(`/quizzes/attempts/${result.attemptId}/analyze`, {});
      if (!items.length) {
        list.innerHTML = '<p class="muted">The tutor could not analyze right now — the correct answers are shown above.</p>';
        return;
      }
      p.rethought = p.rethought || {};
      list.innerHTML = items.map((it) => {
        const r = result.results[it.index] || {};
        const done = p.rethought[result.attemptId]?.includes(it.index);
        const shownPrompt = isAr() ? (r.prompt_ar || r.prompt || '') : (r.prompt || '');
        return `<div class="analysis-item ${done ? 'rethought' : ''}" data-idx="${it.index}">
          <div class="ai-q"><strong>Q${it.index + 1}.</strong> ${esc(shownPrompt.slice(0, 140))}</div>
          <div class="ai-line"><span class="ai-badge">Your answer</span> ${esc(r.given || '(blank)')}</div>
          <div class="ai-line"><span class="ai-badge ok">Correct</span> ${esc(r.key || '')}</div>
          ${it.why ? `<div class="ai-why"><strong>What went wrong:</strong> ${esc(it.why)}</div>` : ''}
          ${it.steps ? `<div class="ai-steps">${esc(it.steps)}</div>` : ''}
          <div class="rethink-box">
            ${done
              ? '<span class="muted">Rechecked — the decision stands.</span>'
              : `<button class="btn btn-ghost btn-sm rethink-btn" data-idx="${it.index}">Rethink my answer</button>
                 <form class="rethink-form" hidden data-idx="${it.index}">
                   <textarea rows="2" placeholder="Explain how YOU solved it (optional)…"></textarea>
                   <div class="rethink-actions">
                     <label class="btn btn-ghost btn-sm rethink-photo-label">Attach work photo<input type="file" class="rethink-photo" accept="image/*" hidden /></label>
                     <button type="submit" class="btn btn-blue btn-sm">Ask for a recheck</button>
                   </div>
                   <span class="rethink-file muted"></span>
                 </form>`}
          </div>
        </div>`;
      }).join('');
      wireRethink(p);
    } catch (err) {
      list.innerHTML = `<p class="muted">${esc(err.message)}</p>`;
    }
  }

  function wireRethink(p) {
    const result = p.current === 'hw' ? p.hwResult : p.exResult;
    document.querySelectorAll('.rethink-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        btn.hidden = true;
        document.querySelector(`.rethink-form[data-idx="${btn.dataset.idx}"]`).hidden = false;
      });
    });
    document.querySelectorAll('.rethink-photo').forEach((inp) => {
      inp.addEventListener('change', () => {
        const label = inp.closest('.rethink-form').querySelector('.rethink-file');
        label.textContent = inp.files[0] ? `Attached: ${inp.files[0].name}` : '';
      });
    });
    document.querySelectorAll('.rethink-form').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const idx = Number(form.dataset.idx);
        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        submit.textContent = 'Rechecking…';
        try {
          const photo = form.querySelector('.rethink-photo').files[0];
          const payload = { index: idx, note: form.querySelector('textarea').value.trim() };
          if (photo) payload.image = await imageToDataUrl(photo);
          const out = await API.post(`/quizzes/attempts/${result.attemptId}/rethink`, payload);
          p.rethought[result.attemptId] = [...(p.rethought[result.attemptId] || []), idx];
          if (out.overturned) {
            // the mark changed — refresh the score header and this attempt's result
            result.score = out.score;
            result.maxScore = out.maxScore;
            result.percent = out.percent;
            result.passed = out.passed;
            if (result.results?.[idx]) {
              result.results[idx].correct = true;
              result.results[idx].earned = result.results[idx].value;
              result.results[idx].aiGraded = true;
            }
            API.toast(out.explanation || 'You were right — the mark is updated.', 'gold');
            render(); // re-render the result screen with the new score
          } else {
            API.toast(out.explanation || 'We re-checked it — the original mark stands.', 'info');
            const box = form.closest('.rethink-box');
            box.innerHTML = '<span class="muted">Rechecked — the decision stands.</span>';
          }
        } catch (err) {
          API.toast(err.message, 'err');
          submit.disabled = false;
          submit.textContent = 'Ask for a recheck';
        }
      });
    });
  }

  // shrink a photo before upload (fast uploads, small AI payloads)
  function imageToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
          const max = 1024;
          const scale = Math.min(1, max / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function nextActionButton(p) {
    if (p.current === 'hw' && p.ex && !p.exDone) {
      return `<button class="btn btn-blue" id="practice-next">${T('Start the exam →', 'ابدأ الامتحان ←')}</button>`;
    }
    return `<button class="btn btn-primary" id="practice-done-btn">${T('Back to the lesson', 'العودة إلى الدرس')}</button>`;
  }

  function practiceDone(p) {
    return `<div class="panel-card practice-card">
      <div class="practice-done">
        <h2>${T('Lesson complete!', 'اكتمل الدرس!')}</h2>
        <p class="sub">${T('You finished all the practice for this lesson.', 'أكملت كل تدريبات هذا الدرس.')}</p>
        ${p.hwResult ? `<p class="sub">${T('Homework', 'الواجب')}: ${p.hwResult.score}/${p.hwResult.maxScore}</p>` : ''}
        ${p.exResult ? `<p class="sub">${T('Exam', 'الامتحان')}: ${p.exResult.score}/${p.exResult.maxScore} (${p.exResult.percent}%)</p>` : ''}
      </div>
      <div class="practice-bottombar" style="justify-content:center">
        <a class="btn btn-primary" href="subjects.html">${T('Back to subjects', 'العودة إلى المواد')}</a>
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

    // photo answer: the student photographs their handwritten work — the AI reads
    // the writing and grades it (used instead of typing, never alongside it)
    const photoBtn = document.getElementById('practice-photo-btn');
    const photoFile = document.getElementById('practice-photo-file');
    if (photoBtn && photoFile) {
      photoBtn.addEventListener('click', () => photoFile.click());
      photoFile.addEventListener('change', async () => {
        const f = photoFile.files[0];
        if (!f) return;
        p.checking = true;
        render(); // shows the "Checking…" state while the photo uploads
        const quiz = p.current === 'hw' ? p.hw : p.ex;
        try {
          const image = await imageToDataUrl(f);
          const result = await API.post(`/quizzes/${quiz.id}/check-answer-photo`, { questionIndex: p.index, image });
          p.checking = false;
          p.answers[p.index + 1] = result.read || ''; // the transcription is the recorded answer
          p.feedback = { correct: result.correct, key: result.key, read: result.read, explanation: result.explanation, given: result.read };
          render();
        } catch (err) {
          p.checking = false;
          API.toast(err.message, 'err');
          render();
        }
      });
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
      p.checking = true;
      render();
      API.post(`/quizzes/${quiz.id}/check-answer`, { questionIndex: p.index, answer: given })
        .then((result) => {
          p.checking = false;
          p.feedback = {
            correct: result.correct,
            key: result.key, // keys use | for alternatives — show them readably
            given,
            explanation: result.explanation,
          };
          render();
        })
        .catch((err) => {
          p.checking = false;
          API.toast(err.message, 'err');
          render();
        });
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
      // the result screen loads its "why wrong" analysis asynchronously
      if (practice && practice.phase === 'quiz-result' && !practice.practiceMode) loadAnalysis(practice);
    }
    window.scrollTo({ top: tabsNav.offsetTop - 80, behavior: 'smooth' });
  }

  render();
})();
