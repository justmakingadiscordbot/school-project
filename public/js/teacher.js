// teacher zone page script: photos in, a course for the group out.
// Drafts can be edited, questions added by hand, and the summary reshaped before publishing.
(async () => {
  const me = API.requireLogin();
  if (!['teacher', 'admin'].includes(me.role)) location.href = 'dashboard.html';

  const subjectSel = document.getElementById('tz-subject');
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
    diagram: 'Diagram / geometry',
    equation: 'Math equation',
  };
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

  // 1. the subjects assigned to this teacher
  let mySubjects = [];
  try { mySubjects = await API.get('/subjects'); } catch (err) { API.toast(err.message, 'err'); }
  subjectSel.innerHTML = mySubjects
    .map((s) => `<option value="${s.id}">${esc(s.name)}</option>`)
    .join('');
  if (!mySubjects.length) API.toast('No subjects assigned to you yet — ask the admin to assign one', 'err');

  // 2. photos — inside the Android app the native bridge picks them (the WebView
  // file chooser is unreliable on some devices); in browsers the input works as-is
  let files = [];
  const IS_APP = !!(window.AndroidPortal && window.AndroidPortal.pickPhotos);
  const refreshPreviews = () => {
    previews.innerHTML = files
      .map((f) => `<img src="${URL.createObjectURL(f)}" alt="" style="width:74px;height:74px;object-fit:cover;border-radius:10px;border:1px solid var(--border)" />`)
      .join('');
    analyzeBtn.disabled = !files.length || !mySubjects.length;
  };
  fileInput.addEventListener('change', () => {
    files = [...fileInput.files];
    refreshPreviews();
  });
  if (IS_APP) {
    // the bridge returns data URLs — convert them into File objects for the same pipeline
    window.__portalPhotosReceived = (arr) => {
      files = (arr || []).slice(0, 8).map((p) => new File(
        [new Uint8Array(atob(p.dataUrl.split(',')[1]).split('').map((c) => c.charCodeAt(0)))],
        p.name || 'photo.jpg', { type: p.mime || 'image/jpeg' }
      ));
      refreshPreviews();
      if (!files.length) API.toast('No photos selected', 'info');
    };
    document.getElementById('tz-add-photos').addEventListener('click', (e) => {
      e.preventDefault();
      window.AndroidPortal.pickPhotos(8);
    });
  }

  const fileToDataUrl = (f) =>
    new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(f);
    });

  let material = null;
  const slots = new Map(); // question id → 'homework' | 'test' | 'off'
  let editingId = null; // question currently open in the inline editor

  analyzeBtn.addEventListener('click', async () => {
    analyzeBtn.disabled = true;
    // progress UI: staged bar while the AI reads the photos and writes drafts
    const progressBox = document.getElementById('tz-progress');
    const bar = document.getElementById('tz-progress-bar');
    const num = document.getElementById('tz-progress-num');
    const label = document.getElementById('tz-progress-label');
    progressBox.hidden = false;
    let pct = 0;
    let stage = 0;
    const stages = [
      [8, 'Uploading your photos…'],
      [22, 'AI is reading your photos…'],
      [45, 'Understanding the material…'],
      [68, 'Writing 20 draft questions…'],
      [88, 'Almost there — checking the drafts…'],
    ];
    const tick = setInterval(() => {
      pct = Math.min(95, pct + 2 + Math.random() * 3);
      bar.style.width = pct + '%';
      num.textContent = Math.round(pct) + '%';
      if (stage < stages.length && pct >= stages[stage][0]) label.textContent = stages[stage++][1];
    }, 350);
    try {
      const images = await Promise.all(files.map(fileToDataUrl));
      const r = await API.post('/ai/materials/analyze', { subject_id: Number(subjectSel.value), images });
      clearInterval(tick);
      bar.style.width = '100%';
      num.textContent = '100%';
      label.textContent = 'Done — drafts are ready below.';
      material = r.materialId;
      editingId = null;
      API.toast('Drafts ready — review below', 'gold');
      work.hidden = false;
      await loadWork();
      work.scrollIntoView({ behavior: 'smooth' });
      setTimeout(() => { progressBox.hidden = true; }, 1500);
    } catch (err) {
      clearInterval(tick);
      progressBox.hidden = true;
      API.toast(err.message, 'err');
    }
    analyzeBtn.disabled = false;
  });

  // 3. review drafts: editable summary, editable questions, add-your-own form
  async function loadWork() {
    if (!material) return;
    const m = await API.get(`/ai/materials/${material}`);
    let topics = [];
    try { topics = (JSON.parse(m.extracted || '{}').keyTopics || []).slice(0, 8); } catch { /* ignore */ }

    document.getElementById('tz-summary').innerHTML = `
      <div class="review-card">
        <strong>Summary of the material</strong>
        <textarea id="tz-summary-text" rows="5" style="margin-top:.4rem">${esc(m.summary || '')}</textarea>
        <div class="review-actions" style="margin-top:.45rem">
          <button class="btn btn-ghost btn-sm" id="tz-summary-save">Save summary</button>
          <span class="muted" style="font-size:.8rem">Feeds the course Explanation panel students read.</span>
        </div>
        ${topics.length ? `<div class="review-actions" style="margin-top:.5rem">${topics.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : ''}
      </div>`;

    document.getElementById('tz-questions').innerHTML = m.questions
      .map((q) => (editingId === q.id ? questionEditor(q) : questionRow(m, q)))
      .join('') || '<p class="muted">No questions yet — add some below.</p>';

    wireSummary();
    wireQuestionRows();
    wireEditor();
    syncPanel();

    document.getElementById('tz-docs').innerHTML = (m.docs || [])
      .map((d) => `<a class="btn btn-ghost btn-sm" href="${API.authedUrl(`/api/ai/docs/${d.id}/download`)}" target="_blank">Download PDF</a>`)
      .join('');
  }

  function questionRow(m, q) {
    const published = q.status === 'published';
    return `<div class="review-card q-row" data-qid="${q.id}">
      <div>
        <div class="q-prompt">${esc(q.prompt)}</div>
        <div class="q-key">type: <code>${TYPE_LABELS[q.type] || TYPE_LABELS.short}</code> · answer key: <code>${esc(q.answer)}</code> · ${q.points} pt
          ${Array.isArray(q.options) && q.options.length ? `<div class="muted">options: ${esc(q.options.join(' · '))}</div>` : ''}
          ${published ? ' · <span class="badge-pass">published</span>' : ''}</div>
      </div>
      <div class="review-actions" style="flex-direction:column;align-items:stretch">
        ${published
          ? `<a class="btn btn-ghost btn-sm" href="/course.html#m=${m.id}">open course</a>`
          : `<select data-qid="${q.id}" data-qkey="${esc(q.answer)}">
              <option value="homework">homework</option>
              <option value="test">test</option>
              <option value="off">left out</option>
            </select>
            <button class="btn btn-ghost btn-sm" data-edit="${q.id}">Edit</button>`}
      </div>
    </div>`;
  }

  function questionEditor(q) {
    const isMc = q.type === 'multiple_choice';
    const isDiag = q.type === 'diagram';
    let diagramText = '';
    if (q.diagram) {
      try { diagramText = JSON.stringify(typeof q.diagram === 'string' ? JSON.parse(q.diagram) : q.diagram, null, 1); } catch { diagramText = String(q.diagram); }
    }
    return `<div class="review-card" data-editing="${q.id}">
      <div class="review-actions">
        <label style="flex:0 0 10rem">Type
          <select id="ed-type">
            ${Object.entries(TYPE_LABELS).map(([v, l]) => `<option value="${v}" ${q.type === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
        </label>
        <label style="flex:0 0 5rem">Points
          <input type="number" id="ed-points" min="1" value="${q.points || 1}" />
        </label>
      </div>
      <label style="margin-top:.5rem">Question
        <textarea id="ed-prompt" rows="2">${esc(q.prompt)}</textarea>
      </label>
      <label style="margin-top:.5rem">Answer key <span class="muted">(use | for accepted alternatives)</span>
        <input type="text" id="ed-answer" value="${esc(q.answer)}" />
      </label>
      <label id="ed-options-wrap" style="margin-top:.5rem;${isMc ? '' : 'display:none'}">Options <span class="muted">(comma separated — the key must be one of them)</span>
        <input type="text" id="ed-options" value="${esc((q.options || []).join(', '))}" />
      </label>
      <label id="ed-diagram-wrap" style="margin-top:.5rem;${isDiag ? '' : 'display:none'}">Diagram spec <span class="muted">(declare measurements — the engine draws the shape exactly: true angles, sides to scale)</span>
        <textarea id="ed-diagram" rows="5" style="font-family:monospace;font-size:.8rem">${esc(diagramText)}</textarea>
      </label>
      <div class="review-actions" style="margin-top:.6rem">
        <button class="btn btn-primary btn-sm" id="ed-save">Save question</button>
        <button class="btn btn-ghost btn-sm" id="ed-cancel">Cancel</button>
      </div>
    </div>`;
  }

  function wireSummary() {
    const save = document.getElementById('tz-summary-save');
    if (!save) return;
    save.addEventListener('click', async () => {
      save.disabled = true;
      try {
        await API.patch(`/ai/materials/${material}`, { summary: document.getElementById('tz-summary-text').value });
        API.toast('Summary saved', 'ok');
      } catch (err) {
        API.toast(err.message, 'err');
      }
      save.disabled = false;
    });
  }

  function wireQuestionRows() {
    // slot pickers (defaults: first 10 → exam, next 15 → homework)
    document.querySelectorAll('#tz-questions select[data-qid]').forEach((sel, i) => {
      const key = Number(sel.dataset.qid);
      if (!slots.has(key)) slots.set(key, i < 10 ? 'test' : 'homework');
      sel.value = slots.get(key);
      sel.addEventListener('change', () => {
        slots.set(key, sel.value);
        syncPanel();
      });
    });
    // edit buttons
    document.querySelectorAll('#tz-questions [data-edit]').forEach((btn) =>
      btn.addEventListener('click', () => {
        editingId = Number(btn.dataset.edit);
        loadWork();
      })
    );
  }

  function wireEditor() {
    const wrap = document.getElementById('ed-type');
    if (!wrap) return;
    wrap.addEventListener('change', () => {
      document.getElementById('ed-options-wrap').style.display = wrap.value === 'multiple_choice' ? '' : 'none';
      document.getElementById('ed-diagram-wrap').style.display = wrap.value === 'diagram' ? '' : 'none';
    });
    document.getElementById('ed-cancel').addEventListener('click', () => {
      editingId = null;
      loadWork();
    });
    document.getElementById('ed-save').addEventListener('click', async () => {
      const body = {
        prompt: document.getElementById('ed-prompt').value,
        answer: document.getElementById('ed-answer').value,
        type: document.getElementById('ed-type').value,
        points: Number(document.getElementById('ed-points').value) || 1,
      };
      if (body.type === 'multiple_choice') {
        body.options = document.getElementById('ed-options').value.split(',').map((o) => o.trim()).filter(Boolean);
      }
      if (body.type === 'diagram') {
        const raw = document.getElementById('ed-diagram').value.trim();
        if (raw) {
          try { body.diagram = JSON.stringify(JSON.parse(raw)); } catch {
            return API.toast('The diagram JSON is not valid', 'err');
          }
        }
      }
      try {
        await API.patch(`/ai/questions/${editingId}`, body);
        API.toast('Question updated', 'ok');
        editingId = null;
        await loadWork();
      } catch (err) {
        API.toast(err.message, 'err');
      }
    });
  }

  // add-your-own question form
  document.getElementById('aq-type').addEventListener('change', () => {
    const t = document.getElementById('aq-type').value;
    document.getElementById('aq-options-wrap').style.display = t === 'multiple_choice' ? '' : 'none';
    document.getElementById('aq-diagram-wrap').style.display = t === 'diagram' ? '' : 'none';
  });
  document.getElementById('aq-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = {
      prompt: document.getElementById('aq-prompt').value,
      answer: document.getElementById('aq-answer').value,
      type: document.getElementById('aq-type').value,
      points: Number(document.getElementById('aq-points').value) || 1,
    };
    if (body.type === 'multiple_choice') {
      body.options = document.getElementById('aq-options').value.split(',').map((o) => o.trim()).filter(Boolean);
    }
    if (body.type === 'diagram') {
      const raw = document.getElementById('aq-diagram').value.trim();
      if (raw) {
        try { body.diagram = JSON.stringify(JSON.parse(raw)); } catch {
          return API.toast('The diagram JSON is not valid', 'err');
        }
      }
    }
    try {
      await API.post(`/ai/materials/${material}/questions`, body);
      API.toast('Question added to the drafts', 'ok');
      e.target.reset();
      await loadWork();
    } catch (err) {
      API.toast(err.message, 'err');
    }
  });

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
    const subjectName = subjectSel.selectedOptions[0]?.textContent || 'this subject';
    if (!title.value) title.value = `${subjectName} — new lesson`;
    const hwOk = hw.length === 15;
    const exOk = test.length === 10;
    goBtn.disabled = !(hwOk && exOk);
    goBtn.textContent =
      !(hwOk && exOk)
        ? `Publish course — homework ${hw.length}/15 · exam ${test.length}/10`
        : `Publish course — 15 homework · 10 exam questions`;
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
