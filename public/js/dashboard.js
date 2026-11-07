// dashboard.js — staff see whole-school stats; everyone sees their latest courses.
(async () => {
  const me = API.requireLogin();

  const ar = I18N.current() === 'ar';
  document.getElementById('welcome').textContent = ar
    ? `مرحبًا، ${me.name}! هذا آخر أخبار مدرستك.`
    : me.role === 'student'
      ? `Hello, ${me.name}! Here is what's new in your school.`
      : `Hello, ${me.name}! Here's the school right now.`;

  // Whole-school stats are a teachers & admins view only
  if (['teacher', 'admin'].includes(me.role)) {
    try {
      const stats = await API.get('/dashboard/stats');
      document.getElementById('stat-grid').hidden = false;

      API.countUp(document.getElementById('stat-students'), stats.students);
      API.countUp(document.getElementById('stat-teachers'), stats.teachers);
      API.countUp(document.getElementById('stat-courses'), stats.courses);
      API.countUp(document.getElementById('stat-avg'), stats.averageGrade ?? 0, { suffix: '%' });

      API.reveal('#stat-grid .stat-card', 0.1, 0.12);
    } catch (err) {
      console.error(err);
    }
  }

  try {
    const packs = await API.get('/ai/course-packs');
    const box = document.getElementById('dash-lessons');
    box.innerHTML = packs
      .slice(0, 4)
      .map(
        (p, i) => `<a href="course.html#m=${p.id}" class="review-card" style="display:flex;justify-content:space-between;gap:.7rem;text-decoration:none;--d:${(i * 0.08).toFixed(2)}s">
        <span><strong>${p.title}</strong><br><span class="muted" style="font-size:.86rem">${p.subject_name || 'school'} · ${p.teacher_name}</span></span>
      </a>`
      )
      .join('') || '<p class="muted">No courses yet.</p>';
  } catch (err) {
    API.toast(err.message, 'err');
  }
})();
