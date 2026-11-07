// side nav (the design sheet's blue rail), phone drawer, login guard, logout.
(() => {
  const host = document.getElementById('navbar');
  if (!host) return;

  const user = API.user();
  if (!user) location.href = 'login.html'; // no session, no page
  if (!user?.school_id) location.href = 'setup.html'; // logged in but no school yet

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
  if (user?.role === 'admin') {
    links.push(['market.html', 'Market']);
  }
  if (['admin', 'teacher'].includes(user?.role)) {
    links.splice(2, 0, ['teacher.html', 'Teacher Zone']); // right after Courses
    links.push(['students.html', 'Students']);
  }
  if (user?.role === 'admin') links.push(['admin.html', 'Admin']);

  const initials = (user?.name || '?')
    .split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  const activePath = location.pathname;
  const L = (key) => (window.I18N ? I18N.t(key) : key);

  const sectionKey = {
    'dashboard.html': 'dashboard',
    'subjects.html': 'subjects',
    'assistant.html': 'assistant',
    'wallet.html': 'wallet',
    'market.html': 'market',
    'chats.html': 'chats',
    'teacher.html': 'teacherzone',
    'students.html': 'students',
    'admin.html': 'admin',
  };

  host.innerHTML = `
    <button class="rail-fab" id="rail-fab" aria-label="Menu"><img src="assets/icon-192.png" alt="School Portal" /></button>
    <aside class="rail" id="rail" aria-label="Sections">
      <a class="rail-brand" href="dashboard.html">
        <img src="assets/icon-192.png" alt="School Portal" />
        <span>school<span class="grad-text">portal</span></span>
      </a>
      <div class="rail-user">
        <span class="avi">${initials}</span>
        <span class="rail-user-text">
          <strong>${user?.name}</strong>
          <small>${user?.role}${user?.member_no ? ' · ' + user.member_no : ''}</small>
          ${user?.school_name ? `<small class="rail-school">${user.school_name}</small>` : ''}
        </span>
      </div>
      <span class="rail-label">${L('sections')}</span>
      <nav class="rail-links">
        ${links
          .map(([href, label]) =>
            `<a href="${href}" ${activePath.endsWith(href) ? 'class="active"' : ''}>${L(sectionKey[href]) || label}</a>`)
          .join('')}
      </nav>
      <div class="rail-foot">
        <button class="btn btn-ghost btn-block" id="rail-lang" style="margin-bottom:.5rem">${I18N.current() === 'ar' ? 'English' : 'عربي'}</button>
        <button class="btn btn-ghost btn-block" id="rail-logout">${L('logout')}</button>
      </div>
    </aside>
    <div class="rail-scrim" id="rail-scrim"></div>`;

  document.body.classList.add('has-rail');
  I18N.apply();

  host.querySelector('#rail-lang').addEventListener('click', () => {
    I18N.toggle();
    location.reload(); // re-render the page in the new language
  });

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
})();
