// top bar, side nav, phone drawer, login guard, logout.
(() => {
  const host = document.getElementById('navbar');
  if (!host) return;

  const user = API.user();
  if (!user) location.href = 'login.html'; // no session, no page

  const links = [
    ['dashboard.html', 'Dashboard'],
    ['courses.html', 'Courses'],
    ['lessons.html', 'Lessons'],
    ['quizzes.html', 'Quizzes'],
    ['homework.html', 'Homework'],
    ['wallet.html', 'Wallet'],
    ['market.html', 'Market'],
    ['chats.html', 'Chats'],
    ['announcements.html', 'News'],
  ];
  if (['admin', 'teacher'].includes(user?.role)) {
    links.splice(3, 0, ['teacher.html', 'Teacher Zone']); // right after Lessons
    links.push(['students.html', 'Students']);
  }
  if (user?.role === 'admin') links.push(['admin.html', 'Admin']);

  const initials = (user?.name || '?')
    .split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  const activePath = location.pathname;

  host.innerHTML = `
    <nav class="nav">
      <a class="brand" href="dashboard.html"><span class="stamp">SP</span><span>School<span class="grad-text">Portal</span></span></a>
      <div class="nav-right">
        <span class="nav-user">${user?.name}</span>
        <button class="btn btn-ghost btn-sm" id="logout-btn">Log out</button>
        <button class="nav-toggle" id="nav-toggle" aria-label="Menu">Menu</button>
      </div>
    </nav>
    <aside class="rail" id="rail" aria-label="Sections">
      <div class="rail-user">
        <span class="avi">${initials}</span>
        <span class="rail-user-text">
          <strong>${user?.name}</strong>
          <small>${user?.role}</small>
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
        <button class="btn btn-ghost btn-block" id="rail-logout">Log out</button>
      </div>
    </aside>
    <div class="rail-scrim" id="rail-scrim"></div>`;

  document.body.classList.add('has-rail');

  const rail = host.querySelector('#rail');
  const scrim = host.querySelector('#rail-scrim');
  host.querySelector('#nav-toggle').addEventListener('click', () => {
    rail.classList.toggle('open');
    scrim.classList.toggle('show', rail.classList.contains('open'));
  });
  const closeRail = () => { rail.classList.remove('open'); scrim.classList.remove('show'); };
  scrim.addEventListener('click', closeRail);
  rail.querySelectorAll('.rail-links a').forEach((a) => a.addEventListener('click', () => closeRail()));

  const logout = () => {
    API.clearSession();
    API.toast('Logged out', 'ok');
    setTimeout(() => (location.href = 'login.html'), 350);
  };
  host.querySelector('#logout-btn').addEventListener('click', logout);
  host.querySelector('#rail-logout').addEventListener('click', logout);
})();
