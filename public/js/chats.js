// chats.js — group chats + DMs with 3s polling.
(async () => {
  API.requireLogin();

  const state = { group: null, peer: null };
  const groupList = document.getElementById('group-list');
  const dmList = document.getElementById('dm-list');
  const msgList = document.getElementById('msg-list');
  const chatForm = document.getElementById('chat-form');

  function renderMsgs(messages) {
    msgList.innerHTML =
      messages
        .map(
          (m) => `<div class="msg ${m.direction === 'me' ? 'me' : ''}">
        ${m.direction === 'me' ? '' : `<span class="sender">${m.sender_name}</span>`}
        ${m.body}
        <span class="time">${m.created_at?.slice(11, 16) ?? ''}</span></div>`
        )
        .join('') || '<p class="muted">No messages — say hi!</p>';
    msgList.scrollTop = msgList.scrollHeight;
  }

  async function refresh() {
    // poll the currently open conversation
    try {
      if (state.group) renderMsgs(await API.get(`/messages/groups/${state.group}/messages`));
      else if (state.peer) renderMsgs(await API.get(`/messages/dm/${state.peer}/messages`));
    } catch { /* quiet poll */ }
  }

  async function loadSidebars() {
    const [groups, peers, contacts] = await Promise.all([
      API.get('/messages/groups'),
      API.get('/messages/dm/peers'),
      API.get('/messages/contacts'),
    ]);

    groupList.innerHTML =
      groups
        .map(
          (g) => `<div class="conv-item" data-group="${g.id}"><span>${g.name}</span><span class="meta">${g.member_count}</span></div>`
        )
        .join('') || '<p class="muted">No groups yet.</p>';
    groupList.querySelectorAll('[data-group]').forEach((el) =>
      el.addEventListener('click', () => openGroup(el.dataset.group, el.textContent.trim()))
    );

    dmList.innerHTML =
      peers
        .map(
          (p) => `<div class="conv-item" data-peer="${p.peer_id}"><span>${p.peer_name}</span><span class="meta">${p.last_time?.slice(11, 16) ?? ''}</span></div>`
        )
        .join('') || '<p class="muted">No conversations yet.</p>';
    dmList.querySelectorAll('[data-peer]').forEach((el) =>
      el.addEventListener('click', () => openDm(el.dataset.peer, el.textContent.trim()))
    );

    document.getElementById('contact-list').innerHTML = contacts
      .map((c) => `<div class="conv-item" data-new="${c.id}"><span>${c.name}</span><span class="meta">${c.role}</span></div>`)
      .join('');
    document.getElementById('contact-list').querySelectorAll('[data-new]').forEach((el) =>
      el.addEventListener('click', async () => {
        await openDm(el.dataset.new, el.textContent.trim());
        await loadSidebars();
      })
    );
  }

  async function openGroup(id, name) {
    state.group = Number(id);
    state.peer = null;
    document.getElementById('chat-title').innerHTML = `<h2>${name}</h2>`; // group
    chatForm.hidden = false;
    renderMsgs(await API.get(`/messages/groups/${id}/messages`));
  }

  async function openDm(id, name) {
    state.peer = Number(id);
    state.group = null;
    document.getElementById('chat-title').innerHTML = `<h2>${name}</h2>`; // DM
    chatForm.hidden = false;
    renderMsgs(await API.get(`/messages/dm/${id}/messages`));
  }

  chatForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = document.getElementById('chat-body').value;
    document.getElementById('chat-body').value = '';
    try {
      if (state.group) await API.post(`/messages/groups/${state.group}/messages`, { body });
      else if (state.peer) await API.post(`/messages/dm/${state.peer}/messages`, { body });
      await refresh();
    } catch (err) {
      API.toast(err.message, 'err');
    }
  });

  document.getElementById('new-group-btn').addEventListener('click', () => {
    const gf = document.getElementById('group-form');
    gf.hidden = !gf.hidden;
  });

  document.getElementById('group-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const created = await API.post('/messages/groups', { name: document.getElementById('group-name').value });
      document.getElementById('group-form').hidden = true;
      API.toast(`Group "${created.name}" created!`, 'ok');
      await loadSidebars();
      await openGroup(created.groupId, created.name);
    } catch (err) {
      API.toast(err.message, 'err');
    }
  });

  try {
    await loadSidebars();
    await refresh();
    setInterval(refresh, 3000);
  } catch (err) {
    console.error(err);
  }
})();
