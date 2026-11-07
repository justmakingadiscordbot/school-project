// announcements.js — grouped news feed + staff-only publishing with a chosen audience.
(async () => {
  const me = API.requireLogin();
  const esc = API.esc;
  const isStaff = ['admin', 'teacher'].includes(me.role);

  const postForm = document.getElementById('new-post');
  const audSel = document.getElementById('audience');
  if (isStaff) {
    postForm.hidden = false;
    // teachers see exactly the groups they were granted; admin sees all
    try {
      const groups = await API.get('/groups');
      groups.forEach((g) => {
        const o = document.createElement('option');
        o.value = g.id;
        o.textContent = g.name;
        audSel.appendChild(o);
      });
    } catch (err) {
      console.error(err);
    }
  }

  async function load() {
    const items = await API.get('/announcements');
    const list = document.getElementById('ann-list');
    list.innerHTML = items
      .map(
        (a, i) => `<article class="card ann-card reveal" style="--d:${(i * 0.06).toFixed(2)}s">
          <div class="review-actions" style="align-items:baseline;justify-content:space-between">
            <h3 style="margin:0">${esc(a.title)}</h3>
            <span class="tag ${a.group_name ? 'blue' : ''}">${a.group_name || 'whole school'}</span>
          </div>
          <p>${esc(a.body)}</p>
          <footer>— ${esc(a.author_name ?? 'School')} · ${a.created_at?.slice(0, 10) ?? ''}</footer>
        </article>`
      )
      .join('');
    if (!items.length) list.innerHTML = '<p class="muted">No news yet.</p>';
  }

  try {
    await load();
  } catch (err) {
    console.error(err);
    API.toast(err.message, 'err');
  }

  postForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await API.post('/announcements', {
        title: document.getElementById('title').value,
        body: document.getElementById('body').value,
        group_id: audSel.value ? Number(audSel.value) : null,
      });
      postForm.reset();
      audSel.value = '';
      API.toast(`News published to ${r.audience}`, 'ok');
      await load();
    } catch (err) {
      API.toast(err.message, 'err');
    }
  });
})();
