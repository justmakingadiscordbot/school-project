// grades.js — renders the logged-in student's grades and average.
(async () => {
  API.requireLogin();
  const esc = API.esc;
  try {
    const { rows, average } = await API.get('/grades/mine');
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
