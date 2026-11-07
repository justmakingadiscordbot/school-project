// assistant.js — the general AI study coach: cross-course chat that knows the
// student's course packs and their wrong answers, and tells them what to study.
(async () => {
  const me = API.requireLogin();

  const list = document.getElementById('coach-list');
  const form = document.getElementById('coach-form');
  const input = document.getElementById('coach-q');

  if (me.role !== 'student') {
    document.querySelector('.page').innerHTML =
      '<h1>AI Assistant</h1><p class="muted">The assistant is for students — it coaches them across their courses and past answers.</p>';
    return;
  }

  const myInitials = (me.name || '?').split(/\s+/).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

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
            ${m.text}
            <span class="chat-time">${time}</span>
          </div>
        </div>`;
        })
        .join('') ||
      '<p class="muted">Ask about any course topic — or just say “what should I study today?” and the coach reads your past answers to point you at your weak spots.</p>';
    list.scrollTop = list.scrollHeight;
  }

  API.get('/ai/coach').then(render).catch(console.error);

  const send = async () => {
    const question = input.value.trim();
    if (!question) return;
    input.value = '';
    const sendBtn = form.querySelector('button[type=submit]');
    sendBtn.disabled = true;
    render((await API.get('/ai/coach').catch(() => [])).concat([{ role: 'student', text: question, created_at: '…sent' }]));
    const pending = document.createElement('div');
    pending.className = 'chat-row';
    pending.innerHTML = '<span class="chat-avatar">AI</span><div class="chat-bubble"><span class="chat-who">Study coach</span><span class="muted"></span></div>';
    pending.querySelector('.muted').textContent = 'Thinking about your courses and your past answers… this can take a short while.';
    list.appendChild(pending);
    list.scrollTop = list.scrollHeight;
    try {
      await API.post('/ai/coach', { question });
      render(await API.get('/ai/coach'));
    } catch (err) {
      pending.querySelector('.muted').textContent = `Could not answer: ${err.message}. Press send again to retry.`;
    }
    sendBtn.disabled = false;
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    send();
  });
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
