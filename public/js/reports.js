// reports.js — the report-a-problem inbox. Writers see their own threads; the
// HR desk gets AI-sorted tabs (a priority queue, one tab per problem type, a
// separate bucket for random/unclear messages) plus the unfiltered list.
(() => {
  const me = API.requireLogin();
  const esc = API.esc;
  const isDesk = ['hr', 'admin'].includes(me.role);

  const SEV = { 1: 'Low', 2: 'Minor', 3: 'Moderate', 4: 'Serious', 5: 'Critical' };
  const STATUS = { open: 'Open', in_review: 'In review', resolved: 'Resolved' };
  const CATS = {
    safety: 'Safety', conduct: 'Conduct', grades: 'Grades', account: 'Accounts',
    payments: 'Payments', technical: 'Technical', other: 'Other', unclear: 'Unclear / random',
  };
  const TAB_ORDER = ['safety', 'conduct', 'grades', 'account', 'payments', 'technical', 'other', 'unclear'];

  const when = (value) => {
    if (!value) return '';
    const d = new Date(String(value).replace(' ', 'T') + (String(value).includes('Z') ? '' : 'Z'));
    if (Number.isNaN(d.getTime())) return String(value);
    return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };
  const sevChip = (r) => `<span class="rp-chip sev-${r.severity}">${SEV[r.severity] || 'Moderate'}</span>`;
  const statusChip = (r) => `<span class="rp-chip st-${r.status}">${STATUS[r.status] || 'Open'}</span>`;
  const aiChip = (r) =>
    r.ai_status === 'pending' ? '<span class="rp-chip ai-pending">AI reading</span>' :
    r.ai_status === 'failed' ? '<span class="rp-chip ai-failed">AI check needed</span>' :
    r.category === 'unclear' ? '<span class="rp-chip ai-unclear">Possible random</span>' : '';
  const aiBox = (r) =>
    r.ai_status === 'pending'
      ? '<div class="rp-ai-box"><b>AI is reading this report…</b><br><small>The original message is already safe and visible below.</small></div>'
      : r.ai_summary
        ? `<div class="rp-ai-box"><b>AI cleaned summary</b>${r.ai_status === 'failed' ? ' <span class="rp-chip ai-failed">needs a human check</span>' : ''}<br>${esc(r.ai_summary)}</div>`
        : '';

  const bubbles = (r, viewerId) =>
    `<div class="rp-bubbles">
       <div class="rp-bubble ${r.author_id === viewerId ? 'me' : 'them'}">
         <span class="rp-who">${esc(r.author_name)} · ${esc(r.author_role)}</span>
         ${esc(r.body)}
         <small>${when(r.created_at)}</small>
       </div>
       ${(r.replies || [])
         .map(
           (x) => `<div class="rp-bubble ${x.author_id === viewerId ? 'me' : 'them'}">
             <span class="rp-who">${esc(x.author_name)} · ${esc(x.author_role)}</span>
             ${esc(x.body)}
             <small>${when(x.created_at)}</small>
           </div>`
         )
         .join('')}
     </div>`;

  /* ───────────────────────── writer view ───────────────────────── */
  function initWriter() {
    const form = document.getElementById('report-form');
    const title = document.getElementById('rp-new-title');
    const body = document.getElementById('rp-new-body');
    const category = document.getElementById('rp-new-category');
    const send = document.getElementById('rp-send');
    const hint = document.getElementById('rp-form-hint');
    const list = document.getElementById('rp-mine');
    let poll = null;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (title.value.trim().length < 3) return (hint.textContent = 'Add a title of at least 3 characters.');
      if (body.value.trim().length < 10) return (hint.textContent = 'Describe the problem in at least 10 characters.');
      send.disabled = true;
      send.textContent = 'Sending…';
      try {
        await API.post('/reports', { title: title.value, body: body.value, category: category.value });
        API.toast('Report sent to the HR desk', 'ok');
        form.reset();
        hint.textContent = 'Sent. You can follow the thread below.';
        await loadMine();
      } catch (err) {
        hint.textContent = err.message;
        API.toast(err.message, 'err');
      } finally {
        send.disabled = false;
        send.textContent = 'Send to HR';
      }
    });

    async function loadMine() {
      clearTimeout(poll);
      try {
        const rows = await API.get('/reports/mine');
        if (!rows.length) {
          list.innerHTML = '<p class="muted">No reports yet. Anything you send the HR desk appears here, with its replies.</p>';
          return;
        }
        list.innerHTML = rows
          .map(
            (r) => `<article class="rp-item" data-id="${r.id}">
              <div class="rp-item-top"><h3>${esc(r.title)}</h3>${sevChip(r)}</div>
              <div class="rp-item-meta">
                ${statusChip(r)} ${aiChip(r)}
                <span>${CATS[r.category] || 'Other'}</span>
                <span>· ${when(r.created_at)}</span>
              </div>
              ${aiBox(r)}
              ${bubbles(r, me.id)}
              <form class="rp-reply" data-reply="${r.id}">
                <textarea name="body" rows="2" maxlength="3000" placeholder="Reply to the HR desk…" aria-label="Reply"></textarea>
                <div class="rp-reply-actions"><button class="btn btn-primary btn-sm" type="submit">Reply</button></div>
              </form>
            </article>`
          )
          .join('');
        if (rows.some((r) => r.ai_status === 'pending')) poll = setTimeout(loadMine, 2500);
      } catch (err) {
        list.innerHTML = `<p class="muted">${esc(err.message)}</p>`;
      }
    }

    list.addEventListener('submit', async (e) => {
      const f = e.target.closest('form[data-reply]');
      if (!f) return;
      e.preventDefault();
      const id = f.dataset.reply;
      const text = f.querySelector('textarea').value.trim();
      if (text.length < 2) return;
      const btn = f.querySelector('button');
      btn.disabled = true;
      btn.textContent = 'Sending…';
      try {
        await API.post(`/reports/${id}/reply`, { body: text });
        await loadMine();
      } catch (err) {
        API.toast(err.message, 'err');
        btn.disabled = false;
        btn.textContent = 'Reply';
      }
    });

    document.getElementById('rp-refresh').addEventListener('click', loadMine);
    loadMine();
  }

  /* ───────────────────────── HR desk view ───────────────────────── */
  function initDesk() {
    document.getElementById('desk-view').hidden = false;
    document.getElementById('writer-view').hidden = true;
    document.getElementById('rp-title').textContent = 'HR desk — reports';
    document.getElementById('rp-sub').textContent =
      'Every message from students, teachers and parents, sorted by the AI into problem types. Random or unclear messages get their own tab instead of polluting the queue.';

    const list = document.getElementById('rp-desk-list');
    const detail = document.getElementById('rp-detail');
    const head = document.getElementById('rp-desk-head');
    const note = document.getElementById('rp-desk-note');
    const tabsEl = document.getElementById('hr-tabs');
    let view = 'ai';
    let selected = null;
    let poll = null;
    let lastCounts = null;

    const stat = (id, value) => {
      const el = document.getElementById(id);
      if (el) API.countUp(el, value);
    };

    const noteFor = (key) => {
      if (key === 'all') {
        return 'The raw, unfiltered list — exactly what people wrote. If the AI missed something, it is here.';
      }
      if (key === 'unclear') {
        return 'The AI thinks these are tests, jokes or random text. Read them yourself — a real problem may be hiding here.';
      }
      if (key === 'ai') {
        return 'Sorted by seriousness after an AI-cleaned summary. It can be wrong — the <b>All messages</b> tab is the unfiltered truth.';
      }
      return `AI-classified as <b>${esc(CATS[key] || key)}</b>. Re-run the AI on any thread if the label looks wrong; All messages always keeps the raw text.`;
    };

    function renderTabs(data) {
      const tabs = [
        { key: 'ai', label: 'Prioritised', count: data.counts.ai },
        ...data.categories.map((c) => ({ key: c.key, label: CATS[c.key] || c.key, count: c.count })),
        { key: 'all', label: 'All messages', count: data.counts.all },
      ];
      tabsEl.innerHTML = tabs
        .map(
          (t) => `<button class="rp-tab ${view === t.key ? 'is-on' : ''}" type="button" role="tab"
            data-view="${t.key}" aria-selected="${view === t.key}">
            ${esc(t.label)} <span class="rp-count">${t.count}</span>
          </button>`
        )
        .join('');
    }

    tabsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.rp-tab[data-view]');
      if (!btn) return;
      view = btn.dataset.view;
      selected = null;
      detail.innerHTML = '<p class="muted">Pick a report to read the thread.</p>';
      loadDesk();
    });

    document.getElementById('rp-desk-refresh').addEventListener('click', loadDesk);

    async function loadDesk() {
      clearTimeout(poll);
      try {
        const data = await API.get(`/reports/desk?view=${encodeURIComponent(view)}`);
        lastCounts = data.counts;
        renderTabs(data);
        note.innerHTML = noteFor(data.view);
        head.textContent =
          data.view === 'ai' ? 'Prioritised queue' : data.view === 'all' ? 'All messages' : CATS[data.view] || 'Queue';
        stat('rp-stat-open', data.counts.open);
        stat('rp-stat-critical', data.counts.critical);
        stat('rp-stat-all', data.counts.all);
        stat('rp-stat-ai', data.counts.ai);

        if (!data.items.length) {
          list.innerHTML =
            data.view === 'ai'
              ? '<p class="muted">Nothing prioritised yet. Check <b>All messages</b> — the AI may still be reading, or it may have missed something.</p>'
              : data.view === 'unclear'
                ? '<p class="muted">No random or unclear messages right now.</p>'
                : data.view === 'all'
                  ? '<p class="muted">No reports yet.</p>'
                  : `<p class="muted">Nothing classified as ${esc(CATS[data.view] || data.view)} yet.</p>`;
        } else {
          list.innerHTML = data.items
            .map(
              (r) => `<button type="button" class="rp-item ${selected === r.id ? 'is-on' : ''}" data-id="${r.id}">
                <div class="rp-item-top"><h3>${esc(r.title)}</h3>${sevChip(r)}</div>
                <div class="rp-item-meta">${statusChip(r)} ${aiChip(r)} <span>${CATS[r.category] || 'Other'}</span></div>
                <p class="rp-item-sum">${esc((r.ai_summary || r.body).slice(0, 170))}${(r.ai_summary || r.body).length > 170 ? '…' : ''}</p>
                <div class="rp-item-foot">
                  <span>${esc(r.author_name)} · ${esc(r.author_role)}${r.author_member_no ? ' · ' + esc(r.author_member_no) : ''}</span>
                  <span>${when(r.created_at)} · ${r.reply_count} ${r.reply_count === 1 ? 'reply' : 'replies'}</span>
                </div>
              </button>`
            )
            .join('');
        }

        if (selected && !data.items.some((r) => r.id === selected)) selected = null;
        if (data.counts.pending > 0) poll = setTimeout(loadDesk, 3000);
      } catch (err) {
        list.innerHTML = `<p class="muted">${esc(err.message)}</p>`;
      }
    }

    list.addEventListener('click', (e) => {
      const item = e.target.closest('.rp-item[data-id]');
      if (!item) return;
      selected = Number(item.dataset.id);
      [...list.querySelectorAll('.rp-item')].forEach((el) => el.classList.toggle('is-on', Number(el.dataset.id) === selected));
      openThread(selected);
    });

    async function openThread(id) {
      detail.innerHTML = '<p class="muted">Opening…</p>';
      try {
        const r = await API.get(`/reports/${id}`);
        detail.innerHTML = `
          <h2>${esc(r.title)}</h2>
          <div class="rp-thread-meta">
            ${sevChip(r)} ${statusChip(r)} ${aiChip(r)}
            <span>${CATS[r.category] || 'Other'} · ${esc(r.author_name)} · ${esc(r.author_role)}${r.author_member_no ? ' · ' + esc(r.author_member_no) : ''} · ${when(r.created_at)}</span>
          </div>
          <p class="rp-thread-body">${esc(r.body)}</p>
          ${aiBox(r)}
          <h3>Conversation</h3>
          ${bubbles(r, me.id)}
          <form class="rp-reply" id="rp-desk-reply">
            <textarea name="body" rows="3" maxlength="3000" placeholder="Reply to ${esc(r.author_name)}…" aria-label="Reply"></textarea>
            <div class="rp-reply-actions">
              <button class="btn btn-primary btn-sm" type="submit">Send reply</button>
              <select id="rp-status" aria-label="Report status">
                ${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${r.status === k ? 'selected' : ''}>${v}</option>`).join('')}
              </select>
              <button class="btn btn-ghost btn-sm" type="button" id="rp-retriage">Re-run AI</button>
            </div>
          </form>`;

        const replyForm = document.getElementById('rp-desk-reply');
        replyForm.addEventListener('submit', async (e) => {
          e.preventDefault();
          const text = replyForm.querySelector('textarea').value.trim();
          if (text.length < 2) return;
          const btn = replyForm.querySelector('button[type="submit"]');
          btn.disabled = true;
          btn.textContent = 'Sending…';
          try {
            await API.post(`/reports/${id}/reply`, { body: text });
            API.toast('Reply sent', 'ok');
            await openThread(id);
            await loadDesk();
          } catch (err) {
            API.toast(err.message, 'err');
            btn.disabled = false;
            btn.textContent = 'Send reply';
          }
        });

        document.getElementById('rp-status').addEventListener('change', async (e) => {
          try {
            await API.post(`/reports/${id}/status`, { status: e.target.value });
            API.toast('Status updated', 'ok');
            await openThread(id);
            await loadDesk();
          } catch (err) {
            API.toast(err.message, 'err');
          }
        });

        document.getElementById('rp-retriage').addEventListener('click', async (e) => {
          const btn = e.currentTarget;
          btn.disabled = true;
          btn.textContent = 'Re-reading…';
          detail.querySelector('.rp-ai-box')?.remove();
          try {
            await API.post(`/reports/desk/${id}/triage`);
            API.toast('AI triage refreshed', 'ok');
            await openThread(id);
            await loadDesk();
          } catch (err) {
            API.toast(err.message, 'err');
            btn.disabled = false;
            btn.textContent = 'Re-run AI';
          }
        });

        if (r.ai_status === 'pending') {
          clearTimeout(poll);
          poll = setTimeout(() => openThread(id), 3000);
        }
      } catch (err) {
        detail.innerHTML = `<p class="muted">${esc(err.message)}</p>`;
      }
    }

    loadDesk();
  }

  if (isDesk) initDesk();
  else initWriter();
})();
