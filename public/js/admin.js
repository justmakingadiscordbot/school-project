// admin.js — school tree, gift review, orders, users, adjustments, rooms (toast-driven).
(async () => {
  const me = API.requireLogin();
  const esc = API.esc;
  if (me.role !== 'admin') {
    document.querySelector('.page').innerHTML = '<h1>Admin only</h1><p>Your account does not have access to this page.</p>';
    return;
  }

  // ---------- school tree ----------
  let teachers = [];
  let studentDirectory = [];
  let treeCache = [];

  // ---------- your school (static — one school) ----------
  {
    document.getElementById('school-card').hidden = false;
    document.getElementById('school-name').textContent = 'My School';
  }

  // ---------- subjects (admin creates the curriculum, assigns teachers) ----------
  async function loadSubjects() {
    const subjects = await API.get('/subjects');
    const box = document.getElementById('subject-list');
    box.innerHTML = subjects
      .map(
        (s) => `<div class="review-card" data-subject="${s.id}">
        <div class="review-actions" style="justify-content:space-between;align-items:baseline">
          <span><strong>${esc(s.name)}</strong> <span class="muted">· group: ${esc(s.group_name || '-')} · teacher: ${esc(s.teacher_name || 'unassigned')} · ${s.lessons_count} lesson${s.lessons_count === 1 ? '' : 's'}</span></span>
          <button class="btn btn-danger btn-sm" data-sdel="${s.id}">Delete</button>
        </div>
      </div>`
      )
      .join('') || '<p class="muted">No subjects yet — create one above.</p>';
    box.querySelectorAll('[data-sdel]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this subject? Its lessons lose their subject home.')) return;
        try {
          await API.del(`/subjects/${btn.dataset.sdel}`);
          API.toast('Subject deleted', 'ok');
          await loadSubjects();
        } catch (err) { API.toast(err.message, 'err'); }
      })
    );
  }

  function populateSubjectTeachers() {
    const sel = document.getElementById('subject-teacher');
    sel.innerHTML = teachers
      .map((t) => `<option value="${t.id}">${esc(t.name)}</option>`)
      .join('') || '<option value="">(no teachers yet)</option>';
    const gsel = document.getElementById('subject-group');
    gsel.innerHTML = treeCache
      .map((g) => `<option value="${g.id}">${esc(g.name)}</option>`)
      .join('') || '<option value="">(no groups yet — create one first)</option>';
  }

  document.getElementById('subject-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await API.post('/subjects', {
        name: document.getElementById('subject-name').value,
        group_id: document.getElementById('subject-group').value || null,
        teacher_id: document.getElementById('subject-teacher').value || null,
      });
      API.toast(`Subject "${r.subject.name}" created for ${r.subject.group_name}`, 'gold');
      e.target.reset();
      await loadSubjects();
    } catch (err) {
      API.toast(err.message, 'err');
    }
  });

  async function refreshPickers() {
    populateSubjectTeachers();
    await loadSubjects();
  }

  async function loadPickers() {
    teachers = (await API.get('/admin/users')).filter((u) => u.role === 'teacher' || u.role === 'admin');
    studentDirectory = await API.get('/students');
  }

  async function loadGroups() {
    treeCache = await API.get('/groups');
    const box = document.getElementById('group-list');
    if (!treeCache.length) {
      box.innerHTML = '<p class="muted">No groups yet — create one above.</p>';
      return;
    }
    // fetch full detail per group in parallel (classes, assigned teachers)
    const details = await Promise.all(treeCache.map((g) => API.get(`/groups/${g.id}`)));
    const roomSelect = document.getElementById('room-group');
    roomSelect.innerHTML = treeCache.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join('');

    box.innerHTML = details
      .map((d) => {
        const g = d.group;
        const counts = treeCache.find((c) => c.id === g.id) || {};
        const assignedNames = d.teachers.filter((t) => d.assigned_teacher_ids.includes(t.id));
        const unassigned = d.teachers.filter((t) => !d.assigned_teacher_ids.includes(t.id));
        return `<div class="review-card" data-group="${g.id}">
        <div class="review-actions" style="align-items:baseline">
          <strong>${esc(g.name)}</strong>
          <span class="muted">${counts.classes_count} classes · ${counts.students_count} students · ${counts.teacher_count} teachers · ${counts.courses_count} courses</span>
          <button class="btn btn-danger btn-sm" data-gdel="${g.id}">Delete group</button>
        </div>
        <div class="review-actions" style="margin-top:.6rem">
          <strong>Classes:</strong>
          <div class="review-actions">${d.classes
            .map((k) => `<span class="tag">${esc(k.name)} (${k.students}) <button class="btn btn-ghost btn-sm" data-kdel="${k.id}" data-kname="${esc(k.name)}" style="padding:0 .25rem">×</button></span>`)
            .join('') || '<span class="muted">none</span>'}</div>
          <input data-kadd="${g.id}" placeholder="new class name" style="max-width:9rem" />
          <button class="btn btn-ghost btn-sm" data-kgo="${g.id}">Add class</button>
        </div>
        <div class="review-actions" style="margin-top:.5rem">
          <strong>Teachers:</strong>
          <div class="review-actions">${assignedNames
            .map((t) => `<span class="tag blue">${esc(t.name)} <button class="btn btn-ghost btn-sm" data-trevoke="${t.id}" data-tgroup="${g.id}" style="padding:0 .25rem">×</button></span>`)
            .join('') || '<span class="muted">none</span>'}</div>
          <select data-tgrant="${g.id}" style="max-width:12rem">
            ${unassigned.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}
          </select>
          <button class="btn btn-ghost btn-sm" data-tgo="${g.id}">Grant access</button>
        </div>
        <div class="review-actions" style="margin-top:.5rem">
          <strong>Place a student here:</strong>
          <select data-spick style="max-width:12rem">
            ${studentDirectory.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}
          </select>
          <select data-kpick="${g.id}" style="max-width:8rem">
            <option value="">(no class)</option>
            ${d.classes.map((k) => `<option value="${k.id}">${esc(k.name)}</option>`).join('')}
          </select>
          <button class="btn btn-ghost btn-sm" data-sgo="${g.id}">Move student</button>
        </div>
      </div>`;
      })
      .join('');

    // group actions
    box.querySelectorAll('[data-gdel]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this group? Classes detach and students stay in the portal.')) return;
        try {
          await API.del(`/groups/${btn.dataset.gdel}`);
          API.toast('Group deleted', 'ok');
          await refreshTree();
        } catch (err) { API.toast(err.message, 'err'); }
      })
    );
    box.querySelectorAll('[data-kgo]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        const input = box.querySelector(`[data-kadd="${btn.dataset.kgo}"]`);
        if (!input.value.trim()) return;
        try {
          await API.post(`/groups/${btn.dataset.kgo}/classes`, { name: input.value.trim() });
          API.toast('Class added', 'ok');
          await refreshTree();
        } catch (err) { API.toast(err.message, 'err'); }
      })
    );
    box.querySelectorAll('[data-kdel]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        if (!confirm(`Delete class "${btn.dataset.kname}"? Its students become unassigned.`)) return;
        try {
          await API.del(`/groups/${btn.dataset.tgroup || ''}/classes/${btn.dataset.kdel}`);
          API.toast('Class removed', 'ok');
          await refreshTree();
        } catch (err) { API.toast(err.message, 'err'); }
      })
    );
    box.querySelectorAll('[data-tgo]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        const sel = box.querySelector(`[data-tgrant="${btn.dataset.tgo}"]`);
        if (!sel.selectedOptions[0]) return;
        try {
          await API.post(`/groups/${btn.dataset.tgo}/teachers`, { user_ids: [Number(sel.value)] });
          API.toast('Teacher granted access', 'ok');
          await refreshTree();
        } catch (err) { API.toast(err.message, 'err'); }
      })
    );
    box.querySelectorAll('[data-trevoke]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        try {
          await API.del(`/groups/${btn.dataset.tgroup}/teachers/${btn.dataset.trevoke}`);
          API.toast('Access revoked', 'ok');
          await refreshTree();
        } catch (err) { API.toast(err.message, 'err'); }
      })
    );
    box.querySelectorAll('[data-sgo]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        const sid = box.querySelector(`[data-spick]`).value;
        const ksel = box.querySelector(`[data-kpick="${btn.dataset.sgo}"]`);
        try {
          const r = await API.post(`/groups/${btn.dataset.sgo}/students`, {
            user_ids: [Number(sid)],
            class_id: ksel.value ? Number(ksel.value) : null,
          });
          API.toast(`${r.assigned} student(s) placed in this group`, 'ok');
          await refreshTree();
        } catch (err) { API.toast(err.message, 'err'); }
      })
    );
  }

  document.getElementById('group-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await API.post('/groups', { name: document.getElementById('group-name').value });
      API.toast(`Group "${r.group.name}" created`, 'gold');
      e.target.reset();
      await refreshTree();
    } catch (err) { API.toast(err.message, 'err'); }
  });

  // ---------- roster: photo(s) of the name sheet -> AI accounts + PDF ----------
  let rosterFiles = [];
  const rosterInput = document.getElementById('roster-images');

  function refreshRosterGroupPickers() {
    const gsel = document.getElementById('roster-group');
    gsel.innerHTML = treeCache.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join('') || '<option value="">(no groups)</option>';
    fillRosterClasses();
  }
  function fillRosterClasses() {
    const gsel = document.getElementById('roster-group');
    const csel = document.getElementById('roster-class');
    const grp = treeCache.find((x) => x.id === Number(gsel.value));
    if (!grp) { csel.innerHTML = '<option value="">(no class)</option>'; return; }
    API.get(`/groups/${grp.id}`).then((d) => {
      csel.innerHTML = d.classes.map((k) => `<option value="${k.id}">${esc(k.name)}</option>`).join('') || '<option value="">(no class)</option>';
    }).catch(() => { csel.innerHTML = '<option value="">(no class)</option>'; });
  }
  document.getElementById('roster-group').addEventListener('change', fillRosterClasses);

  rosterInput.addEventListener('change', () => {
    rosterFiles = [...rosterInput.files].slice(0, 4);
    document.getElementById('roster-count').textContent = rosterFiles.length ? `${rosterFiles.length} photo(s) selected` : 'No photos selected';
    document.getElementById('roster-previews').innerHTML = rosterFiles
      .map((f) => `<img src="${URL.createObjectURL(f)}" alt="" style="width:74px;height:74px;object-fit:cover;border-radius:10px;border:1px solid var(--border)" />`)
      .join('');
    document.getElementById('roster-go').disabled = !rosterFiles.length;
  });

  document.getElementById('roster-add-photos').addEventListener('click', (e) => {
    e.preventDefault();
    rosterInput.click();
  });

  document.getElementById('roster-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const go = document.getElementById('roster-go');
    const bar = document.getElementById('roster-bar');
    const prog = document.getElementById('roster-progress');
    go.disabled = true;
    prog.hidden = false;
    let pct = 10;
    const tick = setInterval(() => { pct = Math.min(90, pct + 3); bar.style.width = pct + '%'; }, 400);
    try {
      const images = await Promise.all(rosterFiles.map((f) => new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(r.result);
        r.onerror = rej;
        r.readAsDataURL(f);
      })));
      const r = await API.post('/ai/roster', {
        group_id: Number(document.getElementById('roster-group').value) || null,
        class_id: Number(document.getElementById('roster-class').value) || null,
        images,
      });
      clearInterval(tick);
      bar.style.width = '100%';
      const rows = r.accounts.map((a) =>
        `<div class="ledger-row"><span class="amt">${esc(a.userId)}</span><span class="why">${esc(a.name)} — password: <code>${esc(a.password)}</code></span></div>`
      ).join('');
      document.getElementById('roster-result').innerHTML =
        `<div class="review-card"><strong>${r.accounts.length} account(s) created for ${esc(r.className)}</strong>` +
        (r.skippedDuplicates ? ` <span class="muted">(${r.skippedDuplicates} duplicate name(s) skipped)</span>` : '') +
        `<div style="margin-top:.5rem">${rows}</div>` +
        `<a class="btn btn-primary btn-sm" style="margin-top:.6rem" download="credentials.pdf" href="${r.pdf}">Download the credentials PDF</a></div>`;
      API.toast(`${r.accounts.length} accounts created — PDF ready to print`, 'gold');
      await refreshTree();
    } catch (err) {
      clearInterval(tick);
      prog.hidden = true;
      API.toast(err.message, 'err');
    }
    go.disabled = false;
  });

  // ---------- staff: add a teacher/admin by hand ----------
  document.getElementById('staff-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await API.post('/admin/staff', {
        name: document.getElementById('staff-name').value,
        role: document.getElementById('staff-role').value,
      });
      API.toast(r.message, 'gold');
      document.getElementById('staff-result').innerHTML =
        `<div class="review-card"><strong>${esc(r.name)}</strong> — login ID: <code>${esc(r.loginId)}</code> · password: <code>${esc(r.password)}</code></div>`;
      e.target.reset();
      await loadRoster();
    } catch (err) { API.toast(err.message, 'err'); }
  });

  async function refreshTree() {
    await loadPickers();
    await loadGroups();
    await refreshPickers();
    refreshRosterGroupPickers();
    if (typeof loadRooms === 'function') await loadRooms();
  }

  // ---------- chat rooms ----------
  async function loadRooms() {
    const rooms = await API.get('/messages/admin/rooms');
    const box = document.getElementById('room-list');
    const membersPicker = document.getElementById('room-members');
    if (membersPicker.hidden) return;
    if (teachers.length) {
      membersPicker.innerHTML = teachers
        .map((u) => `<option value="${u.id}">${esc(u.name)} (${esc(u.role)})</option>`)
        .join('');
    }
    box.innerHTML = rooms
      .map(
        (r) => `<div class="review-card">
      <div class="review-actions"><strong>${esc(r.name)}</strong><span class="tag blue">${esc(r.scope)}</span>
      <span class="muted">${r.member_count} members · owner: ${r.owner_name ?? '-'}</span></div>
      <div class="review-actions" style="margin-top:.5rem">
        <button class="btn btn-ghost btn-sm" data-rrename="${r.id}" data-rname="${esc(r.name)}">Rename</button>
        ${r.audience === 'custom' ? `<button class="btn btn-ghost btn-sm" data-rview="${r.id}">Members</button>` : '<span class="muted">scope room — everyone in range can read</span>'}
      </div>
      <div id="room-detail-${r.id}"></div>
    </div>`
      )
      .join('') || '<p class="muted">No rooms yet.</p>';

    box.querySelectorAll('[data-rrename]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        const next = prompt('New room name:', btn.dataset.rname);
        if (!next || !next.trim()) return;
        try {
          await API.patch(`/messages/admin/rooms/${btn.dataset.rrename}`, { name: next.trim() });
          API.toast('Room renamed', 'ok');
          await loadRooms();
        } catch (err) { API.toast(err.message, 'err'); }
      })
    );

    box.querySelectorAll('[data-rview]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        const rid = btn.dataset.rview;
        const members = await API.get(`/messages/admin/rooms/${rid}/members`);
        const pickerId = `rpick-${rid}`;
        document.getElementById(`room-detail-${rid}`).innerHTML = `
          <div class="review-card">
            <p><strong>Members:</strong> ${members.map((m) => `${esc(m.name)} <span class="muted">(${esc(m.role)})</span>`).join(', ') || 'none'}</p>
            <div class="review-actions">${members
              .map((m) => `<button class="btn btn-danger btn-sm" data-rm="${rid}-${m.id}">Remove ${esc(m.name)}</button>`)
              .join('')}</div>
            <select id="${pickerId}" multiple style="min-height:6rem"></select>
            <div class="review-actions" style="margin-top:.4rem">
              <button class="btn btn-primary btn-sm" data-radd="${rid}">Add selected</button>
            </div>
          </div>`;
        membersPicker.innerHTML = teachers
          .map((u) => `<option value="${u.id}">${esc(u.name)} (${esc(u.role)})</option>`)
          .join('');
        document.querySelectorAll(`[data-rm^="${rid}-"]`).forEach((rm) =>
          rm.addEventListener('click', async () => {
            const [, uid] = rm.dataset.rm.split('-');
            try {
              await API.del(`/messages/admin/rooms/${rid}/members/${uid}`);
              API.toast('Member removed', 'ok');
              await loadRooms();
            } catch (err) { API.toast(err.message, 'err'); }
          })
        );
        document.querySelector(`[data-radd="${rid}"]`).addEventListener('click', async () => {
          const sel = [...document.getElementById(pickerId).selectedOptions].map((o) => o.value);
          try {
            const r = await API.post(`/messages/admin/rooms/${rid}/members`, { user_ids: sel });
            API.toast(`${r.added} member(s) added to room`, 'ok');
            await loadRooms();
          } catch (err) { API.toast(err.message, 'err'); }
        });
      })
    );
  }

  // scope picker behavior on the create-room form
  const roomScope = document.getElementById('room-scope');
  const roomGroupWrap = document.getElementById('room-group-wrap');
  const roomClassWrap = document.getElementById('room-class-wrap');
  const roomMembers = document.getElementById('room-members');

  function syncRoomForm() {
    const scope = roomScope.value;
    roomGroupWrap.hidden = !(scope === 'group' || scope === 'class');
    roomClassWrap.hidden = scope !== 'class';
    roomMembers.hidden = scope !== 'custom';
  }
  roomScope.addEventListener('change', syncRoomForm);
  document.getElementById('room-group').addEventListener('change', async () => {
    if (roomScope.value !== 'class') return;
    try {
      const d = await API.get(`/groups/${document.getElementById('room-group').value}`);
      document.getElementById('room-class').innerHTML = d.classes
        .map((k) => `<option value="${k.id}">${esc(k.name)}</option>`)
        .join('');
    } catch (err) { API.toast(err.message, 'err'); }
  });

  document.getElementById('room-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const scope = roomScope.value;
    const body = {
      name: document.getElementById('room-name').value,
      audience: scope,
      group_id: Number(document.getElementById('room-group').value) || null,
      class_id: Number(document.getElementById('room-class').value) || null,
      members: [...roomMembers.selectedOptions].map((o) => o.value),
    };
    try {
      const r = await API.post('/messages/groups', body);
      API.toast(`Room "${r.name}" created!`, 'gold');
      e.target.reset();
    
  // ---------- AI admin assistant ----------
  const aiList = document.getElementById('admin-ai-list');
  const aiInput = document.getElementById('admin-ai-input');
  const aiSend = document.getElementById('admin-ai-send');
  const aiHistory = [];
  let aiBusy = false;

  function aiRender(msgs) {
    aiList.innerHTML = msgs.map((m) => {
      const mine = m.role === 'admin';
      return `<div class="chat-row ${mine ? 'me' : ''}">
        <div class="chat-bubble ${mine ? 'mine' : ''}">
          <span class="chat-who">${mine ? 'You' : 'AI Assistant'}</span>
          ${esc(m.text)}
        </div>
      </div>`;
    }).join('') || '<p class="muted">Type what you want to do — the AI handles it.</p>';
    aiList.scrollTop = aiList.scrollHeight;
  }

  aiSend.addEventListener('click', async () => {
    if (aiBusy) return;
    const msg = aiInput.value.trim();
    if (!msg) return;
    aiInput.value = '';
    aiBusy = true;
    aiSend.disabled = true;
    aiHistory.push({ role: 'admin', message: msg });
    aiRender([{ role: 'admin', text: msg }]);

    try {
      const r = await API.post('/ai/admin-assistant', { message: msg, history: aiHistory.slice(-8) });
      const reply = r.reply || r.message || 'Done.';
      aiHistory.push({ role: 'ai', reply });
      if (r.action) {
        const exec = await API.post('/ai/admin-assistant/execute', { action: r.action, params: r.parameters || r.params || {} });
        const finalReply = exec.reply || exec.message || reply;
        aiHistory.push({ role: 'ai', reply: finalReply });
        aiRender([{ role: 'ai', text: finalReply }]);
        await refreshTree();
        await loadRoster();
      } else {
        aiRender([{ role: 'ai', text: reply }]);
      }
    } catch (err) {
      aiHistory.push({ role: 'ai', reply: err.message });
      aiRender([{ role: 'ai', text: err.message }]);
    }
    aiBusy = false;
    aiSend.disabled = false;
    aiList.scrollTop = aiList.scrollHeight;
  });

  aiInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); aiSend.click(); }
  });

  aiRender([]);

  syncRoomForm();
      await loadRooms();
    } catch (err) { API.toast(err.message, 'err'); }
  });

  // ---------- economy / admin ----------
  async function loadOrders() {
    const orders = await API.get('/market/pending');
    document.getElementById('order-queue').innerHTML = orders.length
      ? orders
          .map(
            (p) => `<div class="review-card">
          <strong>${esc(p.buyer_name)}</strong> (${esc(p.buyer_role)}) — ${p.qty}× ${esc(p.item_name)} — ${p.cost_total} pts · ${p.created_at?.slice(0, 10)}
          <div class="review-actions"><button class="btn btn-primary btn-sm" data-p="${p.id}">Mark fulfilled</button></div>
        </div>`
          )
          .join('')
      : '<p class="muted">Nothing pending.</p>';
    document.querySelectorAll('#order-queue button').forEach((btn) =>
      btn.addEventListener('click', async () => {
        try {
          await API.post(`/market/purchases/${btn.dataset.p}/fulfill`);
          API.toast('Order fulfilled!', 'ok');
          await loadOrders();
        } catch (err) {
          API.toast(err.message, 'err');
        }
      })
    );
  }

  // ---------- users: lookup by ID, assign role, kick out of the school ----------
  function userCard(u) {
    return `<div class="review-card">
      <div class="review-actions" style="justify-content:space-between;align-items:baseline">
        <span><strong>${esc(u.name)}</strong> <code>${esc(u.member_no ?? '')}</code> <span class="muted">${esc(u.email)}</span></span>
        <span class="tag ${u.role === 'admin' ? 'blue' : ''}">${esc(u.role)}</span>
      </div>
      <p class="muted" style="margin:.35rem 0 .6rem">${u.balance} pts · joined ${u.created_at?.slice(0, 10) ?? ''}</p>
      <div class="review-actions">
        <select id="lookup-role">
          ${['student', 'teacher', 'admin'].map((r) => `<option ${r === u.role ? 'selected' : ''}>${r}</option>`).join('')}
        </select>
        <button class="btn btn-primary btn-sm" id="lookup-save">Save role</button>
        <button class="btn btn-danger btn-sm" id="lookup-kick">Kick out of school</button>
      </div>
    </div>`;
  }

  function wireUserCard(u) {
    document.getElementById('lookup-save').addEventListener('click', async () => {
      const role = document.getElementById('lookup-role').value;
      try {
        await API.post(`/admin/users/${u.id}/role`, { role });
        API.toast(`${u.name} is now a ${role}`, 'ok');
        await loadRoster();
        await runLookup(u.member_no ?? String(u.id)); // re-render the card with the fresh role
      } catch (err) { API.toast(err.message, 'err'); }
    });
    document.getElementById('lookup-kick').addEventListener('click', async () => {
      if (!confirm(`Kick ${u.name} out of the school? They keep their account but lose the school, their group and their grants.`)) return;
      try {
        const r = await API.post(`/admin/users/${u.id}/kick`);
        API.toast(r.message, 'ok');
        document.getElementById('user-result').innerHTML = '<p class="muted">Member removed from the school.</p>';
        await loadRoster();
      } catch (err) { API.toast(err.message, 'err'); }
    });
  }

  async function runLookup(value) {
    const box = document.getElementById('user-result');
    box.innerHTML = '<p class="muted">Searching…</p>';
    try {
      const u = await API.get(`/admin/users/lookup/${encodeURIComponent(value.trim())}`);
      box.innerHTML = userCard(u);
      wireUserCard(u);
    } catch (err) {
      box.innerHTML = `<p class="muted">${esc(err.message)}</p>`;
    }
  }

  document.getElementById('user-lookup').addEventListener('submit', (e) => {
    e.preventDefault();
    runLookup(document.getElementById('lookup-input').value);
  });

  // compact roster: member IDs for reference — click one to look them up
  async function loadRoster() {
    const users = await API.get('/admin/users');
    document.getElementById('user-roster').innerHTML =
      '<h3 style="margin-bottom:.5rem">Members (click an ID to manage)</h3>' +
      (users
        .map(
          (u) => `<div class="ledger-row" data-lookup="${esc(u.member_no ?? u.id)}" style="cursor:pointer">
          <span class="amt">${esc(u.member_no ?? '#' + u.id)}</span>
          <span class="why">${esc(u.name)} · ${esc(u.role)}</span>
        </div>`
        )
        .join('') || '<p class="muted">No members yet.</p>');
    document.querySelectorAll('#user-roster [data-lookup]').forEach((row) =>
      row.addEventListener('click', () => {
        document.getElementById('lookup-input').value = row.dataset.lookup;
        runLookup(row.dataset.lookup);
      })
    );
  }

  document.getElementById('adjust-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await API.post('/admin/points-adjust', {
        user_id: Number(document.getElementById('adj-user').value),
        amount: Number(document.getElementById('adj-amount').value),
        reason: document.getElementById('adj-reason').value,
      });
      API.toast('Points adjusted', 'gold');
      e.target.reset();
      await loadRoster();
    } catch (err) {
      API.toast(err.message, 'err');
    }
  });


  // ---------- AI admin assistant ----------
  const aiList = document.getElementById('admin-ai-list');
  const aiInput = document.getElementById('admin-ai-input');
  const aiSend = document.getElementById('admin-ai-send');
  const aiHistory = [];
  let aiBusy = false;

  function aiRender(msgs) {
    aiList.innerHTML = msgs.map((m) => {
      const mine = m.role === 'admin';
      return `<div class="chat-row ${mine ? 'me' : ''}">
        <div class="chat-bubble ${mine ? 'mine' : ''}">
          <span class="chat-who">${mine ? 'You' : 'AI Assistant'}</span>
          ${esc(m.text)}
        </div>
      </div>`;
    }).join('') || '<p class="muted">Type what you want to do — the AI handles it.</p>';
    aiList.scrollTop = aiList.scrollHeight;
  }

  aiSend.addEventListener('click', async () => {
    if (aiBusy) return;
    const msg = aiInput.value.trim();
    if (!msg) return;
    aiInput.value = '';
    aiBusy = true;
    aiSend.disabled = true;
    aiHistory.push({ role: 'admin', message: msg });
    aiRender([{ role: 'admin', text: msg }]);

    try {
      const r = await API.post('/ai/admin-assistant', { message: msg, history: aiHistory.slice(-8) });
      const reply = r.reply || r.message || 'Done.';
      aiHistory.push({ role: 'ai', reply });
      if (r.action) {
        const exec = await API.post('/ai/admin-assistant/execute', { action: r.action, params: r.parameters || r.params || {} });
        const finalReply = exec.reply || exec.message || reply;
        aiHistory.push({ role: 'ai', reply: finalReply });
        aiRender([{ role: 'ai', text: finalReply }]);
        await refreshTree();
        await loadRoster();
      } else {
        aiRender([{ role: 'ai', text: reply }]);
      }
    } catch (err) {
      aiHistory.push({ role: 'ai', reply: err.message });
      aiRender([{ role: 'ai', text: err.message }]);
    }
    aiBusy = false;
    aiSend.disabled = false;
    aiList.scrollTop = aiList.scrollHeight;
  });

  aiInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); aiSend.click(); }
  });

  aiRender([]);

  syncRoomForm();
  try {
    await refreshTree();
    await Promise.all([loadOrders(), loadRoster(), loadRooms()]);
  } catch (err) {
    console.error(err);
  }
})();
