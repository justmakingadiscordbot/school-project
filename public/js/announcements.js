// announcements.js — list + staff posting (toast after publish).
(async () => {
  const me = API.requireLogin();

  const postForm = document.getElementById('new-post');
  if (['admin', 'teacher'].includes(me.role)) postForm.hidden = false;

  async function load() {
    const items = await API.get('/announcements');
    const list = document.getElementById('ann-list');
    list.innerHTML = items
      .map(
        (a, i) => `<article class="card ann-card reveal" style="--d:${(i * 0.06).toFixed(2)}s">
          <h3>📢 ${a.title}</h3>
          <p>${a.body}</p>
          <footer>— ${a.author_name ?? 'School'} · ${a.created_at?.slice(0, 10) ?? ''}</footer>
        </article>`
      )
      .join('');
    if (!items.length) list.innerHTML = '<p class="muted">No announcements yet.</p>';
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
      await API.post('/announcements', {
        title: document.getElementById('title').value,
        body: document.getElementById('body').value,
      });
      postForm.reset();
      API.toast('Announcement published!', 'ok');
      await load();
    } catch (err) {
      API.toast(err.message, 'err');
    }
  });
})();
