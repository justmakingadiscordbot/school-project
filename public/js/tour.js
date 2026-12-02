// tour.js — a per-tier interactive walkthrough. Each tier gets its own route
// through the portal; the spotlight follows the real elements and the tour can
// hop between pages. Runs once per tier, replayable from the sidebar.
(() => {
  if (window.SPTour) return;

  const STATE = 'sp_tour_state';
  const seenKey = (role) => `sp_tour_seen_${role}`;
  const here = () => (location.pathname.split('/').pop() || 'dashboard.html').toLowerCase();
  const pageOf = (p) => String(p || '').split('#')[0];
  // the rail turns into a drawer at this width — the tour must open it to point at links
  const isPhone = () => window.matchMedia('(max-width: 960px)').matches;
  const S = (page, sel, title, text, action, hint, opts = {}) => ({ page, sel, title, text, action, hint, ...opts });
  // a step can be phone-only, or need a real lesson pack (fetched at tour start)
  const stepsFor = (st) => (TOURS[st.role] || []).filter(
    (s) => (!s.phoneOnly || isPhone()) && (!s.pack || !!st.packId)
  );

  const TOURS = {
    student: [
      S('dashboard.html', '.rail-user', 'This is you',
        'Your name, your tier and your signed <b>member number</b> live here. Everything you do is tied to this account.',
        null,
        'Look under your name — the SP number is your signed member ID.'),
      S('dashboard.html', '.rail-links', 'Your whole school in one rail',
        'Every section is here: Dashboard, Subjects, AI Assistant, Chats, Wallet, Market and Reports. The rail stays put while the page changes.',
        null,
        'On a phone the rail hides behind the menu button — tap it any time.'),
      S('dashboard.html', '.rail-links a[href="subjects.html"]', 'Subjects hold your lessons',
        'Every course pack — explanation, AI tutor, exam and homework — sits inside a subject. No catalog, no clutter.',
        null,
        'Open Subjects from the rail; each card is a subject your school teaches.'),
      S('dashboard.html', '#recent-lessons', 'Your latest lessons',
        'The newest packs for your group appear here. Open one to study, ask the tutor, or sit the exam.',
        null,
        'If this list is empty, your teacher has not published a pack for your group yet.'),
      S('subjects.html', '#subjects-grid', 'Pick a subject',
        'Each card is one subject, its teacher and how many lessons are inside. Subjects are shared by the whole school.',
        null,
        'Tap a subject card to open its lessons.'),
      S('subjects.html', '.pack-card', 'Inside a subject',
        'Lessons show as <b>solved</b> when you answer them and <b>completed</b> once you finish BOTH the homework and the exam.',
        null,
        'A lesson is complete only when homework and exam are both done.'),
      S('course.html#m={pack}', '#ctabs', 'The lesson pack',
        'Every lesson opens as a pack with three tabs: <b>Explanation</b>, <b>Practice</b> (exam + homework) and the <b>AI assistant</b>.',
        null,
        'Use the tabs to move between reading, practice and asking.',
        { pack: true }),
      S('course.html#m={pack}', '#cpanel', 'Explanation',
        'The lesson summary plus a printable study-notes PDF your teacher generated — read it before practice.',
        null,
        'The PDF is made for printing; it works on a phone too.',
        { pack: true }),
      S('course.html#m={pack}', '.ctab[data-tab="practice"]', 'Exam and homework',
        'The <b>exam</b> is 10 questions with a 20-minute timer and your own shuffled paper. <b>Homework</b> is 15 questions, due on a date, and full marks earn points.',
        null,
        'Exams pass at 80%. Homework is blocked after its due date.',
        { pack: true }),
      S('course.html#m={pack}', '.ctab[data-tab="ai"]', 'The lesson tutor',
        'Ask about this lesson only — it knows the material and your answers. Stuck on paper? Photograph your handwriting and it reads it.',
        null,
        'The tutor is locked while an exam is open.',
        { pack: true }),
      S('assistant.html', '#chat-panel', 'Your study coach',
        'A cross-course AI that knows your weak topics from past papers. Ask “what should I study?” and it starts with your weakest area.',
        null,
        'The coach gets sharper every time you take a paper.'),
      S('assistant.html', '#coach-form', 'Ask anything — or send a photo',
        'Type a question, or attach a photo of a lesson page or your handwritten work and it will read and explain it.',
        null,
        'Photos of messy handwriting are fine — it transcribes them.'),
      S('chats.html', '#room-list', 'School rooms',
        'Your school makes every room: each group gets an announcement room and each class gets its own chat. Students cannot create rooms.',
        null,
        'Announcements live inside the group room — there is no separate News tab.'),
      S('chats.html', '#chat-panel', 'Talk it out',
        'Open a room and send a message. Announcements from staff, class chat and questions to classmates all happen here.',
        null,
        'Rooms are read by everyone in that group or class — keep it school-friendly.'),
      S('wallet.html', '.stat-grid', 'Your points',
        'Points are earned on papers — full marks on homework is the fastest start. This is your running balance.',
        null,
        'Points are for students only; staff do not earn them.'),
      S('wallet.html', '#ledger', 'Every point tracked',
        'Each gain and spend is listed with the reason and date. Nothing moves silently.',
        null,
        'Check the reason column if a balance looks wrong.'),
      S('market.html', '#market-grid', 'Spend them in the market',
        'Snacks, supplies and better notes. Prices are in points, so studying is the only way to shop.',
        null,
        'The market prices everything in points; cash is never used.'),
      S('reports.html', '#report-form-card', 'Something wrong? Tell HR',
        'Account trouble, a safety worry, an unfair grade — send it privately. HR reads your exact words and replies in the same thread.',
        { label: 'Open the report form', href: 'reports.html' },
        'Write the exact details — HR sees your words, not an AI summary.'),
      S('dashboard.html', '#rail-logout', 'Log out safely',
        'Use Log out on a shared phone. <b>Replay tutorial</b> sits right above it whenever you want this walkthrough again.',
        null,
        'Logging out clears the session on this device.'),
      S('dashboard.html', '#rail-fab', 'Menu on your phone',
        'On a phone the rail hides behind this button. Tap it to open the menu, tap outside to close it.',
        null,
        'The menu button is always top-left on a phone.',
        { phoneOnly: true }),
    ],
    teacher: [
      S('dashboard.html', '.rail-user', 'Your staff account',
        'Your name, your <b>teacher</b> tier and your signed <b>member number</b>. Every pack you publish is stamped with that number.',
        null,
        'Check the role line here first if a page looks different from a colleague’s.'),
      S('dashboard.html', '.rail-links', 'Your whole teaching workspace',
        'One rail: Dashboard, Subjects, Teacher Zone, Chats, Students and Report a problem. The rail never moves between pages.',
        null,
        'On a phone the rail hides behind the menu button in the top-left corner.'),
      S('dashboard.html', '#stat-grid', 'School health at a glance',
        'Students, teachers, published courses and the school-wide exam average. The average is built from real graded exams, not an estimate.',
        null,
        'A low average with many courses usually means one hard exam — open it before blaming the class.'),
      S('dashboard.html', '.rail-links a[href="subjects.html"]', 'Subjects come before lessons',
        'A subject is school-wide and belongs to <b>one</b> teacher: you. The admin creates it and assigns you, and every lesson you publish lands inside it.',
        null,
        'No Teacher Zone material? Your subject may not be assigned to you yet.'),
      S('dashboard.html', '#recent-lessons', 'What your students see',
        'The newest published packs, exactly as students receive them. Open one and read the explanation the way a student would.',
        null,
        'A pack missing from this list was never published to your subject.'),
      S('dashboard.html', '.rail-links a[href="teacher.html"]', 'This is the workshop',
        'Teacher Zone is the <b>only</b> place material is created. You photograph the page, the AI drafts 30 questions, and you approve every single one.',
        null,
        'Nothing reaches students until you press Publish.'),
      S('teacher.html', '#tz-subject', '1 · Choose your subject',
        'Only subjects assigned to you appear in this list. Pick one first — it decides where the lesson lives for the whole school.',
        null,
        'One subject per pack; publish the same material twice if two subjects need it.'),
      S('teacher.html', '#tz-add-photos', '2 · Photograph the pages',
        'Add one photo per page, as many as the lesson needs. The normal camera picker opens on a phone: fill the frame, keep it flat, avoid shadow.',
        null,
        'Blurry photos do not fail silently — the drafts come back thin and you will see it.'),
      S('teacher.html', '#tz-pdf-add', 'Or upload the whole book',
        'A PDF up to 5,000 pages. Give the unit, the lesson name and the exact page range, so the AI reads that slice instead of the entire book.',
        null,
        'The page range is what keeps a 900-page book both fast and accurate.'),
      S('teacher.html', '#tz-analyze', 'Read and build the drafts',
        'One press sends every photo to the AI, which writes <b>30 draft questions</b> — five of each type. The bar only moves while the AI is really working, and stops the moment the drafts land.',
        null,
        'If the bar stalls on a weak connection the drafts are still being written — wait, do not re-upload.'),
      S('teacher.html', '#tz-work h2', 'The explanation students read',
        'This summary is the Explanation panel of the lesson: the text the tutor knows and the study book is built from. Edit any sentence before publishing.',
        null,
        'Write for the weakest student in the class, not the strongest.'),
      S('teacher.html', '#tz-work h3', 'Decide each question',
        'Every draft is editable in place — prompt, answer key, type, options, points. Then give each one a slot: <b>test</b> for the exam, <b>homework</b> for practice, or leave it out.',
        null,
        'The exam needs exactly 10 questions and the homework exactly 15 before Publish unlocks.'),
      S('teacher.html', '#aq-form', 'Add your own question',
        'Write any type by hand: short answer, true/false, multiple choice, complete the sentence, equation, or a drawn diagram. A diagram is declared with measurements and the geometry engine draws it exactly.',
        null,
        'Use | in the answer key for accepted alternatives — other correct forms are still matched by meaning.'),
      S('teacher.html', '#tz-title', 'Title, due date, points',
        'Name the lesson, close the homework on a date and decide what full marks pay. Homework is blocked after the due date; the exam is timed at 20 minutes.',
        null,
        'A due date in the past blocks the homework the second you publish.'),
      S('teacher.html', '#tz-go', 'Publish — one button',
        'Publishing creates the course, the homework, three shuffled exam papers, the gradebook link and the printable study book in one go. Students find it under Subjects immediately.',
        null,
        'Exams pass at 80% and land in the gradebook automatically.'),
      S('teacher.html', '#tz-pdf', 'Regenerate the study book',
        'The explainer is a real study book: drawn figures, a card per rule, questions after every section, a 24–30 question bank and an answer guide. Edit the material, then rebuild it here.',
        null,
        'Rebuilding never touches questions students already answered.'),
      S('students.html', '#students-table', 'Know your classes',
        'Only the students in the groups you teach, by name and placement. No logins, no passwords and no staff accounts — those stay with the school office.',
        null,
        'Check a student’s group before publishing a pack they should receive.'),
      S('reports.html', '#report-form-card', 'A direct line to HR',
        'Account problems, timetable clashes, a student locked out — send it here and follow the reply in the same thread.',
        { label: 'Open the report form', href: 'reports.html' },
        'HR reads your exact words; the AI only sorts the queue.'),
      S('dashboard.html', '#rail-logout', 'Log out — or replay this',
        'Use Log out on a shared laptop. <b>Replay tutorial</b> sits right above it whenever you want this walkthrough again.',
        null,
        'Logging out clears the session on this device only.'),
      S('dashboard.html', '#rail-fab', 'Menu on a phone',
        'On a phone the rail hides behind this button. Tap it to open the menu, tap outside to close it.',
        null,
        'The menu button is always top-left on a phone.',
        { phoneOnly: true }),
    ],
    admin: [
      S('dashboard.html', '.rail-user', 'The admin seat',
        'Full control of the school: people, curriculum, chats, points and the market. Your member number identifies every action you take.',
        null,
        'Only admins can change roles, placements and school-wide settings.'),
      S('dashboard.html', '.rail-links', 'Your console',
        'Dashboard, Subjects, Teacher Zone, Chats, Students, Report a problem, Admin and Market — the whole school on one rail.',
        null,
        'The rail is the map: every page you own is one click away.'),
      S('dashboard.html', '#stat-grid', 'School health at a glance',
        'Students, teachers, published courses and the school-wide average. Four numbers that tell you whether the term is on track.',
        null,
        'The average includes every graded exam in the school, so one broken paper moves it.'),
      S('dashboard.html', '.rail-links a[href="admin.html"]', 'The Admin console',
        'Groups, classes, subjects, roster photos, staff accounts, points, orders and rooms all live on one page: Admin.',
        null,
        'If a task touches people or the tree, it starts here.'),
      S('admin.html', '#school-card', 'One account, one school',
        'Everything below belongs to your school — groups, subjects, accounts and rooms. No other school can see any of it.',
        null,
        'Every service filters by your school: nothing is global.'),
      S('admin.html', '#group-form', 'Start with a group',
        'A group is the top of the tree: Secondary 1, Grade 7, whatever the school calls it. Create it before classes, subjects or placements.',
        null,
        'Nothing else can be created until at least one group exists.'),
      S('admin.html', '#group-list', 'Classes, teachers and placements',
        'Inside each group you add classes and grant a teacher access to that group. Students only ever see packs for the group they are placed in.',
        null,
        'Revoke a teacher’s grant when they stop teaching that group — access is immediate.'),
      S('admin.html', '#subject-form', 'Subjects, one teacher each',
        'Create the curriculum container and pick its group and its teacher. Only that teacher can publish into it, and every student in the school sees it.',
        null,
        'A subject with no teacher will sit empty — assign one before the term starts.'),
      S('admin.html', '#subject-list', 'Keep the curriculum tidy',
        'Each row shows the subject, its group, its teacher and how many lessons exist. Deleting a subject removes its lessons from every student view.',
        null,
        'Check the lesson count before deleting — a busy subject is hard to rebuild.'),
      S('admin.html', '#roster-form', 'Accounts from a class sheet',
        'Photograph the paper register and the AI reads every name, then creates one account per student with a login and a random password — plus a printable credential sheet.',
        null,
        'Take the photo in good light and include the whole sheet; handwriting is read line by line.'),
      S('admin.html', '#staff-form', 'Staff accounts',
        'Add a teacher or another admin by name. They get their own login, member number and a one-time password you hand over.',
        null,
        'Promote a member to admin only when they truly need school-wide rights.'),
      S('admin.html', '#lookup-input', 'Find any member',
        'Type a member number (SP-0004) or a login ID to pull the account up with its role, school and placement.',
        null,
        'The member number is the safest identifier — login IDs can look alike.'),
      S('admin.html', '#adjust-form', 'Point adjustments',
        'Move points by hand with a reason: a correction, a prize or a penalty. Every adjustment is stamped with your account and appears in the student’s ledger.',
        null,
        'Always write a reason — the student sees it in the wallet.'),
      S('admin.html', '#order-queue', 'Market orders',
        'When a student buys something in the market it lands here. Hand it over and mark it collected so the stock count stays honest.',
        null,
        'An unclaimed order still holds its points — clear the queue weekly.'),
      S('admin.html', '#room-form', 'Chat rooms',
        'Every group gets an announcement room and every class its own chat automatically. Create extra rooms here, and rename any room — announcements included.',
        null,
        'Students cannot create rooms; every room is school-made.'),
      S('admin.html', '#admin-ai-input', 'The AI admin assistant',
        'Ask in plain words: create a group, add a class, make a subject, adjust points. It performs the action and reports exactly what changed.',
        null,
        'Photo a handwritten list instead of typing it — the assistant reads it.'),
      S('students.html', '#students-table', 'The directory is the truth',
        'Role, login, group and class for every member. Move a student and their packs, exams and room membership follow that placement.',
        null,
        'An unassigned student sees no packs — place them before term starts.'),
      S('market.html', '#item-form', 'Stock the market',
        'Add snacks, supplies and digital notes with a price in points and a stock count. Students spend points here, never cash.',
        null,
        'Keep prices low enough that a good week of homework can buy something.'),
      S('reports.html', '#hr-tabs', 'The HR desk',
        'Reports are sorted by seriousness with AI, and the All messages tab keeps every word exactly as written. Both views answer in the same thread.',
        { label: 'Open the HR desk', href: 'reports.html' },
        'Read the raw message before acting on an AI summary.'),
      S('dashboard.html', '#rail-logout', 'Log out — or replay this',
        'Use Log out on a shared machine. <b>Replay tutorial</b> sits right above it whenever you want this walkthrough again.',
        null,
        'Logging out clears the session on this device only.'),
      S('dashboard.html', '#rail-fab', 'Menu on a phone',
        'On a phone the rail hides behind this button. Tap it to open the menu, tap outside to close it.',
        null,
        'The menu button is always top-left on a phone.',
        { phoneOnly: true }),
    ],
    hr: [
      S('dashboard.html', '.rail-user', 'The HR desk',
        'Your tier sits beside teaching: you own accounts and the report queue, but not grades or lessons.',
        null,
        'HR can reset a password and read a report — never change a mark.'),
      S('dashboard.html', '.rail-links', 'Four pages, that is all',
        'Your rail is Dashboard, Reports desk, Accounts and Chats. The desk is the queue; Accounts is the directory.',
        null,
        'On a phone the rail opens from the menu button.'),
      S('dashboard.html', '#stat-grid', 'School health at a glance',
        'Students, teachers, courses and the school-wide average — the same numbers the admin sees, read-only.',
        null,
        'Use the average as context, never as evidence against one student.'),
      S('dashboard.html', '.rail-links a[href="reports.html"]', 'The reports desk is your queue',
        'Every report from students, teachers and parents lands on this desk. AI sorts it by seriousness so urgent problems rise first.',
        null,
        'The queue is shared: check a thread’s replies before answering.'),
      S('reports.html', '#rp-stats', 'The queue in numbers',
        'Open reports, serious ones, all messages and how many the AI picked up. If open keeps growing, the desk needs a session.',
        null,
        'A serious report should never sit overnight.'),
      S('reports.html', '#hr-tabs', 'AI priority, then every word',
        'The AI tab gives a cleaned summary and a severity. All messages keeps the raw text — check both before you act, because AI can be wrong.',
        null,
        'A low AI severity does not mean the message is unimportant.'),
      S('reports.html', '#rp-desk-list', 'Work a thread',
        'Open a report to read the whole conversation and reply in place. Re-run the AI on any thread if its label looks wrong.',
        null,
        'Answer in the thread so the history stays in one place.'),
      S('hr.html', '#hr-stats', 'Accounts at a glance',
        'How many accounts, students and teachers the school has, plus the open-report count you just left behind.',
        null,
        'Numbers here update as soon as the directory loads.'),
      S('hr.html', '#hr-search', 'Search the directory',
        'Search by name, member number or login. The member number is the safest match when several people share a name.',
        null,
        'Search first, reset second — never guess the account.'),
      S('hr.html', '#hr-role', 'Filter by role',
        'Narrow the list to students, teachers, parents, HR or admins. Useful when a parent calls about a child’s account.',
        null,
        'Parents are linked to one child; the link is shown on their row.'),
      S('hr.html', '#hr-accounts', 'Reset a locked-out password',
        'The Reset action issues a fresh one-time password for that member and nothing else: the role, the placement and every grade stay untouched.',
        null,
        'Never ask for someone’s old password — reset instead.'),
      S('hr.html', '#accounts-card', 'The one-time password card',
        'The new password appears once, with the login ID beside it. Copy it, hand it over, then dismiss it — it is not shown again.',
        null,
        'If it is lost, run the reset again; that is the only recovery.'),
      S('chats.html', '#room-list', 'Announcements live in rooms',
        'Every group has an announcement room and every class its own chat. That is where school news goes — there is no separate News page.',
        null,
        'Announcement rooms are created with the group and can be renamed by an admin.'),
      S('dashboard.html', '#rail-logout', 'Log out — or replay this',
        'Use Log out on a shared machine. <b>Replay tutorial</b> sits right above it whenever you want this walkthrough again.',
        null,
        'Logging out clears the session on this device only.'),
      S('dashboard.html', '#rail-fab', 'Menu on a phone',
        'On a phone the rail hides behind this button. Tap it to open the menu, tap outside to close it.',
        null,
        'The menu button is always top-left on a phone.',
        { phoneOnly: true }),
    ],
    parent: [
      S('dashboard.html', '.rail-user', 'Your parent account',
        'One account, linked to one child. You see that child’s points, attempts, grades and lessons — nothing else in the school.',
        null,
        'If the wrong child is linked, contact the school office — only an admin can change it.'),
      S('dashboard.html', '.rail-links', 'Your rail',
        'Dashboard, Subjects, Chats, Child grades and Report a problem. Five pages are enough to follow a term closely.',
        null,
        'On a phone the rail opens from the menu button in the top-left.'),
      S('dashboard.html', '#stat-grid', 'Your child at a glance',
        'Points in the wallet, papers taken, exam grades recorded and the average of those exams — the four numbers that summarise the term.',
        null,
        'Points come from papers, so the balance is a decent effort signal.'),
      S('dashboard.html', '#recent-lessons', 'Every attempt, newest first',
        'Each row is one paper your child sat: title, type, score and a Passed / OK / Needs work badge. Exam grades are listed underneath.',
        null,
        'Anything marked “Needs work” is worth a conversation, not a punishment.'),
      S('dashboard.html', '.rail-links a[href="grades.html"]', 'The exam gradebook',
        'The formal record: one row per exam, with the term and the score. This is what the school reports at the end of term.',
        null,
        'Attempts show practice; the gradebook shows exams.'),
      S('grades.html', '#avg', 'The running average',
        'The average of your child’s recorded exam grades, out of 100. It moves as each new exam is graded.',
        null,
        'Compare subjects, not terms — one hard exam can move the average a lot.'),
      S('grades.html', '#grades-table', 'One row per exam',
        'Course code, title, score, out of, and term. A missing row means the exam has not been graded yet, not that it was lost.',
        null,
        'Note the term column — earlier terms stay in the record.'),
      S('subjects.html', '#subjects-grid', 'What your child studies',
        'Every subject the school teaches, with its teacher and how many lessons are inside. Open one to see the lessons your child is working through.',
        null,
        'Subjects are shared by the whole school, so the list is the same for every parent.'),
      S('reports.html', '#report-form-card', 'Raise a concern',
        'Fees, transport, a problem your child is facing — send it to the HR desk and follow the reply in the same thread.',
        { label: 'Open the report form', href: 'reports.html' },
        'Include dates and names so HR can act without a back-and-forth.'),
      S('dashboard.html', '#rail-logout', 'Log out — or replay this',
        'Use Log out on a shared phone. <b>Replay tutorial</b> sits right above it whenever you want this walkthrough again.',
        null,
        'Logging out clears the session on this device only.'),
      S('dashboard.html', '#rail-fab', 'Menu on a phone',
        'On a phone the rail hides behind this button. Tap it to open the menu, tap outside to close it.',
        null,
        'The menu button is always top-left on a phone.',
        { phoneOnly: true }),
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
  // sections the tour un-hid so a step could point at them (Teacher Zone's
  // review card, for example, is hidden until drafts exist)
  let revealed = [];

  function restoreRevealed() {
    revealed.forEach((el) => {
      if (el.dataset.tourRevealed === '1') {
        el.setAttribute('hidden', '');
        delete el.dataset.tourRevealed;
      }
    });
    revealed = [];
  }

  function revealAround(el) {
    for (let node = el; node && node !== document.body; node = node.parentElement) {
      if (node.hasAttribute && node.hasAttribute('hidden')) {
        node.removeAttribute('hidden');
        node.dataset.tourRevealed = '1';
        revealed.push(node);
      }
    }
  }

  // a step can point at something not on screen; that must never leave the
  // spotlight stuck in the corner at 0×0
  function usableTarget(el) {
    if (!el || !document.body.contains(el)) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return null;
    return el;
  }

  const loadState = () => {
    try { return JSON.parse(sessionStorage.getItem(STATE) || 'null'); } catch { return null; }
  };
  const saveState = (st) => sessionStorage.setItem(STATE, JSON.stringify(st));
  const clearState = () => sessionStorage.removeItem(STATE);

  function ensureCss() {
    if (document.querySelector('link[data-sp-tour]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'css/tour.css?v=4';
    link.dataset.spTour = '1';
    document.head.appendChild(link);
  }

  function stop(clear = true) {
    if (clear) {
      clearState();
      restoreRevealed();
    }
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
    // leave the phone drawer as we found it
    if (isPhone()) {
      const railEl = document.getElementById('rail');
      const scrimEl = document.getElementById('rail-scrim');
      if (railEl) railEl.classList.remove('open');
      if (scrimEl) scrimEl.classList.remove('show');
    }
    if (typeof API !== 'undefined' && API.toast) API.toast(`${ROLE_LABEL[role] || 'Tutorial'} complete`, 'ok');
  }

  function onKey(e) {
    const st = loadState();
    if (!st) return;
    if (e.key === 'Escape') { e.preventDefault(); finish(st); }
    if (e.key === 'ArrowRight') { e.preventDefault(); next(st); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); back(st); }
  }

  const stepHref = (step, st) => String(step.page || '').replace('{pack}', st.packId || '');

  function next(st) {
    const steps = stepsFor(st);
    if (st.idx >= steps.length - 1) return finish(st);
    const nextState = { ...st, idx: st.idx + 1 };
    saveState(nextState);
    const step = steps[nextState.idx];
    if (pageOf(stepHref(step, nextState)) !== here()) location.href = stepHref(step, nextState);
    else render(nextState);
  }

  function back(st) {
    if (st.idx <= 0) return;
    const nextState = { ...st, idx: st.idx - 1 };
    saveState(nextState);
    const step = stepsFor(nextState)[nextState.idx];
    if (pageOf(stepHref(step, nextState)) !== here()) location.href = stepHref(step, nextState);
    else render(nextState);
  }

  function place() {
    if (!tip || !root) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isPhone = vw <= 640;
    const target = usableTarget(activeTarget);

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
    const steps = stepsFor(st);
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
    // Teacher Zone opens with the review card hidden — the tour shows it so the
    // step has something real to point at, then puts it back when the tour ends
    if (activeTarget && !activeTarget.getClientRects().length) revealAround(activeTarget);
    // on a phone the rail is a drawer — open it when the step points inside it
    if (isPhone()) {
      const railEl = document.getElementById('rail');
      const scrimEl = document.getElementById('rail-scrim');
      const insideRail = !!(activeTarget && activeTarget.closest && activeTarget.closest('.rail'));
      if (railEl) railEl.classList.toggle('open', insideRail);
      if (scrimEl) scrimEl.classList.toggle('show', insideRail);
    }
    if (activeTarget) {
      if (isPhone()) {
        // the card is a bottom sheet, so keep the highlighted element in the
        // upper part of the screen — never underneath the sheet
        const inRail = !!(activeTarget.closest && activeTarget.closest('.rail'));
        if (!inRail) {
          const r = activeTarget.getBoundingClientRect();
          const want = Math.max(14, Math.round(window.innerHeight * 0.12));
          const delta = Math.round(r.top - want);
          if (Math.abs(delta) > 8) window.scrollBy({ top: delta, behavior: 'smooth' });
        }
      } else {
        activeTarget.scrollIntoView({ block: 'center', inline: 'nearest' });
      }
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
    const steps = stepsFor(st);
    const step = steps[st.idx];
    if (!step) return stop(true);
    if (pageOf(stepHref(step, st)) !== here()) return stop(true); // the member left the tour route
    render(st);
  }

  async function start(role, replay = false) {
    const me = typeof API !== 'undefined' ? API.user() : null;
    const r = TOURS[role] ? role : me?.role;
    if (!TOURS[r]) return;
    if (replay) localStorage.removeItem(seenKey(r));
    const st = { role: r, idx: 0, packId: null };
    // students get a real lesson opened in the walkthrough — pick their first pack
    if (r === 'student' && typeof API !== 'undefined') {
      try {
        const packs = await API.get('/ai/course-packs');
        st.packId = Array.isArray(packs) && packs[0] ? packs[0].id : null;
      } catch { st.packId = null; }
    }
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
