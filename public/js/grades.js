// grades.js — renders the logged-in student's grades and average.
// Parents see the same view for their linked child.
(async () => {
  const me = API.requireLogin();
  const esc = API.esc;
  try {
    const isParent = me && me.role === 'parent';
    if (isParent && !me.child_id) {
      API.toast('Your account is not linked to a child yet — ask the school office.', 'err');
      return;
    }
    if (isParent) {
      document.title = 'Child grades — AL Anwar Portal';
      const h1 = document.querySelector('.page-head h1');
      const sub = document.querySelector('.page-head p');
      if (h1) h1.textContent = 'Child grades';
      if (sub) sub.textContent = "Your child's scores and running average, per term.";
    }
    const { rows, average } = await API.get(isParent ? `/grades/student/${me.child_id}` : '/grades/mine');
    API.countUp(document.getElementById('avg'), average ?? 0, { suffix: '%' });
    const tbody = document.querySelector('#grades-table tbody');
    tbody.innerHTML = rows
      .map(
        (g) => `<tr>
          <td data-label="Course"><strong>${g.code}</strong></td>
          <td data-label="Title">${esc(g.title)}</td>
          <td data-label="Score">${g.score}</td>
          <td data-label="Out of">${g.max_score}</td>
          <td data-label="Term"><span class="tag">${g.term}</span></td>
        </tr>`
      )
      .join('');
  } catch (err) {
    console.error(err);
    API.toast(err.message, 'err');
  }
})();
