// teacher zone page script: photos in, a course for the group out.
(async () => {
  const me = API.requireLogin();
  if (!['teacher', 'admin'].includes(me.role)) location.href = 'dashboard.html';

  const groupSel = document.getElementById('tz-group');
  const fileInput = document.getElementById('tz-images');
  const analyzeBtn = document.getElementById('tz-analyze');
  const previews = document.getElementById('tz-previews');
  const work = document.getElementById('tz-work');
  const goBtn = document.getElementById('tz-go');

  const plusWeek = () => new Date(Date.now() + 7 * 864e5 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

  const TYPE_LABELS = {
    short: 'Short answer',
    true_false: 'True or false',
    multiple_choice: 'Multiple choice',
    complete: 'Complete it',
  };

  // 1. the groups this teacher was granted
  let myGroups = [];
  try { myGroups = await API.get('/groups'); } catch (err) { API.toast(err.message, 'err'); }
  groupSel.innerHTML = myGroups
    .map((g) => `<option value="${g.id}">${g.name}</option>`)
    .join('');
  if (!myGroups.length) API.toast('No groups assigned to you yet — ask the admin to grant access', 'err');

  // 2. photos
  let files = [];
  fileInput.addEventListener('change', () => {
    files = [...fileInput.files];
    previews.innerHTML = files
      .map((f) => `<img src="${URL.createObjectURL(f)}" alt="" style="width:74px;height:74px;object-fit:cover;border-radius:10px;border:1px solid var(--border)" />`)
      .join('');
    analyzeBtn.disabled = !files.length || !myGroups.length;
  });

  const fileToDataUrl = (f) =>
    new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(f);
    });

  let material = null;
  const slots = new Map(); // question id → 'homework' | 'test' | 'off'

  analyzeBtn.addEventListener('click', async () => {
    analyzeBtn.disabled = true;
    API.toast('Reading your photos…', 'info');
    try {
      const images = await Promise.all(files.map(fileToDataUrl));
      const r = await API.post('/ai/materials/analyze', { group_id: Number(groupSel.value), images });
      material = r.materialId;
      API.toast('Drafts ready — review below', 'gold');
      work.hidden = false;
      await loadWork();
      work.scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      API.toast(err.message, 'err');
    }
    analyzeBtn.disabled = false;
  });

  // 3. review drafts
  async function loadWork() {
    if (!material) return;
    const m = await API.get(`/ai/materials/${material}`);
    let topics = [];
    try { topics = (JSON.parse(m.extracted || '{}').keyTopics || []).slice(0, 8); } catch { /* ignore */ }

    document.getElementById('tz-summary').innerHTML = `
      <div class="review-card"><strong>Summary of the material</strong><p style="white-space:pre-wrap">${m.summary || '-'}</p></div>
      ${topics.length ? `<div class="review-actions">${topics.map((t) => `<span class="tag">${t}</span>`).join('')}</div>` : ''}`;

    document.getElementById('tz-questions').innerHTML = m.questions
      .map(
        (q) => `<div class="review-card q-row">
        <div>
          <div class="q-prompt">${q.prompt}</div>
          <div class="q-key">type: <code>${TYPE_LABELS[q.type] || TYPE_LABELS.short}</code> · answer key: <code>${q.answer}</code> · ${q.points} pt
            ${Array.isArray(q.options) && q.options.length ? `<div class="muted">options: ${q.options.join(' · ')}</div>` : ''}
            ${q.status === 'published' ? ' · <span class="badge-pass">published</span>' : ''}</div>
        </div>
        ${q.status === 'published'
          ? `<a class="btn btn-ghost btn-sm" href="/course.html#m=${m.id}">open course</a>`
          : `<select data-qid="${q.id}" data-qkey="${q.answer}">
              <option value="homework">homework</option>
              <option value="test">test</option>
              <option value="off">left out</option>
            </select>`}
      </div>`
      )
      .join('');

    // defaults: the first 5 pending questions build the exam, the next 15 the homework
    document.querySelectorAll('#tz-questions select[data-qid]').forEach((sel, i) => {
      const key = Number(sel.dataset.qid);
      if (!slots.has(key)) slots.set(key, i < 5 ? 'test' : 'homework');
      sel.value = slots.get(key);
      sel.addEventListener('change', () => {
        slots.set(key, sel.value);
        syncPanel();
      });
    });
    syncPanel();

    document.getElementById('tz-docs').innerHTML = (m.docs || [])
      .map((d) => `<a class="btn btn-ghost btn-sm" href="${API.authedUrl(`/api/ai/docs/${d.id}/download`)}" target="_blank">Download PDF</a>`)
      .join('');
  }

  function pick(def) {
    const chosen = [];
    document.querySelectorAll('#tz-questions select[data-qid]').forEach((sel) => {
      if (sel.value === def) {
        chosen.push({
          id: Number(sel.dataset.qid),
          prompt: sel.closest('.q-row').querySelector('.q-prompt').textContent,
          answer: sel.dataset.qkey,
          points: 1,
        });
      }
    });
    return chosen;
  }

  function syncPanel() {
    const hw = pick('homework');
    const test = pick('test');
    const title = document.getElementById('tz-title');
    const groupName = groupSel.selectedOptions[0]?.textContent || 'this group';
    if (!title.value) title.value = `${groupName} — new course`;
    const hwOk = hw.length === 15;
    const exOk = test.length === 5;
    goBtn.disabled = !(hwOk && exOk);
    goBtn.textContent =
      !(hwOk && exOk)
        ? `Publish course — homework ${hw.length}/15 · exam ${test.length}/5`
        : `Publish course — 15 homework · 5 exam questions`;
  }

  // 4. publish the whole course in one shot
  goBtn.addEventListener('click', async () => {
    if (!material) return;
    const hwIds = pick('homework').map((q) => q.id);
    const examIds = pick('test').map((q) => q.id);
    goBtn.disabled = true;
    API.toast('Publishing the course…', 'info');
    try {
      const r = await API.post(`/ai/materials/${material}/publish-course`, {
        title: document.getElementById('tz-title').value.trim(),
        reward_points: Number(document.getElementById('tz-reward').value) || 2,
        homework_due_at: document.getElementById('tz-due').value ? new Date(document.getElementById('tz-due').value).toISOString() : null,
        homework_question_ids: hwIds,
        exam_question_ids: examIds,
      });
      API.toast('Course published — homework, exam and PDF are live', 'gold');
      goBtn.textContent = 'Published — open the course';
      const link = document.createElement('a');
      link.href = '/course.html#m=' + material;
      link.className = 'btn btn-ghost btn-sm';
      link.style.marginLeft = '.6rem';
      link.textContent = 'Open the course';
      goBtn.after(link);
      if (r.pdf?.download) {
        const pdfLink = document.createElement('a');
        pdfLink.href = API.authedUrl(r.pdf.download);
        pdfLink.target = '_blank';
        pdfLink.rel = 'noopener';
        pdfLink.className = 'btn btn-ghost btn-sm';
        pdfLink.style.marginLeft = '.6rem';
        pdfLink.textContent = 'Open the new PDF';
        goBtn.after(pdfLink);
      }
      await loadWork();
    } catch (err) {
      API.toast(err.message, 'err');
      goBtn.disabled = false;
    }
  });

  // default due date when the panel shows
  document.getElementById('tz-due').value = plusWeek();

  // 5. PDF explainer (manual regen)
  document.getElementById('tz-pdf').addEventListener('click', async () => {
    const btn = document.getElementById('tz-pdf');
    if (!material) return API.toast('Run a photo analysis first', 'err');
    btn.disabled = true;
    API.toast('Writing the explainer PDF…', 'info');
    try {
      const r = await API.post(`/ai/materials/${material}/pdf`);
      API.toast('PDF ready!', 'gold');
      window.open(API.authedUrl(r.download), '_blank');
      await loadWork();
    } catch (err) {
      API.toast(err.message, 'err');
    }
    btn.disabled = false;
  });
})();
