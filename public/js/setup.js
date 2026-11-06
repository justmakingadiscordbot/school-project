// setup.js — a logged-in account without a school lands here: create one (become
// its admin) or join one with its code (enter as a student).
(() => {
  if (!API.token()) location.href = 'login.html';

  const showError = (id, msg) => {
    const el = document.getElementById(id);
    el.textContent = msg;
    el.hidden = false;
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
  };

  const refreshSession = async () => {
    const fresh = await API.get('/auth/me');
    API.saveSession({ token: API.token(), user: fresh });
    return fresh;
  };

  // already placed? straight through
  (async () => {
    try {
      const me = await API.get('/auth/me');
      if (me.school_id) {
        API.saveSession({ token: API.token(), user: me });
        location.href = 'dashboard.html';
      }
    } catch { /* handled by the forms */ }
  })();

  // ---- create a school (become its admin) ----
  document.getElementById('create-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('create-go');
    btn.classList.add('loading');
    btn.disabled = true;
    try {
      const r = await API.post('/schools', { name: document.getElementById('school-name').value });
      await refreshSession();
      API.toast(r.message, 'gold');
      document.getElementById('setup-choose').hidden = true;
      document.getElementById('setup-done').hidden = false;
      document.getElementById('school-code-out').textContent = r.school.code;
      document.getElementById('done-school-name').textContent = `${r.school.name} · you are the admin`;
    } catch (err) {
      showError('create-error', err.message);
    }
    btn.classList.remove('loading');
    btn.disabled = false;
  });

  // ---- join with a code (enter as a student) ----
  document.getElementById('join-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('join-go');
    btn.classList.add('loading');
    btn.disabled = true;
    try {
      const r = await API.post('/schools/join', { code: document.getElementById('school-code').value });
      await refreshSession();
      API.toast(r.message, 'gold');
      setTimeout(() => (location.href = 'dashboard.html'), 400);
    } catch (err) {
      showError('join-error', err.message);
      btn.classList.remove('loading');
      btn.disabled = false;
    }
  });

  // ---- copy the new code ----
  document.getElementById('copy-code').addEventListener('click', async () => {
    const code = document.getElementById('school-code-out').textContent;
    try {
      await navigator.clipboard.writeText(code);
      API.toast('Code copied — send it to your school', 'ok');
    } catch {
      API.toast(`Copy failed — the code is ${code}`, 'info');
    }
  });
})();
