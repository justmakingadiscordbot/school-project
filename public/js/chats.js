// chats.js — messenger-style: scoped rooms + direct messages, with your school tree only.
(async () => {
  const me = API.requireLogin();
  const myInitials = (me.name || '?').split(/\s+/).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

  const roomList = document.getElementById('room-list');
  const roomBtn = document.getElementById('new-room-btn');
  const roomForm = document.getElementById('room-form');
  const panel = document.getElementById('msg-list');
  const chatTitle = document.getElementById('chat-title');
  const chatForm = document.getElementById('chat-form');
  const chatBody = document.getElementById('chat-body');

  const initial = (name) => (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  const day = (ts) => (ts || '').slice(0, 10);

  let mode = null; // { type: 'room', id } | { type: 'dm', id, name }
  let pollTimer = null;

  function renderFlow(container, messages) {
    // messenger flow: day separators, consecutive-message grouping, avatars
    let lastSender = null;
    let lastDay = null;
    let lastMine = false;
    container.innerHTML =
      messages
        .map((m) => {
          const mine = m.direction ? m.direction === 'me' : m.sender_id === me.id;
          const mDay = day(m.created_at);
          const who = mine ? '' : m.sender_name;
          let html = '';
          if (mDay !== lastDay) {
            html += `<div class="day-chip">${new Date(m.created_at || Date.now()).toLocaleDateString([], { month: 'short', day: 'numeric' })}</div>`;
            lastDay = mDay;
            lastSender = null;
          }
          const grouped = lastSender !== null && lastSender === (who || '#' + m.sender_id) && lastMine === mine;
          lastSender = who || '#' + m.sender_id;
          lastMine = mine;
          const showHead = !grouped;
          html += `<div class="chat-row ${mine ? 'me' : ''}">
          <span class="chat-avatar">${mine ? myInitials : initial(who)}</span>
        <div class="chat-bubble ${mine ? 'mine' : ''} ${grouped ? 'grouped' : ''}">
          ${showHead && !mine ? `<span class="chat-who">${who}</span>` : ''}
          ${m.body}
          <span class="chat-time">${(m.created_at || '').slice(11, 16) || ''}</span>
        </div>
      </div>`;
          return html;
        })
        .join('') || '<p class="muted">No messages yet — say hello.</p>';
    container.scrollTop = container.scrollHeight;
  }

  async function showRoom(id, name, scope) {
    mode = { type: 'room', id };
    chatTitle.innerHTML = `<h2>${name}</h2><span class="scope">${scope}</span>`;
    chatForm.hidden = false;
    const messages = await API.get(`/messages/groups/${id}/messages`);
    renderFlow(panel, messages);
    setActive(`room-${id}`);
  }

  async function showDm(id, name) {
    mode = { type: 'dm', id, name };
    chatTitle.innerHTML = `<h2>${name}</h2><span class="scope">direct</span>`;
    chatForm.hidden = false;
    const messages = await API.get(`/messages/dm/${id}/messages`);
    renderFlow(panel, messages);
    setActive(`dm-${id}`);
  }

  function setActive(id) {
    document.querySelectorAll('[data-sid]').forEach((el) => el.classList.toggle('active', el.dataset.sid === id));
  }

  async function load() {
    try {
      const [rooms, peers, contacts] = await Promise.all([
        API.get('/messages/groups'),
        API.get('/messages/dm/peers'),
        API.get('/messages/contacts'),
      ]);

      const roomHtml = rooms
        .map((r) => {
          const stamp = r.audience === 'group' ? 'GR' : r.audience === 'class' ? 'CL' : 'ST';
          return `<div class="conv-item" data-sid="room-${r.id}" data-room="${r.id}" data-name="${r.name}" data-scope="${r.scope}">
          <span class="chat-stamp">${stamp}</span>
          <span class="chat-head">
            <span class="chat-name">${r.name}</span>
            ${r.last_time ? `<span class="msg-preview" data-preview="${r.id}"></span>` : ''}
          </span>
          <span class="meta">${r.scope}</span>
        </div>`;
        })
        .join('');
      const dmHtml =
        peers
          .map(
            (p) => `<div class="conv-item" data-sid="dm-${p.peer_id}" data-dm="${p.peer_id}" data-name="${p.peer_name}">
          <span class="chat-stamp">${initial(p.peer_name)}</span>
          <span class="chat-head"><span class="chat-name">${p.peer_name}</span></span>
        </div>`
          )
          .join('') || '<p class="muted" style="padding:.4rem .6rem">Pick a contact below to start a DM.</p>';

      roomList.innerHTML = roomHtml
        ? `<div class="conv-label" style="padding:.35rem .6rem 0;font-size:.66rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)">Rooms</div>${roomHtml}`
        : '';
      if (peers.length) {
        roomList.innerHTML += rooms.length
          ? `<div class="conv-label" style="padding:.8rem .6rem 0;font-size:.66rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)">Direct messages</div>${dmHtml}`
          : dmHtml;
      }
      document.getElementById('room-contacts').innerHTML = contacts
        .map((c) => `<label style="display:flex;gap:.45rem;align-items:center;padding:.25rem 0;font-size:.88rem">
        <input type="checkbox" value="${c.id}" style="width:auto" /> ${c.name} <span class="muted" style="font-size:.7rem;text-transform:uppercase">${c.role}</span>
      </label>`)
        .join('');

      document.querySelectorAll('[data-room]').forEach((el) =>
        el.addEventListener('click', () => showRoom(Number(el.dataset.room), el.dataset.name, el.dataset.scope).catch((e) => API.toast(e.message, 'err')))
      );
      document.querySelectorAll('[data-dm]').forEach((el) =>
        el.addEventListener('click', () => showDm(Number(el.dataset.dm), el.dataset.name).catch((e) => API.toast(e.message, 'err')))
      );
    } catch (err) {
      API.toast(err.message, 'err');
    }

    // lightweight poll: refresh the open conversation
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(async () => {
      if (!mode) return;
      try {
        const messages =
          mode.type === 'room'
            ? await API.get(`/messages/groups/${mode.id}/messages`)
            : await API.get(`/messages/dm/${mode.id}/messages`);
        const last = messages.at(-1);
        const lastEl = panel.lastElementChild;
        // skip repaint while the flow is unchanged
        if (!last || !lastEl || lastEl.textContent.slice(0, 60) !== (last.body || '').slice(0, 60)) {
          renderFlow(panel, messages);
        }
      } catch { /* transient errors ignored */ }
    }, 3000);
  }

  chatForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!mode) return;
    const body = chatBody.value.trim();
    if (!body) return;
    chatBody.value = '';
    try {
      if (mode.type === 'room') {
        await API.post(`/messages/groups/${mode.id}/messages`, { body });
        renderFlow(panel, await API.get(`/messages/groups/${mode.id}/messages`));
      } else {
        await API.post(`/messages/dm/${mode.id}/messages`, { body });
        renderFlow(panel, await API.get(`/messages/dm/${mode.id}/messages`));
      }
    } catch (err) {
      API.toast(err.message, 'err');
    }
  });

  roomBtn.addEventListener('click', async () => {
    roomForm.hidden = !roomForm.hidden;
    if (roomForm.hidden) return;
    roomForm.querySelector('button[type=submit]').disabled = true;
    try {
      const contacts = await API.get('/messages/contacts');
      document.getElementById('room-contacts').innerHTML = contacts
        .map((c) => `<label style="display:flex;gap:.45rem;align-items:center;padding:.25rem 0;font-size:.88rem">
        <input type="checkbox" value="${c.id}" style="width:auto" /> ${c.name} <span class="muted" style="font-size:.7rem;text-transform:uppercase">${c.role}</span>
      </label>`)
        .join('');
      roomForm.querySelector('button[type=submit]').disabled = false;
    } catch (err) {
      API.toast(err.message, 'err');
    }
  });

  roomForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('room-name').value.trim();
    const memberIds = [...document.querySelectorAll('#room-contacts input:checked')].map((c) => Number(c.value));
    if (!name) return;
    try {
      const r = await API.post('/messages/groups', { name, audience: 'custom', members: memberIds });
      API.toast(`Study group "${r.name}" created`, 'gold');
      roomForm.reset();
      roomForm.hidden = true;
      await load();
      await showRoom(r.roomId, name, 'study group');
    } catch (err) {
      API.toast(err.message, 'err');
    }
  });

  load();
})();
