// dashboard.js — staff see whole-school stats; everyone sees their latest courses.
(async () => {
  const me = API.requireLogin();
  const esc = API.esc;

  if (me.role === 'parent') {
    document.getElementById('welcome').textContent = `Parent dashboard — your child's progression.`;
    document.getElementById('stat-grid').hidden = false;
    // the shared stat row was written for staff; relabel it for a parent so
    // the four numbers mean something (points, papers, exams, average)
    const relabel = (id, text) => {
      const card = document.getElementById(id)?.closest('.stat-card');
      const label = card && card.querySelector('.stat-label');
      if (label) label.textContent = text;
    };
    relabel('stat-students', 'Points');
    relabel('stat-teachers', 'Papers taken');
    relabel('stat-courses', 'Exam grades');
    relabel('stat-avg', 'Avg. grade');
    try {
      const child = await API.get('/admin/parent/child');
      const grades = Array.isArray(child.grades) ? child.grades : [];
      const attempts = Array.isArray(child.attempts) ? child.attempts : [];
      const avg = grades.length
        ? Math.round(grades.reduce((sum, g) => sum + (Number(g.percent) || 0), 0) / grades.length)
        : 0;
      API.countUp(document.getElementById('stat-students'), child.points);
      API.countUp(document.getElementById('stat-teachers'), attempts.length);
      API.countUp(document.getElementById('stat-courses'), grades.length);
      API.countUp(document.getElementById('stat-avg'), avg, { suffix: '%' });
      // build the parent view
      const box = document.getElementById('dash-lessons');
      document.querySelector('#recent-lessons h2').textContent = child.child.name + ' — ' + (child.child.className || 'No class');
      const list = attempts.map((a) =>
        `<a class="review-card" style="display:flex;justify-content:space-between;gap:.7rem;text-decoration:none">
          <span><strong>${a.quiz_title}</strong> (${a.kind})<br><span class="muted" style="font-size:.86rem">${a.score}/${a.max_score} — ${a.percent}%</span></span>
          <span class="badge-pass" style="align-self:center">${a.percent >= 80 ? 'Passed' : a.percent >= 50 ? 'OK' : 'Needs work'}</span>
        </a>`).join('') || '<p class="muted">No quiz attempts yet.</p>';
      // grades
      const gradeRows = grades.map((g) =>
        `<div class="review-card" style="display:flex;justify-content:space-between"><span><strong>${g.code}</strong> ${g.title}</span><span class="tag">${g.score}/${g.max_score} (${g.percent}%)</span></div>`).join('');
      box.innerHTML = list + (gradeRows ? '<h3 style="margin:1rem 0 .5rem">Exam grades</h3>' + gradeRows : '');
    } catch (err) { console.error(err); }
    return;
  }

  // Whole-school stats are a staff view
  if (['teacher', 'admin', 'hr'].includes(me.role)) {
    if (me.role === 'hr') {
      document.getElementById('welcome').textContent = 'HR overview — accounts, reports and school health.';
    }
    try {
      // show the stats row immediately (with placeholders) so the page never
      // jumps when the numbers arrive
      document.getElementById('stat-grid').hidden = false;
      const stats = await API.get('/dashboard/stats');

      const average = Number.isFinite(Number(stats.averageGrade)) ? Math.max(0, Number(stats.averageGrade)) : 0;
      API.countUp(document.getElementById('stat-students'), stats.students);
      API.countUp(document.getElementById('stat-teachers'), stats.teachers);
      API.countUp(document.getElementById('stat-courses'), stats.courses);
      API.countUp(document.getElementById('stat-avg'), average, { suffix: '%' });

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
        <span><strong>${esc(p.title)}</strong><br><span class="muted" style="font-size:.86rem">${esc(p.subject_name || 'school')} · ${esc(p.teacher_name)}</span></span>
      </a>`
      )
      .join('') || '<p class="muted">No courses yet.</p>';
  } catch (err) {
    API.toast(err.message, 'err');
  }
})();
