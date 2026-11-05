// nav.js — shared navbar (glass pill style, phone hamburger), login guard, logout.
(() => {
  const host = document.getElementById('navbar');
  if (!host) return;

  const user = API.user();
  if (!user) location.href = 'login.html'; // guard: kick out visitors without a session

  const links = [
    ['dashboard.html', '🏠', 'Dashboard'],
    ['courses.html', '📚', 'Courses'],
    ['lessons.html', '🎬', 'Lessons'],
    ['quizzes.html', '🎯', 'Quizzes'],
    ['homework.html', '📝', 'Homework'],
    ['wallet.html', '🔵', 'Wallet'],
    ['market.html', '🛍', 'Market'],
    ['chats.html', '💬', 'Chats'],
    ['announcements.html', '📢', 'News'],
  ];
  if (['admin', 'teacher'].includes(user?.role)) links.push(['students.html', '👥', 'Students']);
  if (user?.role === 'admin') links.push(['admin.html', '🛠', 'Admin']);

  host.innerHTML = `
    <nav class="nav">
      <a class="brand" href="dashboard.html"><img src="assets/logo.svg" alt="" /> School<span class="grad-text">Portal</span></a>
      <button class="nav-toggle" id="nav-toggle" aria-label="Menu">☰</button>
      <div class="nav-links">
        ${links
          .map(
            ([href, icon, label]) =>
              `<a href="${href}" ${location.pathname.endsWith(href) ? 'class="active"' : ''}>${icon} ${label}</a>`
          )
          .join('')}
        <span class="nav-user">👤 ${user?.name} · ${user?.role}</span>
        <button class="btn btn-ghost btn-sm" id="logout-btn">Log out</button>
      </div>
    </nav>`;

  // Hamburger for phones
  host.querySelector('#nav-toggle').addEventListener('click', () => {
    host.querySelector('.nav-links').classList.toggle('open');
  });

  host.querySelector('#logout-btn').addEventListener('click', () => {
    API.clearSession();
    API.toast('Logged out — see you soon!', 'ok');
    setTimeout(() => (location.href = 'login.html'), 350);
  });
})();
