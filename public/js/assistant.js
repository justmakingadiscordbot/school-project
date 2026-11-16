// assistant.js — the general AI study coach: cross-course chat that knows the
// student's course packs and their wrong answers, and tells them what to study.
(async () => {
  const me = API.requireLogin();
  const esc = API.esc;

  const list = document.getElementById('coach-list');
  const form = document.getElementById('coach-form');
  const input = document.getElementById('coach-q');

  if (me.role !== 'student') {
    document.querySelector('.page').innerHTML =
      '<h1>AI Assistant</h1><p class="muted">The assistant coaches <strong>students</strong> across their courses and past answers. '
      + 'You are signed in as <strong>' + me.role + '</strong> — log in with a student account to use it.</p>';
    return;
  }

  const myInitials = (me.name || '?').split(/\s+/).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

  // exam lock: while an exam paper is open elsewhere, the coach refuses to help
  function examLockActive() {
    try {
      const lock = JSON.parse(localStorage.getItem('sp_exam_lock') || 'null');
      return !!(lock && lock.until > Date.now());
    } catch { return false; }
  }

  function renderLock() {
    list.innerHTML = '<p><span class="badge-fail">Exam in progress</span> <span class="muted">— the assistant is locked until you hand in your exam paper.</span></p>'
      + '<p class="muted" style="margin-top:.5rem"><a href="#" id="force-unlock" style="font-size:.8rem">Closed my exam by mistake — unlock anyway</a></p>';
    const un = document.getElementById('force-unlock');
    if (un) un.addEventListener('click', (e) => {
      e.preventDefault();
      localStorage.removeItem('sp_exam_lock');
      delete list.dataset.locked;
      API.get('/ai/coach').then(render).catch(console.error);
      API.toast('Assistant unlocked', 'ok');
    });
  }

  function render(msgs) {
    let last = null;
    list.innerHTML =
      msgs
        .map((m) => {
          const mine = m.role === 'student';
          const time = (m.created_at || '').slice(11, 16);
          const grouped = last !== null && last.mine === mine && last.day === (m.created_at || '').slice(0, 10);
          last = { mine, day: (m.created_at || '').slice(0, 10) };
          return `<div class="chat-row ${mine ? 'me' : ''}">
          <span class="chat-avatar">${mine ? myInitials : 'AI'}</span>
          <div class="chat-bubble ${mine ? 'mine' : ''} ${grouped ? 'grouped' : ''}">
            ${grouped ? '' : `<span class="chat-who">${mine ? 'You' : 'Study coach'}</span>`}
            ${esc(m.text)}
            <span class="chat-time">${time}</span>
          </div>
        </div>`;
        })
        .join('') ||
      '<p class="muted">Ask about any course topic — or just say “what should I study today?” and the coach reads your past answers to point you at your weak spots.</p>';
    list.scrollTop = list.scrollHeight;
  }

  API.get('/ai/coach').then((msgs) => { if (examLockActive()) return renderLock(); render(msgs); }).catch(console.error);
  if (examLockActive()) renderLock();
  setInterval(() => {
    if (examLockActive()) {
      if (!list.dataset.locked) {
        renderLock();
        list.dataset.locked = '1';
      }
    } else if (list.dataset.locked) {
      delete list.dataset.locked;
      API.get('/ai/coach').then(render).catch(console.error);
    }
  }, 1000);

  const send = async () => {
    if (examLockActive()) {
      renderLock();
      list.dataset.locked = '1';
      API.toast('Exam in progress — hand in your paper first', 'err');
      return;
    }
    const question = input.value.trim();
    if (!question && !pendingImage) return;
    input.value = '';
    const sendBtn = form.querySelector('button[type=submit]');
    sendBtn.disabled = true;
    render((await API.get('/ai/coach').catch(() => [])).concat([{ role: 'student', text: question || '[sent a photo of a page]', created_at: '…sent' }]));
    const pending = document.createElement('div');
    pending.className = 'chat-row';
    pending.innerHTML = '<span class="chat-avatar">AI</span><div class="chat-bubble"><span class="chat-who">Study coach</span><span class="muted"></span></div>';
    pending.querySelector('.muted').textContent = 'Thinking about your courses and your past answers… this can take a short while.';
    list.appendChild(pending);
    list.scrollTop = list.scrollHeight;
    try {
      await API.post('/ai/coach', { question, image: pendingImage });
      pendingImage = null;
      photoNote.hidden = true;
      photoFile.value = '';
      render(await API.get('/ai/coach'));
    } catch (err) {
      pending.querySelector('.muted').textContent = `Could not answer: ${err.message}. Press send again to retry.`;
      API.toast(err.message, 'err');
    }
    sendBtn.disabled = false;
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    send();
  });

  // photo of a lesson page: the coach reads it and explains it, personalized
  let pendingImage = null;
  const photoBtn = document.getElementById('coach-photo-btn');
  const photoFile = document.getElementById('coach-photo-file');
  const photoNote = document.getElementById('coach-photo-note');
  if (photoBtn && photoFile) {
    photoBtn.addEventListener('click', () => photoFile.click());
    photoFile.addEventListener('change', async () => {
      const f = photoFile.files[0];
      if (!f) return;
      try {
        pendingImage = await API.imageToDataUrl(f);
        photoNote.hidden = false;
        photoNote.textContent = 'Photo attached — it will be read and explained. Press Send.';
      } catch {
        API.toast('Could not read that photo', 'err');
      }
    });
  }
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); send(); }
  });

  document.getElementById('coach-reset').addEventListener('click', async () => {
    try {
      await API.del('/ai/coach');
      render([]);
      API.toast('Chat cleared', 'ok');
    } catch (err) {
      API.toast(err.message, 'err');
    }
  });
})();
