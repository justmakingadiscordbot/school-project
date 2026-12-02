// side nav (the design sheet's blue rail), phone drawer, login guard, logout.
(() => {
  // every signed-in page gets the shared animation layer
  if (!document.querySelector('script[data-motion]')) {
    const ms = document.createElement('script');
    ms.src = 'js/motion.js?v=2';
    ms.defer = true;
    ms.dataset.motion = '1';
    document.head.appendChild(ms);
  }

  // Instant tab switches: the 10 main rail pages are PRERENDERED in the
  // background as soon as the portal loads (Chrome's limit for immediate is
  // 10 prerenders), so a click swaps in a fully rendered page — no waiting.
  // The rest are prefetched eagerly as a cheap warm-up.
  if (!document.querySelector('script[data-speculation]')) {
    const railPages = [
      '/dashboard.html', '/subjects.html', '/chats.html',
      '/teacher.html', '/students.html', '/admin.html',
      '/wallet.html', '/market.html', '/assistant.html', '/reports.html',
    ];
    const sr = document.createElement('script');
    sr.type = 'speculationrules';
    sr.dataset.speculation = '1';
    sr.textContent = JSON.stringify({
      prefetch: [{
        where: {
          href_matches: [...railPages, '/hr.html', '/grades.html', '/course.html*', '/subject.html*'],
        },
        eagerness: 'eager',
      }],
      prerender: [{ where: { href_matches: railPages }, eagerness: 'immediate' }],
    });
    document.head.appendChild(sr);
  }

  // acknowledge the tab press instantly — the active pill moves on pointerdown,
  // before the browser has even started the navigation
  document.addEventListener('pointerdown', (e) => {
    const link = e.target.closest && e.target.closest('.rail-links a');
    if (!link) return;
    document.querySelectorAll('.rail-links a.active').forEach((a) => a.classList.remove('active'));
    link.classList.add('active');
  }, { passive: true });

  const host = document.getElementById('navbar');
  if (!host) return;

  const user = API.user();
  if (!user) location.href = 'login.html'; // no session, no page

  const links = [
    ['dashboard.html', 'Dashboard'],
    ['subjects.html', 'Subjects'],
    ['chats.html', 'Chats'],
  ];
  // the market/wallet economy is student-only — admins manage it instead
  if (user?.role === 'student') {
    links.splice(2, 0, ['assistant.html', 'AI Assistant']);
    links.splice(3, 0, ['wallet.html', 'Wallet']);
    links.splice(4, 0, ['market.html', 'Market']);
  }
  if (user?.role === 'parent') {
    links.push(['grades.html', 'Child grades']);
  }
  if (user?.role === 'admin') {
    links.push(['market.html', 'Market']);
  }
  if (['admin', 'teacher'].includes(user?.role)) {
    links.splice(2, 0, ['teacher.html', 'Teacher Zone']); // right after Courses
    links.push(['students.html', 'Students']);
  }
  if (user?.role === 'admin') links.push(['admin.html', 'Admin']);
  // HR owns the reports desk and the account directory instead of teaching sections
  if (user?.role === 'hr') {
    links.splice(0, links.length,
      ['dashboard.html', 'Dashboard'],
      ['reports.html', 'Reports desk'],
      ['hr.html', 'Accounts'],
      ['chats.html', 'Chats']
    );
  } else {
    links.push(['reports.html', 'Report a problem']);
  }

  const initials = (user?.name || '?')
    .split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  const activePath = location.pathname;

  host.innerHTML = `
    <button class="rail-fab" id="rail-fab" aria-label="Menu"><img src="assets/icon-192.png" alt="AL Anwar Portal" /></button>
    <aside class="rail" id="rail" aria-label="Sections">
      <a class="rail-brand" href="dashboard.html">
        <img src="assets/icon-192.png" alt="AL Anwar Portal" />
        <span>al anwaar<span class="grad-text">portal</span></span>
      </a>
      <div class="rail-user">
        <span class="avi">${initials}</span>
        <span class="rail-user-text">
          <strong>${user?.name}</strong>
          <small>${user?.role}${user?.member_no ? ' · ' + user.member_no : ''}</small>
          ${user?.school_name ? `<small class="rail-school">${user.school_name}</small>` : ''}
        </span>
      </div>
      <span class="rail-label">Sections</span>
      <nav class="rail-links">
        ${links
          .map(([href, label]) =>
            `<a href="${href}" ${activePath.endsWith(href) ? 'class="active"' : ''}>${label}</a>`)
          .join('')}
      </nav>
      <div class="rail-foot">
        <button class="btn btn-ghost btn-block" id="rail-tour">Replay tutorial</button>
        <button class="btn btn-ghost btn-block" id="rail-logout">Log out</button>
      </div>
    </aside>
    <div class="rail-scrim" id="rail-scrim"></div>`;

  document.body.classList.add('has-rail');

  // refresh the session on every page load: role changes, school joins and kicks
  // show up without logging out (and a kicked member is sent to the join page)
  API.get('/auth/me').then((fresh) => {
    API.saveSession({ token: API.token(), user: fresh });
    if (!fresh.school_id) { location.href = 'setup.html'; return; }
    if (fresh.role !== user?.role || fresh.school_name !== user?.school_name) {
      location.reload(); // stored session updated first — reload renders the new role
    }
  }).catch(() => { /* network hiccup — keep the cached session */ });

  const rail = host.querySelector('#rail');
  const scrim = host.querySelector('#rail-scrim');
  host.querySelector('#rail-fab').addEventListener('click', () => {
    rail.classList.toggle('open');
    scrim.classList.toggle('show', rail.classList.contains('open'));
  });
  const closeRail = () => { rail.classList.remove('open'); scrim.classList.remove('show'); };
  scrim.addEventListener('click', closeRail);
  rail.querySelectorAll('.rail-links a, .rail-brand').forEach((a) => a.addEventListener('click', () => closeRail()));

  const logout = () => {
    API.clearSession();
    API.toast('Logged out', 'ok');
    setTimeout(() => (location.href = 'login.html'), 350);
  };
  host.querySelector('#rail-logout').addEventListener('click', logout);

  // first-run walkthrough, one tour per tier (replayable from the rail)
  const startTour = () => window.SPTour && window.SPTour.start(user?.role, true);
  host.querySelector('#rail-tour').addEventListener('click', () => {
    if (window.SPTour) return startTour();
    // the tour script is appended below — start as soon as it lands
    const existing = document.querySelector('script[data-sp-tour]');
    if (existing) existing.addEventListener('load', startTour, { once: true });
  });
  if (!document.querySelector('script[data-sp-tour]')) {
    const s = document.createElement('script');
    s.src = 'js/tour.js?v=3';
    s.dataset.spTour = '1';
    document.body.appendChild(s);
  }
})();
