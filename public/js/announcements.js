// announcements.js — list + staff posting.
(async () => {
  const me = API.requireLogin();

  const postForm = document.getElementById('new-post');
  if (['admin', 'teacher'].includes(me.role)) postForm.hidden = false;

  async function load() {
    const items = await API.get('/announcements');
    document.getElementById('ann-list').innerHTML = items
      .map(
        (a) => `<article class="card ann-card">
          <h3>${a.title}</h3>
          <p>${a.body}</p>
          <footer>— ${a.author_name ?? 'School'} · ${a.created_at?.slice(0, 10) ?? ''}</footer>
        </article>`
      )
      .join('');
  }

  try {
    await load();
  } catch (err) {
    console.error(err);
  }

  postForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await API.post('/announcements', {
        title: document.getElementById('title').value,
        body: document.getElementById('body').value,
      });
      postForm.reset();
      await load();
    } catch (err) {
      alert(err.message);
    }
  });
})();
