// tour.js — a per-tier interactive walkthrough. Each tier gets its own route
// through the portal; the spotlight follows the real elements and the tour can
// hop between pages. Runs once per tier, replayable from the sidebar.
(() => {
  if (window.SPTour) return;

  const STATE = 'sp_tour_state';
  const seenKey = (role) => `sp_tour_seen_${role}`;
  const here = () => (location.pathname.split('/').pop() || 'dashboard.html').toLowerCase();
  const S = (page, sel, title, text, action, hint) => ({ page, sel, title, text, action, hint });

  const TOURS = {
    student: [
      S('dashboard.html', '.rail-user', 'This is you',
        'Your name, your tier and your signed <b>member number</b> live here. Everything you do is tied to this account.',
        null,
        'Look under your name — the SP number is your signed member ID.'),
      S('dashboard.html', '.rail-links a[href="subjects.html"]', 'Subjects hold your lessons',
        'Every course pack — explanation, AI tutor, exam and homework — sits inside a subject. No catalog, no clutter.',
        null,
        'Open Subjects from the rail; every card there is a complete lesson pack.'),
      S('dashboard.html', '#recent-lessons', 'Your latest packs',
        'The newest courses for your group appear here. Open one to study, ask the tutor, or sit the exam.',
        null,
        'If this list is empty, your teacher has not published a pack for your group yet.'),
      S('dashboard.html', '.rail-links a[href="wallet.html"]', 'Points you actually feel',
        'Full marks on a paper earn points. Your wallet shows every gain and spend, with the reason written down.',
        null,
        'Points come from graded papers — full marks on homework is the fastest start.'),
      S('dashboard.html', '.rail-links a[href="market.html"]', 'Spend them in the market',
        'Snacks, supplies and better notes. Prices are in points, so studying is the only way to shop.',
        null,
        'The market prices everything in points; cash is never used.'),
      S('reports.html', '#report-form-card', 'Something wrong? Tell HR',
        'Account trouble, a safety worry, an unfair grade — send it privately. HR reads your exact words and replies in the same thread.',
        { label: 'Open the report form', href: 'reports.html' },
        'Write the exact details — HR sees your words, not an AI summary.'),
    ],
    teacher: [
      S('dashboard.html', '.rail-user', 'Your staff account',
        'Your tier and member number. Teachers publish material and see their granted groups only.',
        null,
        'Your member number identifies every lesson you publish.'),
      S('dashboard.html', '.rail-links a[href="teacher.html"]', 'This is your workshop',
        'Teacher Zone is the only place material is created: photograph the lesson, let AI draft the questions, then revise every one before publishing.',
        { label: 'Open Teacher Zone', href: 'teacher.html' },
        'Start with a clear photo of the page; the AI drafts, you make the final call.'),
      S('dashboard.html', '.rail-links a[href="students.html"]', 'Know your classes',
        'The student directory shows group and class placement. Grades stay private — teachers see class averages, not individual scores.',
        null,
        'Use the group and class filters to find a student quickly.'),
      S('dashboard.html', '#recent-lessons', 'What your students see',
        'Published packs appear here for every student in the granted group. Fix a draft before publishing, not after.',
        null,
        'If a pack is missing here, check it was published to your assigned subject.'),
      S('reports.html', '#report-form-card', 'A direct line to HR',
        'Account problems, timetable clashes, payment questions — report them here. The conversation stays in one thread.',
        { label: 'Open the report form', href: 'reports.html' },
        'Keep the thread together so the full history stays in one place.'),
    ],
    admin: [
      S('dashboard.html', '.rail-user', 'The admin seat',
        'Full control of the school. Your member number identifies every action you take.',
        null,
        'Only admins can change roles, placements and school-wide settings.'),
      S('dashboard.html', '.rail-links a[href="admin.html"]', 'Build the school tree',
        'Groups, classes, roster photos, staff accounts and point adjustments all start on the Admin page.',
        null,
        'Create the group first, then add classes inside it.'),
      S('dashboard.html', '.rail-links a[href="students.html"]', 'Place every student',
        'Move students between groups and classes here. Course packs and chats scope off that placement.',
        null,
        'A student sees packs for the group they are placed in.'),
      S('dashboard.html', '#stat-grid', 'School health at a glance',
        'Students, teachers, courses and the school-wide average — the numbers that tell you if the term is on track.',
        null,
        'The average includes every graded exam in the school.'),
      S('dashboard.html', '.rail-links a[href="market.html"]', 'The market',
        'Manage snacks, supplies and notes, and keep prices fair. Students spend points here, not cash.',
        null,
        'Keep prices in points and stock realistic for a school term.'),
      S('reports.html', '#hr-tabs', 'HR handles the people side',
        'Reports reach the HR desk with an AI-cleaned summary and a seriousness sort. You can open the desk too.',
        { label: 'Open the HR desk', href: 'reports.html' },
        'AI sorts the queue, but the unfiltered tab is always there.'),
    ],
    hr: [
      S('dashboard.html', '.rail-user', 'The HR desk',
        'Your tier sits above the day-to-day teaching but below the admin. You own accounts and the report queue.',
        null,
        'HR can reset passwords and read reports, but cannot change grades.'),
      S('dashboard.html', '.rail-links a[href="reports.html"]', 'Every message, two views',
        'The reports desk sorts messages by seriousness using AI. The unfiltered list is always one tab away, because AI can be wrong.',
        { label: 'Open the reports desk', href: 'reports.html' },
        'Check the unfiltered list before acting on an AI summary.'),
      S('reports.html', '#hr-tabs', 'Prioritised, then complete',
        'AI triage gives a cleaned summary and a severity. All messages keeps every word exactly as written — check both before acting.',
        null,
        'A low AI severity does not mean a message is unimportant.'),
      S('hr.html', '#accounts-card', 'Accounts under control',
        'Search any member, filter by role, and issue a fresh password when someone is locked out. Nothing else about the account changes.',
        { label: 'Open accounts', href: 'hr.html' },
        'A password reset changes only the password — never the role.'),
      S('dashboard.html', '.rail-links a[href="chats.html"]', 'Chats, school-made',
        'Every group and class has its own room, and announcements live in them. HR can read and answer without touching grades.',
        null,
        'Announcement rooms are created with each group; you can rename them.'),
    ],
    parent: [
      S('dashboard.html', '.rail-user', 'Your parent account',
        'Linked to your child. You see progress and grades, and nothing else in the school.',
        null,
        'Your account is linked to one child; contact the school if the link is wrong.'),
      S('dashboard.html', '.rail-links a[href="grades.html"]', 'Your child’s results',
        'Every exam and attempt, with the points earned. No surprises at the end of term.',
        { label: 'Open grades', href: 'grades.html' },
        'Open an attempt to see each answer and the AI explanation.'),
      S('reports.html', '#report-form-card', 'Raise a concern',
        'Fees, transport, a problem your child is facing — send it to the HR desk and follow the reply in the same place.',
        { label: 'Open the report form', href: 'reports.html' },
        'Include dates and names so HR can act without a back-and-forth.'),
    ],
  };

  const ROLE_LABEL = { student: 'Student tour', teacher: 'Teacher tour', admin: 'Admin tour', hr: 'HR tour', parent: 'Parent tour' };

  // Cody and Rick — the two chibi guides who walk the tour with you. Inline SVG
  // keeps them crisp at any size and lets CSS blink, bob and track the pointer.
  const GUIDES = {
    cody: {
      name: 'Cody',
      svg: `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="tg-cody-bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#efe3c8"/>
          </linearGradient>
          <linearGradient id="tg-cody-hair" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#1a2340"/><stop offset="1" stop-color="#0b1021"/>
          </linearGradient>
        </defs>
        <circle cx="32" cy="32" r="30" fill="url(#tg-cody-bg)" stroke="#c9961c" stroke-width="1.6"/>
        <path d="M9 62 Q11 45 32 43 Q53 45 55 62 Z" fill="#101830"/>
        <path d="M26 44 L32 52 L38 44" fill="#c9961c" opacity=".9"/>
        <path d="M18 58 Q22 50 32 50 Q42 50 46 58" fill="none" stroke="#c9961c" stroke-width="1.2" opacity=".45"/>
        <rect x="28" y="36" width="8" height="9" rx="4" fill="#e5b184"/>
        <circle cx="13" cy="30" r="4.2" fill="#f2c9a0"/>
        <circle cx="51" cy="30" r="4.2" fill="#f2c9a0"/>
        <ellipse cx="32" cy="27" rx="18.5" ry="19" fill="#f7d6b2"/>
        <path d="M13 27 Q12 7 32 7 Q52 7 51 27 Q48 19 43 16 Q39 21 34 19 Q29 21 25 16 Q19 19 13 27 Z" fill="url(#tg-cody-hair)"/>
        <path d="M17 14 Q23 8 32 8 Q41 8 47 14" fill="none" stroke="#2c3a63" stroke-width="2" stroke-linecap="round" opacity=".8"/>
        <g>
          <rect x="15" y="9" width="34" height="7" rx="3.5" fill="#c9961c"/>
          <rect x="15" y="9" width="34" height="2" rx="1" fill="#f6d789" opacity=".6"/>
          <circle cx="24" cy="12.5" r="4.8" fill="#0b1021" stroke="#f0c24a" stroke-width="1.4"/>
          <circle cx="40" cy="12.5" r="4.8" fill="#0b1021" stroke="#f0c24a" stroke-width="1.4"/>
          <circle cx="22.5" cy="11" r="1.3" fill="#fff" opacity=".85"/>
          <circle cx="38.5" cy="11" r="1.3" fill="#fff" opacity=".85"/>
        </g>
        <g class="guide-eyes">
          <ellipse cx="25" cy="29" rx="5.2" ry="5.8" fill="#fffdf6"/>
          <ellipse cx="39" cy="29" rx="5.2" ry="5.8" fill="#fffdf6"/>
          <g class="guide-pupils">
            <circle cx="26" cy="30" r="3.1" fill="#c9961c"/>
            <circle cx="40" cy="30" r="3.1" fill="#c9961c"/>
            <circle cx="26.6" cy="30.6" r="1.6" fill="#0b1021"/>
            <circle cx="40.6" cy="30.6" r="1.6" fill="#0b1021"/>
            <circle cx="27.3" cy="29.2" r=".9" fill="#fff"/>
            <circle cx="41.3" cy="29.2" r=".9" fill="#fff"/>
          </g>
        </g>
        <path d="M19 23 Q24 21 30 23" fill="none" stroke="#141a2e" stroke-width="1.5" stroke-linecap="round"/>
        <path d="M34 23 Q40 21 45 23" fill="none" stroke="#141a2e" stroke-width="1.5" stroke-linecap="round"/>
        <path d="M32 32 Q30 34 32 35" fill="none" stroke="#d69a72" stroke-width="1.2" stroke-linecap="round"/>
        <path d="M27 38 Q32 42 37 38" fill="none" stroke="#8c4a3a" stroke-width="1.6" stroke-linecap="round"/>
        <ellipse cx="18" cy="35" rx="3" ry="1.5" fill="#e88f8f" opacity=".35"/>
        <ellipse cx="46" cy="35" rx="3" ry="1.5" fill="#e88f8f" opacity=".35"/>
      </svg>`,
    },
    rick: {
      name: 'Rick',
      svg: `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="tg-rick-bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#efe3c8"/>
          </linearGradient>
          <linearGradient id="tg-rick-body" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#fffdf6"/><stop offset="1" stop-color="#e8ddc4"/>
          </linearGradient>
        </defs>
        <circle cx="32" cy="32" r="30" fill="url(#tg-rick-bg)" stroke="#c9961c" stroke-width="1.6"/>
        <ellipse cx="32" cy="58" rx="17" ry="3" fill="#c9961c" opacity=".18"/>
        <rect x="16" y="33" width="32" height="24" rx="11" fill="url(#tg-rick-body)" stroke="#0b1021" stroke-width="1.6"/>
        <rect x="21" y="39" width="22" height="10" rx="5" fill="#0b1021"/>
        <circle cx="32" cy="44" r="3.2" fill="#f0c24a"/>
        <path d="M27 49 Q32 52 37 49" fill="none" stroke="#c9961c" stroke-width="1.4" stroke-linecap="round" opacity=".7"/>
        <rect x="10" y="37" width="6" height="13" rx="3" fill="#d9c9a6" stroke="#0b1021" stroke-width="1.3"/>
        <rect x="48" y="37" width="6" height="13" rx="3" fill="#d9c9a6" stroke="#0b1021" stroke-width="1.3"/>
        <rect x="12" y="8" width="40" height="30" rx="14" fill="url(#tg-rick-body)" stroke="#0b1021" stroke-width="1.6"/>
        <rect x="7" y="18" width="6" height="10" rx="3" fill="#c9961c" stroke="#0b1021" stroke-width="1.2"/>
        <rect x="51" y="18" width="6" height="10" rx="3" fill="#c9961c" stroke="#0b1021" stroke-width="1.2"/>
        <path d="M32 8 L32 3" stroke="#0b1021" stroke-width="2" stroke-linecap="round"/>
        <circle cx="32" cy="3" r="3.2" fill="#f0c24a" stroke="#0b1021" stroke-width="1.2"/>
        <circle cx="31" cy="2" r="1" fill="#fff" opacity=".8"/>
        <rect x="17" y="14" width="30" height="16" rx="8" fill="#0b1021"/>
        <rect x="19" y="16" width="26" height="5" rx="2.5" fill="#1a2340" opacity=".8"/>
        <g class="guide-eyes">
          <g class="guide-pupils">
            <circle cx="26" cy="22" r="3.3" fill="#f0c24a"/>
            <circle cx="38" cy="22" r="3.3" fill="#f0c24a"/>
            <circle cx="27" cy="21" r="1.1" fill="#fff"/>
            <circle cx="39" cy="21" r="1.1" fill="#fff"/>
          </g>
        </g>
        <path d="M27 31 Q32 34 37 31" fill="none" stroke="#0b1021" stroke-width="1.5" stroke-linecap="round"/>
        <circle cx="20" cy="30" r="1.6" fill="#e88f8f" opacity=".35"/>
        <circle cx="44" cy="30" r="1.6" fill="#e88f8f" opacity=".35"/>
      </svg>`,
    },
  };

  const CHEERS = {
    cody: ['You’ve got this.', 'Nice — keep going.', 'I’m right here if you need me.', 'One step at a time.'],
    rick: ['Map checked. All clear.', 'I’ll keep watch.', 'Ready when you are.', 'Nothing gets past me.'],
  };

  let root = null;
  let tip = null;
  let hole = null;
  let activeTarget = null;
  let relayout = null;
  let activeGuide = null;
  let hintOpen = false;
  let guideLook = null;

  const loadState = () => {
    try { return JSON.parse(sessionStorage.getItem(STATE) || 'null'); } catch { return null; }
  };
  const saveState = (st) => sessionStorage.setItem(STATE, JSON.stringify(st));
  const clearState = () => sessionStorage.removeItem(STATE);

  function ensureCss() {
    if (document.querySelector('link[data-sp-tour]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'css/tour.css';
    link.dataset.spTour = '1';
    document.head.appendChild(link);
  }

  function stop(clear = true) {
    if (clear) clearState();
    if (relayout) { window.removeEventListener('scroll', relayout, true); window.removeEventListener('resize', relayout); relayout = null; }
    if (guideLook) { window.removeEventListener('pointermove', guideLook); guideLook = null; }
    if (root) root.remove();
    root = tip = hole = activeTarget = null;
    activeGuide = null;
    hintOpen = false;
    document.removeEventListener('keydown', onKey);
  }

  function finish(st) {
    localStorage.setItem(seenKey(st.role), '1');
    const role = st.role;
    stop(true);
    if (typeof API !== 'undefined' && API.toast) API.toast(`${ROLE_LABEL[role] || 'Tutorial'} complete`, 'ok');
  }

  function onKey(e) {
    const st = loadState();
    if (!st) return;
    if (e.key === 'Escape') { e.preventDefault(); finish(st); }
    if (e.key === 'ArrowRight') { e.preventDefault(); next(st); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); back(st); }
  }

  function next(st) {
    const steps = TOURS[st.role];
    if (st.idx >= steps.length - 1) return finish(st);
    const nextState = { role: st.role, idx: st.idx + 1 };
    saveState(nextState);
    const step = steps[nextState.idx];
    if (step.page !== here()) location.href = step.page;
    else render(nextState);
  }

  function back(st) {
    if (st.idx <= 0) return;
    const nextState = { role: st.role, idx: st.idx - 1 };
    saveState(nextState);
    const step = TOURS[nextState.role][nextState.idx];
    if (step.page !== here()) location.href = step.page;
    else render(nextState);
  }

  function place() {
    if (!tip || !root) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isPhone = vw <= 640;
    const target = activeTarget && document.body.contains(activeTarget) ? activeTarget : null;

    if (!target) {
      hole.classList.add('is-hidden');
      hole.style.width = '0px';
      hole.style.height = '0px';
      if (!isPhone) {
        tip.style.left = Math.max(10, (vw - tip.offsetWidth) / 2) + 'px';
        tip.style.top = Math.max(10, (vh - tip.offsetHeight) / 2) + 'px';
      }
      return;
    }

    const r = target.getBoundingClientRect();
    const pad = 8;
    hole.classList.remove('is-hidden');
    hole.style.left = Math.max(4, r.left - pad) + 'px';
    hole.style.top = Math.max(4, r.top - pad) + 'px';
    hole.style.width = Math.min(vw - 8, r.width + pad * 2) + 'px';
    hole.style.height = Math.min(vh - 8, r.height + pad * 2) + 'px';

    if (isPhone) return; // the stylesheet pins the card to the bottom sheet
    const gap = 14;
    const tipW = tip.offsetWidth;
    const tipH = tip.offsetHeight;
    let left = r.left + r.width / 2 - tipW / 2;
    let top = r.bottom + gap;
    if (top + tipH > vh - 10) top = r.top - tipH - gap;
    if (top < 10) top = Math.min(vh - tipH - 10, r.bottom + gap);
    left = Math.max(10, Math.min(left, vw - tipW - 10));
    tip.style.left = left + 'px';
    tip.style.top = Math.max(10, top) + 'px';
    tip.style.bottom = 'auto';
  }

  function guideLine(name, step) {
    if (name === 'cody') return `Let’s take “${step.title}” together. The gold ring shows where to look.`;
    return `I’ve got the map. “${step.title}” is highlighted — ask me for a hint if you need one.`;
  }

  function cheerLine(name) {
    const list = CHEERS[name] || CHEERS.cody;
    return list[Math.floor(Math.random() * list.length)];
  }

  function setBubble(name, text, hint = false) {
    const bubble = tip.querySelector('.tour-bubble');
    if (!bubble) return;
    bubble.className = `tour-bubble is-${name}${hint ? ' is-hint' : ''}`;
    bubble.innerHTML = `<b>${GUIDES[name].name}</b><span>${text}</span>`;
  }

  function updateHintButton(step) {
    const btn = tip.querySelector('[data-tour-hint]');
    if (!btn) return;
    if (hintOpen) {
      btn.textContent = 'Hide hint';
      btn.classList.add('is-open');
    } else {
      const other = activeGuide === 'cody' ? 'Rick' : 'Cody';
      btn.textContent = `Ask ${other} for a hint`;
      btn.classList.remove('is-open');
    }
  }

  function markGuide(name) {
    tip.querySelectorAll('.tour-guide').forEach((btn) => {
      const on = btn.dataset.guide === name;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function setActiveGuide(name, step) {
    activeGuide = name;
    hintOpen = false;
    markGuide(name);
    setBubble(name, guideLine(name, step));
    updateHintButton(step);
  }

  function toggleHint(step) {
    if (!step.hint) return;
    hintOpen = !hintOpen;
    if (hintOpen) {
      const other = activeGuide === 'cody' ? 'rick' : 'cody';
      markGuide(other);
      setBubble(other, `Hint: ${step.hint}`, true);
    } else {
      markGuide(activeGuide);
      setBubble(activeGuide, guideLine(activeGuide, step));
    }
    updateHintButton(step);
  }

  function render(st) {
    const steps = TOURS[st.role];
    const step = steps[st.idx];
    if (!step) return finish(st);

    ensureCss();
    stop(false);
    saveState(st);

    root = document.createElement('div');
    root.className = 'tour-root';
    root.innerHTML = `
      <div class="tour-hole is-hidden"></div>
      <div class="tour-tip" role="dialog" aria-modal="true" aria-label="Tutorial step">
        <div class="tour-guides" aria-label="Cody and Rick, your tour guides">
          <button class="tour-guide" type="button" data-guide="cody" aria-label="Cody — click for a tip" aria-pressed="false">${GUIDES.cody.svg}</button>
          <div class="tour-bubble" aria-live="polite"></div>
          <button class="tour-guide" type="button" data-guide="rick" aria-label="Rick — click for a tip" aria-pressed="false">${GUIDES.rick.svg}</button>
        </div>
        <div class="tour-kicker"><b>${ROLE_LABEL[st.role] || 'Tutorial'}</b><span>Step ${st.idx + 1} of ${steps.length}</span></div>
        <h3></h3>
        <p></p>
        ${step.hint ? '<button class="tour-hint" type="button" data-tour-hint>Ask for a hint</button>' : ''}
        ${step.action ? `<a class="btn btn-primary tour-action" href="${step.action.href}">${step.action.label}</a>` : ''}
        <div class="tour-dots">${steps.map((_, i) => `<span class="tour-dot ${i === st.idx ? 'is-on' : i < st.idx ? 'is-done' : ''}"></span>`).join('')}</div>
        <div class="tour-actions">
          <button class="btn btn-ghost" type="button" data-tour-back ${st.idx === 0 ? 'disabled' : ''}>Back</button>
          <button class="btn btn-primary" type="button" data-tour-next>${st.idx === steps.length - 1 ? 'Finish' : 'Next'}</button>
          <button class="btn btn-ghost tour-skip" type="button" data-tour-skip>Skip</button>
        </div>
      </div>`;
    document.body.appendChild(root);
    tip = root.querySelector('.tour-tip');
    hole = root.querySelector('.tour-hole');
    tip.querySelector('h3').textContent = step.title;
    tip.querySelector('p').innerHTML = step.text;

    // the two guides: click to switch who is talking, or poke the active one for a cheer
    const guideButtons = [...tip.querySelectorAll('.tour-guide')];
    activeGuide = st.idx % 2 === 0 ? 'cody' : 'rick';
    setActiveGuide(activeGuide, step);
    guideButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const name = btn.dataset.guide;
        if (name === activeGuide && !hintOpen) {
          setBubble(name, cheerLine(name));
          btn.classList.remove('is-cheering');
          void btn.offsetWidth;
          btn.classList.add('is-cheering');
          window.setTimeout(() => btn.classList.remove('is-cheering'), 650);
          return;
        }
        setActiveGuide(name, step);
        btn.classList.remove('is-talking');
        void btn.offsetWidth;
        btn.classList.add('is-talking');
        window.setTimeout(() => btn.classList.remove('is-talking'), 600);
      });
    });
    const hintBtn = tip.querySelector('[data-tour-hint]');
    if (hintBtn) hintBtn.addEventListener('click', () => toggleHint(step));

    // their pupils follow the pointer, so the guides feel alive between clicks
    const pupils = [...root.querySelectorAll('.guide-pupils')];
    guideLook = (e) => {
      pupils.forEach((pupil) => {
        const guide = pupil.closest('.tour-guide');
        if (!guide) return;
        const r = guide.getBoundingClientRect();
        const dx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / 140));
        const dy = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / 120));
        pupil.style.setProperty('--gx', `${(dx * 1.8).toFixed(1)}px`);
        pupil.style.setProperty('--gy', `${(dy * 1.2).toFixed(1)}px`);
      });
    };
    window.addEventListener('pointermove', guideLook, { passive: true });

    tip.querySelector('[data-tour-back]').addEventListener('click', () => back(st));
    tip.querySelector('[data-tour-next]').addEventListener('click', () => next(st));
    tip.querySelector('[data-tour-skip]').addEventListener('click', () => finish(st));
    const action = tip.querySelector('.tour-action');
    if (action) action.addEventListener('click', () => finish(st));

    document.addEventListener('keydown', onKey);

    activeTarget = document.querySelector(step.sel);
    if (activeTarget) {
      activeTarget.scrollIntoView({ block: 'center', inline: 'nearest' });
      requestAnimationFrame(() => requestAnimationFrame(place));
    } else {
      place();
    }

    relayout = () => requestAnimationFrame(place);
    window.addEventListener('scroll', relayout, true);
    window.addEventListener('resize', relayout);
    setTimeout(place, 260); // after smooth scrolling settles
  }

  function resume() {
    const st = loadState();
    if (!st || !TOURS[st.role]) return;
    const step = TOURS[st.role][st.idx];
    if (!step) return stop(true);
    if (step.page !== here()) return stop(true); // the member left the tour route
    render(st);
  }

  function start(role, replay = false) {
    const me = typeof API !== 'undefined' ? API.user() : null;
    const r = TOURS[role] ? role : me?.role;
    if (!TOURS[r]) return;
    if (replay) localStorage.removeItem(seenKey(r));
    const st = { role: r, idx: 0 };
    saveState(st);
    if (here() === 'dashboard.html') render(st);
    else location.href = 'dashboard.html';
  }

  window.SPTour = { start, stop: () => stop(true) };

  const boot = () => {
    const me = typeof API !== 'undefined' ? API.user() : null;
    const st = loadState();
    // a half-finished tour from another account must not hijack this one
    if (st && me && st.role !== me.role) clearState();
    else if (st) return resume();
    if (!me || !TOURS[me.role]) return;
    if (here() !== 'dashboard.html') return;
    if (localStorage.getItem(seenKey(me.role))) return;
    // start immediately: background tabs throttle timers, and the tour doesn't
    // need the dashboard's cards to exist yet
    start(me.role, false);
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
