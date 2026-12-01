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
  const pdfFileInput = document.getElementById('tz-pdf-file');
  const pdfName = document.getElementById('tz-pdf-name');
  const pdfAnalyzeBtn = document.getElementById('tz-pdf-analyze');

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
  let pdfFile = null;
  const IS_APP = !!(window.AndroidPortal && window.AndroidPortal.pickPhotos);
  let previewRun = 0;
  const refreshPreviews = async () => {
    const run = ++previewRun;
    previews.innerHTML = '';
    analyzeBtn.disabled = true;
    for (const file of files) {
      // tiny thumbnails — never decode eight full-resolution phone photos at once
      const img = document.createElement('img');
      img.alt = '';
      img.style.cssText = 'width:74px;height:74px;object-fit:cover;border-radius:10px;border:1px solid var(--border)';
      previews.appendChild(img);
      try { img.src = await API.imageToDataUrl(file, 160); } catch { /* preview only */ }
      if (run !== previewRun) return;
    }
    analyzeBtn.disabled = !files.length || !mySubjects.length;
  };
  fileInput.addEventListener('change', () => {
    files = [...fileInput.files];
    refreshPreviews();
  });

  // a whole PDF book (up to 5,000 pages) can replace the photo flow
  pdfFileInput.addEventListener('change', () => {
    pdfFile = pdfFileInput.files[0] || null;
    if (!pdfFile) {
      pdfName.textContent = 'No PDF chosen';
    } else {
      const mb = pdfFile.size / (1024 * 1024);
      pdfName.textContent = `${pdfFile.name} · ${mb.toFixed(1)} MB`;
      if (mb > 60) {
        pdfFile = null;
        pdfName.textContent = 'That PDF is over 60 MB — upload just the lesson\'s pages instead';
        API.toast('PDF is over 60 MB — upload just the lesson\'s pages instead', 'err');
      }
    }
    pdfAnalyzeBtn.disabled = !pdfFile || !mySubjects.length;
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

  let material = null;
  const slots = new Map(); // question id → 'homework' | 'test' | 'off'
  let editingId = null; // question currently open in the inline editor

  // Smooth, honest progress: time-based, never random, never backwards, never
  // negative — the bar eases towards 95% and snaps to 100% when the answer lands.
  function startProgress({ box, bar, num, label, stages }) {
    box.hidden = false;
    const started = Date.now();
    let shown = -1;
    let stage = 0;
    let holdUntil = 0;
    const paint = (value) => {
      const pct = Math.max(0, Math.min(95, Math.round(value)));
      if (!Number.isFinite(pct) || pct === shown) return;
      shown = pct;
      bar.style.width = pct + '%';
      // the visible percentage comes from this attribute via CSS (::after), so
      // no other script can ever flash a wrong number into the readout
      num.setAttribute('data-pct', pct + '%');
    };
    paint(0);
    const tick = setInterval(() => {
      const seconds = (Date.now() - started) / 1000;
      const pct = 95 * (1 - Math.exp(-seconds / 13)); // quick start, calm crawl
      paint(pct);
      if (Date.now() < holdUntil) return; // a manual stage message is showing
      while (stage < stages.length && pct >= stages[stage][0]) {
        label.textContent = stages[stage][1];
        stage += 1;
      }
    }, 250);
    return {
      // show our own message for a moment (photo prep, upload size, …)
      stage(message, holdMs = 2500) {
        label.textContent = message;
        holdUntil = Date.now() + holdMs;
      },
      done(message) {
        clearInterval(tick);
        box.hidden = false;
        bar.style.background = 'var(--accent)';
        bar.style.width = '100%';
        num.setAttribute('data-pct', '100%');
        label.textContent = message;
        setTimeout(() => { box.hidden = true; }, 2600);
      },
      // the run ended but the pack is NOT complete — say so plainly instead of
      // showing a green 100% over a disabled publish button
      warn(message, tag) {
        clearInterval(tick);
        box.hidden = false;
        bar.style.background = 'var(--danger, #c0392b)';
        bar.style.width = '100%';
        num.setAttribute('data-pct', tag || '!');
        label.textContent = message;
      },
      stop() {
        clearInterval(tick);
        box.hidden = true;
      },
    };
  }

  // 30 drafts is what a publish needs (10 exam + 15 homework + 5 spare). Only
  // claim success when the pack is really complete.
  function reportDrafts(progress, questions) {
    const count = Array.isArray(questions) ? questions.length : 0;
    if (count >= 30) {
      progress.done('All 30 drafts are ready — review and publish below.');
      API.toast('30 drafts ready — review below', 'gold');
      return true;
    }
    progress.warn(
      `Only ${count} of 30 drafts came back. Run it once more — publish stays locked until all 30 exist.`,
      `${count}/30`
    );
    API.toast(`Only ${count} of 30 drafts — run it once more`, 'err');
    return false;
  }

  analyzeBtn.addEventListener('click', async () => {
    analyzeBtn.disabled = true;
    const progress = startProgress({
      box: document.getElementById('tz-progress'),
      bar: document.getElementById('tz-progress-bar'),
      num: document.getElementById('tz-progress-num'),
      label: document.getElementById('tz-progress-label'),
      stages: [
        [10, 'Uploading your photos…'],
        [28, 'AI is reading your photos…'],
        [46, 'Understanding the material…'],
        [64, 'Writing 30 draft questions…'],
        [84, 'Almost there — checking the drafts…'],
      ],
    });
    try {
      // Compress on the device, ONE photo at a time. Full-resolution phone
      // photos used to arrive as a 40-60 MB upload that froze the PC and the
      // server; 1400 px JPEG brings the whole set down to a couple of MB.
      const images = [];
      for (let i = 0; i < files.length; i++) {
        progress.stage(`Preparing photo ${i + 1} of ${files.length}…`);
        try {
          images.push(await API.imageToDataUrl(files[i], 1400));
        } catch {
          throw new Error(`Photo ${i + 1} could not be read — use a JPEG or PNG photo`);
        }
      }
      const mb = images.reduce((n, src) => n + src.length, 0) / (1024 * 1024);
      if (mb > 12) throw new Error(`Those photos are ${mb.toFixed(0)} MB together — remove a photo or take smaller ones`);
      progress.stage(`Uploading ${images.length} photo${images.length === 1 ? '' : 's'} (${mb.toFixed(1)} MB)…`);
      const r = await API.post('/ai/materials/analyze', { subject_id: Number(subjectSel.value), images });
      material = r.materialId;
      editingId = null;
      work.hidden = false;
      await loadWork();
      // finish only once the review panel is actually on screen
      reportDrafts(progress, r.questions);
      work.scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      progress.stop();
      API.toast(err.message, 'err');
    }
    analyzeBtn.disabled = false;
  });

  // PDF book → one named lesson. The server extracts only the requested pages,
  // writes a full bilingual summary, and records what the AI built.
  pdfAnalyzeBtn.addEventListener('click', async () => {
    if (!pdfFile) return API.toast('Choose a PDF first', 'err');
    if (!subjectSel.value) return API.toast('Ask the admin to assign you a subject first', 'err');
    const unit = document.getElementById('tz-pdf-unit').value.trim();
    const lesson = document.getElementById('tz-pdf-lesson').value.trim();
    const fromRaw = document.getElementById('tz-pdf-from').value.trim();
    const toRaw = document.getElementById('tz-pdf-to').value.trim();
    if (!unit && !lesson && !fromRaw) {
      return API.toast('Tell the AI which lesson — unit/lesson or a page range', 'err');
    }
    if (fromRaw && toRaw && Number(toRaw) < Number(fromRaw)) {
      return API.toast('The page range is backwards — check from/to', 'err');
    }

    pdfAnalyzeBtn.disabled = true;
    const progress = startProgress({
      box: document.getElementById('tz-pdf-progress'),
      bar: document.getElementById('tz-pdf-progress-bar'),
      num: document.getElementById('tz-pdf-progress-num'),
      label: document.getElementById('tz-pdf-progress-label'),
      stages: [
        [8, 'Uploading the PDF…'],
        [20, 'Opening the book…'],
        [34, 'Reading only the pages you named…'],
        [52, 'Writing the full summary…'],
        [70, 'Writing the Arabic summary…'],
        [86, 'Drafting 30 questions…'],
      ],
    });

    try {
      progress.stage(`Uploading ${pdfFile.name} (${(pdfFile.size / (1024 * 1024)).toFixed(1)} MB)…`);
      // raw bytes, not base64 — a big book no longer becomes a giant string in
      // the browser tab (that was what froze the PC and crashed the page)
      const r = await API.upload('/ai/materials/analyze-pdf', pdfFile, {
        subject_id: Number(subjectSel.value),
        unit,
        lesson,
        page_from: fromRaw ? Number(fromRaw) : '',
        page_to: toRaw ? Number(toRaw) : '',
        instructions: document.getElementById('tz-pdf-notes').value.trim(),
      });
      material = r.materialId;
      editingId = null;
      work.hidden = false;
      await loadWork();
      reportDrafts(progress, r.questions);
      work.scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      progress.stop();
      API.toast(err.message, 'err');
    }
    pdfAnalyzeBtn.disabled = false;
  });

  // 3. review drafts: editable summary, editable questions, add-your-own form
  async function loadWork() {
    if (!material) return;
    const m = await API.get(`/ai/materials/${material}`);
    let topics = [];
    try { topics = (JSON.parse(m.extracted || '{}').keyTopics || []).slice(0, 8); } catch { /* ignore */ }

    const sourceLabel = m.source_kind === 'pdf'
      ? `PDF · ${esc(m.lesson_scope || 'selected lesson')} · pages ${esc(m.source_pages || '—')}${m.page_count ? ` of ${Number(m.page_count).toLocaleString()}` : ''}`
      : 'Built from photos';
    document.getElementById('tz-summary').innerHTML = `
      <div class="review-card">
        <div class="review-actions" style="justify-content:space-between;align-items:baseline;gap:.6rem">
          <strong>Lesson summary</strong>
          <span class="muted" style="font-size:.76rem">${sourceLabel}</span>
        </div>
        ${m.ai_description ? `<p class="ai-note"><b>What the AI built:</b> ${esc(m.ai_description)}</p>` : ''}
        <label style="margin-top:.5rem">English summary
          <textarea id="tz-summary-text" rows="7" style="margin-top:.35rem">${esc(m.summary || '')}</textarea>
        </label>
        <label style="margin-top:.5rem">Arabic summary <span class="muted">(العربية)</span>
          <textarea id="tz-summary-ar" rows="5" dir="rtl" style="margin-top:.35rem">${esc(m.summary_ar || '')}</textarea>
        </label>
        <div class="review-actions" style="margin-top:.5rem">
          <button class="btn btn-ghost btn-sm" id="tz-summary-save">Save changes</button>
          <span class="muted" style="font-size:.8rem">Feeds the course Explanation panel students read.</span>
        </div>
        <div class="review-card" style="margin-top:.7rem;background:var(--surface-2)">
          <strong style="font-size:.9rem">Change the summary with AI</strong>
          <div class="review-actions" style="margin-top:.45rem;align-items:flex-end">
            <label style="flex:1 1 12rem;margin-bottom:0">Instruction
              <input id="tz-summary-ai-input" placeholder="e.g. Make it simpler and add a worked example" style="margin-top:.25rem" />
            </label>
            <label style="flex:0 0 7rem;margin-bottom:0">Language
              <select id="tz-summary-ai-lang" style="margin-top:.25rem">
                <option value="en">English</option>
                <option value="ar">العربية</option>
              </select>
            </label>
            <button class="btn btn-primary btn-sm" id="tz-summary-ai-go">Rewrite</button>
          </div>
          <p class="muted" style="font-size:.78rem;margin-top:.35rem">The AI rewrites only the summary. You can still edit every word by hand above and save.</p>
        </div>
        ${topics.length ? `<div class="review-actions" style="margin-top:.5rem">${topics.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : ''}
      </div>`;

    const titleInput = document.getElementById('tz-title');
    if (m.title && !titleInput.value) titleInput.value = m.title;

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
    if (save) {
      save.addEventListener('click', async () => {
        save.disabled = true;
        try {
          await API.patch(`/ai/materials/${material}`, {
            summary: document.getElementById('tz-summary-text').value,
            summary_ar: document.getElementById('tz-summary-ar').value,
          });
          API.toast('Summary saved', 'ok');
        } catch (err) {
          API.toast(err.message, 'err');
        }
        save.disabled = false;
      });
    }

    const aiGo = document.getElementById('tz-summary-ai-go');
    if (aiGo) {
      aiGo.addEventListener('click', async () => {
        const input = document.getElementById('tz-summary-ai-input');
        const instruction = input.value.trim();
        if (!instruction) return API.toast('Tell the AI what to change', 'err');
        const lang = document.getElementById('tz-summary-ai-lang').value;
        aiGo.disabled = true;
        const old = aiGo.textContent;
        aiGo.textContent = 'Rewriting…';
        try {
          const r = await API.post(`/ai/materials/${material}/summary-ai`, { instruction, lang });
          if (lang === 'ar') document.getElementById('tz-summary-ar').value = r.summary;
          else document.getElementById('tz-summary-text').value = r.summary;
          input.value = '';
          API.toast('AI rewrote the summary — review and save', 'ok');
        } catch (err) {
          API.toast(err.message, 'err');
        }
        aiGo.disabled = false;
        aiGo.textContent = old;
      });
    }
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
      const r = await API.post(`/ai/materials/${material}/pdf`, { force: true });
      API.toast('PDF ready!', 'gold');
      window.open(API.authedUrl(r.download), '_blank');
      await loadWork();
    } catch (err) {
      API.toast(err.message, 'err');
    }
    btn.disabled = false;
  });
})();
