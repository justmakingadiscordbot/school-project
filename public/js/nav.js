// nav.js — injects the shared navbar into every app page and handles logout.
(() => {
  const host = document.getElementById('navbar');
  if (!host) return;

  const user = API.user();
  const isStaff = user?.role === 'admin' || user?.role === 'teacher';

  const links = [
    ['dashboard.html', 'Dashboard'],
    ['courses.html', 'Courses'],
    ['grades.html', 'My Grades'],
    ['announcements.html', 'Announcements'],
  ];
  if (isStaff) links.push(['students.html', 'Students']);

  host.innerHTML = `
    <nav class="nav">
      <a class="brand" href="dashboard.html"><img src="assets/logo.svg" alt="" /> School Portal</a>
      <div class="nav-links">
        ${links.map(([href, label]) => `<a href="${href}" ${location.pathname.endsWith(href) ? 'class="active"' : ''}>${label}</a>`).join('')}
        <span class="nav-user">${user?.name} <small>(${user?.role})</small></span>
        <button class="btn btn-ghost btn-sm" id="logout-btn">Log out</button>
      </div>
    </nav>`;

  host.querySelector('#logout-btn').addEventListener('click', () => {
    API.clearSession();
    location.href = 'login.html';
  });

  // Guard: kick out visitors without a session
  if (!user) location.href = 'login.html';
})();
