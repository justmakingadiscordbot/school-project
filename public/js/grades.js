// grades.js — renders the logged-in student's grades and average.
(async () => {
  API.requireLogin();
  try {
    const { rows, average } = await API.get('/grades/mine');
    document.getElementById('avg').textContent = average ?? '—';
    const tbody = document.querySelector('#grades-table tbody');
    tbody.innerHTML = rows
      .map(
        (g) => `<tr>
          <td><strong>${g.code}</strong></td>
          <td>${g.title}</td>
          <td>${g.score}</td>
          <td>${g.max_score}</td>
          <td><span class="tag">${g.term}</span></td>
        </tr>`
      )
      .join('');
  } catch (err) {
    console.error(err);
  }
})();
