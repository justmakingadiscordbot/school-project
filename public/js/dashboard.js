// dashboard.js — loads stats for the dashboard page.
(async () => {
  API.requireLogin();
  try {
    const stats = await API.get('/dashboard/stats');
    document.getElementById('stat-students').textContent = stats.students;
    document.getElementById('stat-teachers').textContent = stats.teachers;
    document.getElementById('stat-courses').textContent = stats.courses;
    document.getElementById('stat-avg').textContent = stats.averageGrade ?? '—';

    const me = API.user();
    document.getElementById('welcome').textContent = `Hello, ${me.name}! Live stats for the whole school.`;
  } catch (err) {
    console.error(err);
  }
})();
