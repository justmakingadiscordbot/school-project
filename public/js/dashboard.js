// dashboard.js — animated greeting + live stats with counted-up numbers.
(async () => {
  API.requireLogin();
  try {
    const stats = await API.get('/dashboard/stats');
    const me = API.user();

    document.getElementById('welcome').textContent = `Hello, ${me.name}! Here's the school right now.`;

    API.countUp(document.getElementById('stat-students'), stats.students);
    API.countUp(document.getElementById('stat-teachers'), stats.teachers);
    API.countUp(document.getElementById('stat-courses'), stats.courses);
    API.countUp(document.getElementById('stat-avg'), stats.averageGrade ?? 0, { suffix: '%' });

    // Staggered entrance for the stat cards
    API.reveal('#stat-grid .stat-card', 0.1, 0.12);
  } catch (err) {
    console.error(err);
    API.toast(err.message, 'err');
  }
})();
