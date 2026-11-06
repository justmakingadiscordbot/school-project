// dashboard.js — live stats + the latest courses instead of quick links.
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

    API.reveal('#stat-grid .stat-card', 0.1, 0.12);

    const packs = await API.get('/ai/course-packs');
    const box = document.getElementById('dash-lessons');
    box.innerHTML = packs
      .slice(0, 4)
      .map(
        (p, i) => `<a href="course.html#m=${p.id}" class="review-card" style="display:flex;justify-content:space-between;gap:.7rem;text-decoration:none;--d:${(i * 0.08).toFixed(2)}s">
        <span><strong>${p.title}</strong><br><span class="muted" style="font-size:.86rem">${p.group_name} · ${p.teacher_name}</span></span>
      </a>`
      )
      .join('') || '<p class="muted">No courses yet.</p>';
  } catch (err) {
    console.error(err);
    API.toast(err.message, 'err');
  }
})();
