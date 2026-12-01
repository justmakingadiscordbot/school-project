// material analysis, course publishing, pdf explainers, tutor.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const db = require('../db');
const ApiError = require('../utils/ApiError');
const gemini = require('../utils/gemini');
const { buildPdf } = require('../utils/pdf');
const { readPdf } = require('../utils/pdf-text');
const config = require('../config');
const quizzes = require('./quizzes.service');
const groups = require('./groups.service');
const subjects = require('./subjects.service');
const { EXAM_QUESTION_COUNT, HOMEWORK_QUESTION_COUNT } = require('../config/content');

const uploadsDir = path.resolve(__dirname, '../..', config.ai.uploadsDir);

// helpers
// the material's school (through its subject, or its legacy group) must match the user's
function materialSchool(material) {
  if (material.subject_id) {
    return db.prepare('SELECT school_id FROM subjects WHERE id = ?').get(material.subject_id)?.school_id ?? null;
  }
  if (material.group_id) {
    return db.prepare('SELECT school_id FROM groups WHERE id = ?').get(material.group_id)?.school_id ?? null;
  }
  return null;
}

function assertOwn(user, material) {
  if (materialSchool(material) !== user.school_id) {
    throw new ApiError(403, 'That material belongs to another school');
  }
  if (user.role !== 'admin' && material.teacher_id !== user.id) {
    throw new ApiError(403, 'Only the author or an admin can manage AI material here');
  }
}

const EGYPTIAN_STYLE = `Format all questions in the Egyptian Secondary school style:
- Numbered sequentially: ( 1 ), ( 2 ), ( 3 )...
- Multiple choice has exactly four options labeled (a), (b), (c), (d)
- Questions are clear, concise, and test understanding
- Include a mix of difficulty levels
- True/false questions start with a clear statement to evaluate
- Short-answer questions ask for specific facts or calculations`;

const ANALYZE_SYSTEM =
  'You are an expert curriculum analyst for AL Anwar Portal. You read curriculum ' +
  'material (textbook pages, syllabi, worksheets, and PDF books) and extract its content precisely. ' +
  'You also author fair quiz questions whose answer keys are unambiguous and factual. ' +
  'You are exceptionally strong at mathematics and physics: you write real multi-step calculation ' +
  'questions (algebra, geometry, trigonometry, forces, motion, energy) with clean numeric keys, and you ' +
  'draw precise, well-labeled diagrams from the diagram JSON building blocks. ' +
  'Format all questions in the Egyptian Secondary school style: numbered sequentially with ' +
  'four options labeled (a), (b), (c), (d) for multiple choice. Mix difficulty levels.';

// Turn one raw model question into a checkable draft (or null when unusable).
// A publish needs exactly 30 usable drafts, so every draft must be checkable for
// the type it claims — a broken multiple choice or figure becomes a short answer
// instead of a question with an impossible answer key.
function sanitizeQuestion(q, { allowDiagram = false } = {}) {
  if (!q || q.prompt === undefined || q.prompt === null) return null;
  if (q.answer === undefined || q.answer === null) return null;
  const prompt = String(q.prompt).trim();
  const answer = String(q.answer).trim();
  if (!prompt || !answer) return null;
  const opts = Array.isArray(q.options) ? q.options.map((o) => String(o).trim()).filter(Boolean) : [];
  const allowed = allowDiagram
    ? ['short', 'true_false', 'multiple_choice', 'complete', 'diagram', 'equation']
    : ['short', 'true_false', 'multiple_choice', 'complete'];
  let type = allowed.includes(q.type) ? q.type : 'short';
  if (type === 'multiple_choice' && (opts.length < 2 || !opts.includes(answer))) type = 'short';
  if (type === 'true_false' && !['true', 'false'].includes(answer.toLowerCase())) type = 'complete';
  if (type === 'diagram' && !validDiagram(q.diagram)) type = 'short';
  if (type === 'equation' && !/\d/.test(answer)) type = 'short';
  return {
    type,
    prompt,
    answer,
    options: type === 'multiple_choice' ? opts : [],
    points: Number(q.points) || 1,
    diagram: type === 'diagram' ? JSON.stringify(q.diagram) : null,
  };
}

// compare prompts loosely so a top-up batch cannot repeat a question
function promptKey(prompt) {
  return String(prompt || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// 1. Analyze curriculum photos for a subject (the lesson's teaching material)
async function analyzeCurriculum(teacher, subjectId, images = []) {
  if (!Array.isArray(images) || images.length === 0) {
    throw new ApiError(400, 'Upload at least one photo of the curriculum material');
  }
  if (images.length > 8) throw new ApiError(400, 'Up to 8 photos per analysis — split big curricula');

  // the browser shrinks photos before sending them; this is the last line of
  // defence so a full-resolution set can never be buffered into the host's RAM
  const totalBytes = images.reduce((n, img) => n + String(img || '').length, 0);
  if (totalBytes > 14 * 1024 * 1024) {
    throw new ApiError(413, 'That photo set is too large — use up to 8 photos, or retake them at a smaller size');
  }

  const subject = subjects.assertSubjectAuthorized(teacher, subjectId);

  // Decode + persist each photo ONCE, collect inline parts for Gemini
  const parsed = images.map((img) => {
    const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/.exec(img || '');
    if (!match) throw new ApiError(400, 'Images must be base64 data URLs (png/jpeg/webp)');
    const ext = match[1] === 'image/png' ? 'png' : match[1] === 'image/webp' ? 'webp' : 'jpg';
    const file = `cur-${crypto.randomBytes(8).toString('hex')}.${ext}`;
    fs.mkdirSync(uploadsDir, { recursive: true });
    fs.writeFileSync(path.join(uploadsDir, file), Buffer.from(match[2], 'base64'));
    return { mime: match[1], data: match[2], file };
  });

  const photos = parsed.map((p) => ({ inline_data: { mime_type: p.mime, data: p.data } }));
  const shared =
    `This material will become one lesson inside the subject "${subject.name}".\n` +
    'These are photos of the teaching material. Read every bit of text.\n';
  const jsonShape =
    'Return STRICT JSON with exactly this shape:\n' +
    '{"questions": [{"type": "short", "prompt": "...", "answer": "...", "options": null, "points": 1}]}\n';

  // Two calls run at the same time instead of one long 30-question answer: the
  // teacher waits for the slower half, and the photos travel twice, not three
  // times (less CPU, memory and upload strain on the host PC).
  const [knowledge, skill] = await Promise.all([
    gemini.generateJson(
      [{
        text:
          shared +
          'Return STRICT JSON with exactly this shape:\n' +
          '{"summary": "a clear 2-4 paragraph explanation of the whole material for teachers",\n' +
          ' "keyTopics": ["topic"],\n' +
          ' "questions": [{"type": "short", "prompt": "...", "answer": "...", "options": null, "points": 1}]}\n' +
          'Return exactly 15 questions — 5 of EACH of these three types:\n' +
          '- "true_false": answer is the word true or the word false, options null.\n' +
          '- "multiple_choice": options is an array of 4 distinct answer texts, "answer" is one of those texts, phrased as a full sentence.\n' +
          '- "complete": a sentence with a ______ blank; "answer" is the missing word or phrase.\n' +
          'All answers must be unambiguous, short and strictly checkable; mix difficulty across the set. ' +
          'Format multiple-choice questions in the Egyptian school style: question text followed by four options labeled (a), (b), (c), (d). ' +
          'Make questions clear and concise, testing real understanding of the material.',
      }, ...photos],
      { system: ANALYZE_SYSTEM, maxOutputTokens: 9000 }
    ),
    gemini.generateJson(
      [{
        text:
          shared +
          jsonShape +
          'Return exactly 15 questions — 5 of EACH of these three types:\n' +
          '- "short": short factual answer key; use | for accepted alternatives.\n' +
          '- "equation": a real calculation question the student must WORK OUT (algebra, arithmetic, geometry measurement, ' +
          'trigonometry, physics forces/motion/energy/electricity, chemistry quantities, percentages, ratios…). ' +
          'Put all needed numbers and formulas in the prompt (define any non-standard symbol). ' +
          'The answer is a number/value with its unit, using | for equivalent forms (e.g. "5 cm|5|x = 5"). ' +
          'Make the calculation multi-step where the material allows (2-4 steps), not one-step trivia.\n' +
          '- "diagram": a geometry/physics figure question. Include a "diagram" field that DECLARES the figure semantically — ' +
          'never pixel coordinates. The portal\'s geometry engine draws it exactly (true angles, sides to scale, right-angle marks). ' +
          'Pick one "figure" type and give the real measurements as numbers; put "?" in labels for unknowns:\n' +
          '  {"figure":"triangle","sides":{"AB":8,"AC":6},"rightAngle":"A","labels":{"AB":"8 cm","AC":"6 cm","BC":"? cm"},"angleLabels":{"C":"?"}}\n' +
          '  {"figure":"rectangle","width":9,"height":4,"labels":{"width":"9 cm","height":"4 cm"}}\n' +
          '  {"figure":"circle","radius":7,"labels":{"radius":"r = 7 cm"},"diameter":true}\n' +
          '  {"figure":"forces","block":[2.4,1.4],"forces":[{"angle":0,"size":12,"label":"F = 12 N"},{"angle":180,"size":4,"label":"f = 4 N","color":"#c62828"}]}\n' +
          '  {"figure":"angle","angle":65,"label":"65°"}\n' +
          '  {"figure":"axes","xRange":[-2,6],"yRange":[-2,10],"line":{"slope":2,"intercept":0},"points":[[2,4]]}\n' +
          '  {"figure":"polygon","sides":5,"side":4,"labels":{"side":"4 cm"}}\n' +
          '  {"figure":"trapezium","bottom":8,"top":4,"height":3,"heightLine":true,"labels":{"bottom":"8 cm","top":"4 cm","height":"h"}}\n' +
          '  {"figure":"parallelogram","base":6,"side":3,"angle":60,"diagonal":true,"labels":{"base":"6 cm","side":"3 cm","diagonal":"? cm"}} (rhombus: base == side)\n' +
          '  {"figure":"kite","width":3,"top":3.5,"bottom":4.5,"labels":{"top":"3.5 cm","bottom":"4.5 cm","width":"? cm"}}\n' +
          '  {"figure":"lshape","width":8,"height":6,"notchWidth":4,"notchHeight":3,"labels":{"bottom":"8 cm","left":"6 cm","notchBottom":"4 cm","notchLeft":"3 cm"}}\n' +
          '  {"figure":"elevation","angle":32,"distance":8,"labels":{"angle":"32°","distance":"50 m","height":"? m","sight":"line of sight"}}\n' +
          '  {"figure":"incline","angle":30,"labels":{"weight":"W","normal":"N","friction":"f","base":"5 m"}}\n' +
          '  {"figure":"bearing","rays":[{"bearing":40,"label":"N 40° E"},{"bearing":130,"label":"130°","color":"#1565c0"}]}\n' +
          '  {"figure":"sector","radius":5,"angle":72,"labels":{"radius":"5 cm","arc":"? cm","angle":"72°"}}\n' +
          '  {"figure":"graph","xRange":[-4,4],"functions":[{"type":"parabola","a":1,"b":0,"c":-4,"label":"y = x² − 4"}],"points":[[-2,0,"(−2, 0)"]]}\n' +
          '  {"figure":"graph","xRange":[-1,5],"functions":[{"slope":2,"intercept":1,"label":"y = 2x + 1"},{"slope":-1,"intercept":7,"label":"y = −x + 7","color":"#1565c0"}],"intersections":true}\n' +
          '  {"figure":"graph","xRange":[0,3],"functions":[{"slope":1,"intercept":0,"label":"y = x"}],"shade":[0,2]}\n' +
          '  graph curves: type "line" (slope, intercept), "parabola" (a, b, c), or "abs" (b, c). Use "intersections":true to mark where two lines meet, and "shade":[x1,x2] to fill the area under the first curve — perfect for algebra and statistics questions.\n' +
          '  Triangles also accept "cevian":{"from":"A","type":"altitude"|"median"|"bisector","label":"H"} to draw a construction line inside the triangle. ' +
          'For a custom shape none of these cover, fall back to {"elements":[…]} blocks (polygon/line/ray/circle/rect/angle/label/point) — the portal draws them as declared.\n' +
          '  Triangle keys: sides may be given as any two of AB/BC/CA (order-insensitive) plus an included angle or rightAngle: "A"|"B"|"C". ' +
          'Label every given side with its value and unit ("8 cm"); mark unknown sides/angles with "?" in the label text. ' +
          'For physics use "forces" with angles in degrees (0 = right). ' +
          'If the material has no figures at all, replace the 5 diagram questions with 5 extra "short" questions.\n' +
          'All answers must be unambiguous, short and strictly checkable; mix difficulty across the set. ' +
          'Make questions clear and concise, testing real understanding of the material.',
      }, ...photos],
      { system: ANALYZE_SYSTEM, maxOutputTokens: 10000 }
    ),
  ]);

  // interleave the two batches, so the default 10-question exam already mixes types
  const kq = Array.isArray(knowledge?.questions) ? knowledge.questions : [];
  const sq = Array.isArray(skill?.questions) ? skill.questions : [];
  const merged = [];
  for (let i = 0; i < Math.max(kq.length, sq.length); i++) {
    if (kq[i]) merged.push(kq[i]);
    if (sq[i]) merged.push(sq[i]);
  }
  const out = { summary: knowledge?.summary, keyTopics: knowledge?.keyTopics, questions: merged };

  const summary = String(out.summary || '').trim();
  const keyTopics = Array.isArray(out.keyTopics) ? out.keyTopics.slice(0, 12) : [];
  const questions = (Array.isArray(out.questions) ? out.questions : [])
    .map((q) => sanitizeQuestion(q, { allowDiagram: true }))
    .filter(Boolean);

  // A publish needs exactly 30 drafts. When a batch comes back short (truncated
  // or throttled answer) ask only for the missing ones instead of leaving the
  // teacher unable to publish.
  const seen = new Set(questions.map((q) => promptKey(q.prompt)));
  let topUps = 0;
  while (questions.length < 30 && topUps < 3) {
    topUps += 1;
    const need = 30 - questions.length;
    const extra = await gemini.generateJson(
      [{
        text:
          shared +
          jsonShape +
          `The lesson already has ${questions.length} questions. Return exactly ${need} NEW questions that are different from them.\n` +
          'Mix at least three different types among: true_false, multiple_choice, complete, short, equation, diagram.\n' +
          '- "multiple_choice": options is an array of 4 distinct answer texts; "answer" is exactly one of them.\n' +
          '- "true_false": "answer" is the word true or the word false; options null.\n' +
          '- "complete": a sentence with a ______ blank; "answer" is the missing word or phrase.\n' +
          '- "short": a specific factual answer; use | between accepted alternatives.\n' +
          '- "equation": a worked calculation; the answer is a value with its unit.\n' +
          'All answers must be unambiguous and strictly checkable.',
      }, ...photos],
      { system: ANALYZE_SYSTEM, maxOutputTokens: 4096 }
    );
    for (const raw of (Array.isArray(extra?.questions) ? extra.questions : [])) {
      const clean = sanitizeQuestion(raw, { allowDiagram: true });
      if (!clean) continue;
      const key = promptKey(clean.prompt);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      questions.push(clean);
      if (questions.length >= 30) break;
    }
  }
  questions.splice(30);

  const info = db
    .prepare('INSERT INTO ai_materials (subject_id, teacher_id, images, extracted, summary) VALUES (?, ?, ?, ?, ?)')
    .run(
      subject.id,
      teacher.id,
      JSON.stringify(parsed.map((p) => ({ file: p.file, mime: p.mime }))),
      JSON.stringify({ summary, keyTopics, questions }),
      summary
    );

  const qIns = db.prepare(
    "INSERT INTO ai_questions (material_id, prompt, answer, options, type, points, diagram, status, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)"
  );
  const qIds = questions.map((q) =>
    qIns.run(info.lastInsertRowid, q.prompt, q.answer, q.options.length ? JSON.stringify(q.options) : '', q.type, q.points, q.diagram, teacher.id).lastInsertRowid
  );

  return {
    materialId: info.lastInsertRowid,
    summary,
    keyTopics,
    questions: questions.map((q, i) => ({ id: qIds[i], type: q.type, prompt: q.prompt, answer: q.answer, options: q.options, points: q.points, diagram: q.diagram, status: 'pending' })),
  };
}

// 1b. Analyze a PDF (up to 5,000 pages) for one named lesson.
// The teacher must say WHICH lesson/page range to summarize; we extract only
// that slice, let Gemini write a full bilingual summary, and record a plain
// description of what the AI built so the teacher can trust and edit it.
async function analyzePdf(teacher, subjectId, {
  pdf,
  unit,
  lesson,
  page_from,
  page_to,
  instructions,
} = {}) {
  if (!pdf) throw new ApiError(400, 'Upload a PDF file first');
  // raw bytes come straight from express.raw; older clients still send a data URL
  let buffer;
  if (Buffer.isBuffer(pdf)) {
    buffer = pdf;
  } else {
    const match = /^data:application\/pdf;base64,(.+)$/i.exec(String(pdf));
    if (!match) throw new ApiError(400, 'The file must be a PDF (application/pdf)');
    buffer = Buffer.from(match[1], 'base64');
  }
  if (!buffer.length) throw new ApiError(400, 'The PDF file is empty');
  if (buffer.length > 110 * 1024 * 1024) throw new ApiError(400, 'That PDF is too large - the limit is 110 MB');

  const subject = subjects.assertSubjectAuthorized(teacher, subjectId);

  const unitLabel = String(unit || '').trim();
  const lessonLabel = String(lesson || '').trim();
  const fromPage = Number(page_from) || null;
  const toPage = Number(page_to) || null;
  if (!unitLabel && !lessonLabel && !fromPage) {
    throw new ApiError(400, 'Tell the AI exactly which lesson to summarize — a unit/lesson name or a page range');
  }
  const scopeLabel = [unitLabel && `Unit ${unitLabel}`, lessonLabel && `Lesson ${lessonLabel}`]
    .filter(Boolean)
    .join(' · ') || 'the selected pages';

  const { pageCount, pageFrom, pageTo, text, truncated, ocrUsed, ocrPages } = await readPdf(buffer, {
    pageFrom: fromPage || 1,
    pageTo: toPage || null,
    // Cap what we send to Gemini. 160k characters is still a very long lesson,
    // and it keeps the three prompts (and the host's upload) from ballooning to
    // megabytes — that was stalling the server while the teacher waited.
    maxChars: 160000,
  });

  const readable = text.replace(/\[Page \d+\]/g, '').replace(/\s+/g, ' ').trim();
  if (readable.length < 60) {
    throw new ApiError(
      422,
      'This PDF could not be read — even after OCR the pages are blank or too blurry. ' +
        'Try a sharper scan, or select a smaller page range.'
    );
  }

  // persist the source PDF for audit / re-runs
  const file = `pdf-${crypto.randomBytes(8).toString('hex')}.pdf`;
  fs.mkdirSync(uploadsDir, { recursive: true });
  fs.writeFileSync(path.join(uploadsDir, file), buffer);

  const teacherNotes = String(instructions || '').trim().slice(0, 2000);
  const head =
    `You are preparing ONE lesson for the subject "${subject.name}" at AL Anwar Portal.\n` +
    `The teacher uploaded a PDF and named the exact lesson to summarize: ${scopeLabel} (pages ${pageFrom}-${pageTo}).\n` +
    'Summarize ONLY that lesson — do not summarize the rest of the book.\n' +
    (teacherNotes ? `Teacher instructions: ${teacherNotes}\n` : '') +
    (ocrUsed
      ? `Pages ${ocrPages.join(', ')} were scanned images, so they were read with OCR. ` +
        'The text may contain small OCR slips — repair obvious spelling errors and mention in "description" that these pages were scanned.\n'
      : '') +
    (truncated ? 'The selected text was very long and was trimmed at the end — mention this limit in "description".\n' : '') +
    'Read every bit of the extracted text below.\n';

  // The summary and the two question halves run at the same time: the teacher waits
  // for the biggest piece instead of for the sum of everything. Each question batch
  // reads its own half of the lesson, so the text travels twice instead of three
  // times — same coverage, a third less CPU and upload.
  const half = Math.floor(text.length / 2);
  const boundary = text.indexOf('\n\n[Page ', half);
  const firstHalf = boundary > 0 ? text.slice(0, boundary) : text.slice(0, half);
  const secondHalf = boundary > 0 ? text.slice(boundary + 2) : text.slice(half);
  const ask = (instruction, maxOutputTokens, body = text) =>
    gemini.generateJson(
      [{ text: head + instruction + '\n\n--- PDF TEXT ---\n' + body }],
      { system: ANALYZE_SYSTEM, maxOutputTokens }
    );

  const summaryPrompt =
    'You are also writing 30 draft questions in parallel — mention that count in "description".\n' +
    'Return STRICT JSON with exactly this shape:\n' +
    '{"title":"short lesson title",\n' +
    ' "title_ar":"Arabic lesson title",\n' +
    ' "description":"2-4 sentences in plain language telling the teacher exactly what you read and built — mention the unit/lesson, the pages, how many questions, and any limit",\n' +
    ' "summary":"a FULL, well-structured explanation of the whole lesson (6-12 clear paragraphs or labelled sections, student-friendly, with examples where useful)",\n' +
    ' "summary_ar":"the same full summary in clear Modern Standard Arabic — REQUIRED, same length and detail as the English summary",\n' +
    ' "keyTopics":["topic"]}';

  const [firstOutline, knowledge, skill] = await Promise.all([
    ask(summaryPrompt, 12288),
    ask(
      'Return STRICT JSON with exactly this shape:\n' +
      '{"questions":[{"type":"multiple_choice","prompt":"...","answer":"...","options":["..."],"points":1}]}\n' +
      'Return exactly 15 questions: 8 of type "multiple_choice" and 7 of type "true_false", in mixed order.\n' +
      '- "multiple_choice": options is an array of 4 distinct answer texts; "answer" is exactly one of them.\n' +
      '- "true_false": "answer" is the word true or the word false; options null.\n' +
      'Keep every answer unambiguous and strictly checkable, mix difficulty, and use Egyptian Secondary school style.',
      6144,
      firstHalf
    ),
    ask(
      'Return STRICT JSON with exactly this shape:\n' +
      '{"questions":[{"type":"complete","prompt":"...","answer":"...","options":null,"points":1}]}\n' +
      'Return exactly 15 questions: 8 of type "complete" and 7 of type "short", in mixed order.\n' +
      '- "complete": a sentence with a ______ blank; "answer" is the missing word or phrase.\n' +
      '- "short": a specific factual answer; use | between accepted alternatives.\n' +
      'Keep every answer unambiguous and strictly checkable, mix difficulty, and use Egyptian Secondary school style.',
      6144,
      secondHalf
    ),
  ]);

  const kq = Array.isArray(knowledge?.questions) ? knowledge.questions : [];
  const sq = Array.isArray(skill?.questions) ? skill.questions : [];
  const merged = [];
  for (let i = 0; i < Math.max(kq.length, sq.length); i++) {
    if (kq[i]) merged.push(kq[i]);
    if (sq[i]) merged.push(sq[i]);
  }

  // A truncated or empty answer from the model must not fail the whole upload:
  // ask once more before telling the teacher to try a different page range.
  let outline = firstOutline;
  if (!String(outline?.summary || '').trim()) outline = await ask(summaryPrompt, 12288);

  const out = {
    title: outline?.title,
    title_ar: outline?.title_ar,
    description: outline?.description,
    summary: outline?.summary,
    summary_ar: outline?.summary_ar,
    keyTopics: outline?.keyTopics,
    questions: merged,
  };

  const summary = String(out.summary || '').trim();
  if (!summary) throw new ApiError(502, 'The AI did not return a summary — try a smaller page range');
  const summaryAr = String(out.summary_ar || '').trim();
  const title = String(out.title || '').trim() || scopeLabel;
  const titleAr = String(out.title_ar || '').trim();
  const description = String(out.description || '').trim()
    || `I read ${scopeLabel} (pages ${pageFrom}-${pageTo}) and built a full summary with 30 draft questions.` +
      (ocrUsed ? ` Pages ${ocrPages.join(', ')} were scanned images, so I read them with OCR.` : '');
  const keyTopics = Array.isArray(out.keyTopics) ? out.keyTopics.map((t) => String(t).trim()).filter(Boolean).slice(0, 12) : [];

  const questions = (Array.isArray(out.questions) ? out.questions : [])
    .map((q) => sanitizeQuestion(q, { allowDiagram: false }))
    .filter(Boolean);

  // Same guarantee as photos: never hand the teacher 24 drafts and a dead
  // publish button — ask for the missing ones.
  const seen = new Set(questions.map((q) => promptKey(q.prompt)));
  let topUps = 0;
  while (questions.length < 30 && topUps < 3) {
    topUps += 1;
    const need = 30 - questions.length;
    const extra = await ask(
      `The lesson already has ${questions.length} questions. Return exactly ${need} NEW questions that are different from them.\n` +
      'Return STRICT JSON with exactly this shape:\n' +
      '{"questions":[{"type":"multiple_choice","prompt":"...","answer":"...","options":["..."],"points":1}]}\n' +
      'Mix multiple_choice, true_false, complete and short questions.\n' +
      '- "multiple_choice": options is an array of 4 distinct answer texts; "answer" is exactly one of them.\n' +
      '- "true_false": "answer" is the word true or the word false; options null.\n' +
      '- "complete": a sentence with a ______ blank; "answer" is the missing word or phrase.\n' +
      'All answers must be unambiguous and strictly checkable.',
      4096
    );
    for (const raw of (Array.isArray(extra?.questions) ? extra.questions : [])) {
      const clean = sanitizeQuestion(raw, { allowDiagram: false });
      if (!clean) continue;
      const key = promptKey(clean.prompt);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      questions.push(clean);
      if (questions.length >= 30) break;
    }
  }
  questions.splice(30);

  const extracted = {
    summary,
    summary_ar: summaryAr,
    description,
    keyTopics,
    questions,
    source: 'pdf',
    scope: scopeLabel,
    pages: `${pageFrom}-${pageTo}`,
    ocr_used: ocrUsed,
    ocr_pages: ocrPages,
  };
  const info = db
    .prepare(
      `INSERT INTO ai_materials
         (subject_id, teacher_id, images, extracted, summary, summary_ar, title, title_ar,
          ai_description, source_kind, lesson_scope, source_pages, page_count, pdf_file)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pdf', ?, ?, ?, ?)`
    )
    .run(
      subject.id,
      teacher.id,
      JSON.stringify([{ pdf: file, page_from: pageFrom, page_to: pageTo, page_count: pageCount }]),
      JSON.stringify(extracted),
      summary,
      summaryAr,
      title,
      titleAr,
      description,
      scopeLabel,
      `${pageFrom}-${pageTo}`,
      pageCount,
      file
    );

  const qIns = db.prepare(
    "INSERT INTO ai_questions (material_id, prompt, answer, options, type, points, diagram, status, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)"
  );
  const qIds = questions.map((q) =>
    qIns.run(info.lastInsertRowid, q.prompt, q.answer, q.options.length ? JSON.stringify(q.options) : '', q.type, q.points, q.diagram, teacher.id).lastInsertRowid
  );

  return {
    materialId: info.lastInsertRowid,
    summary,
    summaryAr,
    description,
    title,
    titleAr,
    keyTopics,
    pageCount,
    pageFrom,
    pageTo,
    ocrUsed,
    ocrPages,
    questions: questions.map((q, i) => ({ id: qIds[i], ...q, status: 'pending' })),
  };
}

// 1c. Let the teacher rewrite a summary in natural language ("simpler", "add a
// worked example", "focus on grammar"). The teacher can still edit every word
// by hand afterwards — this never locks the text.
async function reviseSummaryWithAi(user, materialId, { instruction, lang = 'en' } = {}) {
  const material = db.prepare('SELECT * FROM ai_materials WHERE id = ?').get(materialId);
  if (!material) throw new ApiError(404, 'Material not found');
  assertOwn(user, material);

  const ask = String(instruction || '').trim();
  if (!ask) throw new ApiError(400, 'Tell the AI what to change');
  const isAr = lang === 'ar';
  const current = String((isAr ? material.summary_ar : material.summary) || '').trim();
  if (!current) throw new ApiError(400, `There is no ${isAr ? 'Arabic ' : ''}summary to revise yet`);

  const prompt =
    'You are revising a lesson summary for a teacher at AL Anwar Portal.\n' +
    `Teacher instruction: ${ask}\n` +
    'Rewrite the summary so it follows the instruction. Keep it accurate, well-structured and faithful to the source; ' +
    'never invent facts. Return ONLY the revised summary text — no preamble, no markdown fences.\n\n' +
    `--- CURRENT ${isAr ? 'ARABIC ' : ''}SUMMARY ---\n${current}`;

  const revised = String(await gemini.generate([{ text: prompt }], {
    system: 'You are an expert curriculum editor who writes clear, accurate lesson summaries for students.',
    maxOutputTokens: 4000,
  })).trim();
  if (!revised) throw new ApiError(502, 'The AI returned an empty summary — try again');

  if (isAr) {
    db.prepare('UPDATE ai_materials SET summary_ar = ? WHERE id = ?').run(revised, materialId);
  } else {
    let extracted = {};
    try { extracted = JSON.parse(material.extracted || '{}'); } catch { /* keep what parses */ }
    extracted.summary = revised;
    db.prepare('UPDATE ai_materials SET summary = ?, extracted = ? WHERE id = ?')
      .run(revised, JSON.stringify(extracted), materialId);
  }

  return { updated: true, lang: isAr ? 'ar' : 'en', summary: revised, description: material.ai_description || '' };
}

// a diagram draft is usable when it parses and is a real figure spec, element
// list, or legacy triangle data
function validDiagram(d) {
  if (!d) return false;
  if (typeof d === 'string') {
    try { d = JSON.parse(d); } catch { return false; }
  }
  if (d?.figure) return true; // semantic spec for the geometry engine
  if (Array.isArray(d?.elements) && d.elements.length) return true;
  return Array.isArray(d?.vertices) && d.vertices.length >= 3; // legacy triangle form
}

function materialForTeacher(materialId) {
  const m = db.prepare('SELECT * FROM ai_materials WHERE id = ?').get(materialId);
  if (!m) throw new ApiError(404, 'Material not found');
  m.questions = db
    .prepare('SELECT id, type, prompt, answer, options, points, diagram, status FROM ai_questions WHERE material_id = ? ORDER BY id')
    .all(materialId)
    .map((q) => {
      if (q.options) {
        try { q.options = JSON.parse(q.options); } catch { q.options = []; }
      }
      return q;
    });
  m.docs = db.prepare('SELECT id, kind, file, created_at FROM ai_docs WHERE material_id = ? ORDER BY id').all(materialId);
  m.images = JSON.parse(m.images || '[]');
  return m;
}

// 2. Review & edit proposed questions — and add the teacher's own by hand
function addQuestion(user, materialId, { prompt, answer, type = 'short', options = [], points = 1, diagram = null }) {
  const material = db.prepare('SELECT * FROM ai_materials WHERE id = ?').get(materialId);
  if (!material) throw new ApiError(404, 'Material not found');
  assertOwn(user, material);
  if (material.is_course) throw new ApiError(409, 'This material is already a published course');

  // same validation as the quiz engine (types, true/false keys, MC options, diagram JSON)
  const shaped = quizzes.shapeQuestion({ prompt, answer, type, options, points, diagram });
  const info = db
    .prepare("INSERT INTO ai_questions (material_id, prompt, answer, options, type, points, diagram, status, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)")
    .run(materialId, shaped.prompt, shaped.answer, shaped.options, shaped.type, shaped.points, shaped.diagram, user.id);
  return {
    id: info.lastInsertRowid,
    type: shaped.type,
    prompt: shaped.prompt,
    answer: shaped.answer,
    options: shaped.options ? JSON.parse(shaped.options) : [],
    points: shaped.points,
    diagram: shaped.diagram,
    status: 'pending',
  };
}

// Teacher reshapes the material summary that feeds the course Explanation panel.
// Every field is optional so the UI can save the English text, the Arabic text,
// the lesson title or the AI's own note independently.
function updateSummary(user, materialId, { summary, summary_ar, title, title_ar, ai_description } = {}) {
  const material = db.prepare('SELECT * FROM ai_materials WHERE id = ?').get(materialId);
  if (!material) throw new ApiError(404, 'Material not found');
  assertOwn(user, material);

  const sets = [];
  const values = [];
  let nextSummary = null;

  if (summary !== undefined) {
    const clean = String(summary).trim();
    if (!clean) throw new ApiError(400, 'The summary cannot be empty');
    nextSummary = clean;
    sets.push('summary = ?');
    values.push(clean);
    // keep the extracted JSON in sync (it is the fallback the pack pages read)
    let extracted = {};
    try { extracted = JSON.parse(material.extracted || '{}'); } catch { /* keep what parses */ }
    extracted.summary = clean;
    sets.push('extracted = ?');
    values.push(JSON.stringify(extracted));
  }
  if (summary_ar !== undefined) { sets.push('summary_ar = ?'); values.push(String(summary_ar).trim()); }
  if (title !== undefined) { sets.push('title = ?'); values.push(String(title).trim()); }
  if (title_ar !== undefined) { sets.push('title_ar = ?'); values.push(String(title_ar).trim()); }
  if (ai_description !== undefined) { sets.push('ai_description = ?'); values.push(String(ai_description).trim()); }

  if (!sets.length) throw new ApiError(400, 'Nothing to update');
  db.prepare(`UPDATE ai_materials SET ${sets.join(', ')} WHERE id = ?`).run(...values, materialId);
  return { updated: true, summary: nextSummary ?? material.summary };
}

function approveQuestion(user, questionId) {
  const q = db.prepare("SELECT * FROM ai_questions WHERE id = ? AND status = 'pending'").get(questionId);
  if (!q) throw new ApiError(404, 'Pending question not found');
  const material = db.prepare('SELECT * FROM ai_materials WHERE id = ?').get(q.material_id);
  assertOwn(user, material);

  db.prepare("UPDATE ai_questions SET status = 'approved' WHERE id = ?").run(questionId);
  return { id: questionId, status: 'approved' };
}

function editQuestion(user, questionId, { prompt, answer, options, points, type, diagram }) {
  const q = db.prepare("SELECT * FROM ai_questions WHERE id = ? AND status != 'published'").get(questionId);
  if (!q) throw new ApiError(404, 'Editable question not found');
  const material = db.prepare('SELECT * FROM ai_materials WHERE id = ?').get(q.material_id);
  assertOwn(user, material);

  // validate the merged question through the quiz engine's rules
  const nextType = type || q.type;
  let nextOptions = q.options;
  if (Array.isArray(options)) {
    nextOptions = options.length ? JSON.stringify(options.map((o) => String(o).trim()).filter(Boolean)) : '';
  }
  const shaped = quizzes.shapeQuestion({
    prompt: prompt || q.prompt,
    answer: answer || q.answer,
    type: nextType,
    options: nextOptions ? JSON.parse(nextOptions) : [],
    points: points || q.points,
    diagram: diagram !== undefined ? diagram : q.diagram,
  });
  db.prepare('UPDATE ai_questions SET prompt = ?, answer = ?, options = ?, points = ?, type = ?, diagram = ? WHERE id = ?')
    .run(shaped.prompt, shaped.answer, shaped.options, shaped.points, shaped.type, shaped.diagram, questionId);
  return { id: questionId, updated: true, type: shaped.type };
}

// One-button lesson publish: chosen questions split into homework + exam,
// a course record is created inside the subject, an explainer PDF is written,
// and the material becomes the lesson pack students open.
async function publishCourse(user, materialId, {
  title,
  reward_points = 2,
  homework_due_at = null,
  exam_due_at = null,
  homework_question_ids = null,
  exam_question_ids = null,
  subject_id = null,
}) {
  const material = db.prepare('SELECT * FROM ai_materials WHERE id = ?').get(materialId);
  if (!material) throw new ApiError(404, 'Material not found');
  assertOwn(user, material);
  if (material.is_course) throw new ApiError(409, 'This material is already a published course');
  if (!title || !String(title).trim()) throw new ApiError(400, 'Give the course a title');
  title = String(title).trim();

  const subjectId = material.subject_id || (subject_id != null ? Number(subject_id) : null);
  if (!subjectId) throw new ApiError(400, 'Materials must belong to a subject before they become lessons');
  const subject = subjects.assertSubjectAuthorized(user, subjectId);

  const chosenFor = (ids, label) => {
    let list;
    if (Array.isArray(ids) && ids.length) {
      const uniq = [...new Set(ids.map(Number).filter(Number.isInteger))];
      list = uniq
        .map((qe) => db.prepare('SELECT id, status, type, prompt, answer, options, points, diagram, from_book, book_ref, prompt_ar, options_ar FROM ai_questions WHERE material_id = ? AND id = ?').get(materialId, qe))
        .filter(Boolean);
    } else {
      list = db
        .prepare("SELECT id, status, type, prompt, answer, options, points, diagram, from_book, book_ref, prompt_ar, options_ar FROM ai_questions WHERE material_id = ? AND status = 'approved' ORDER BY id")
        .all(materialId);
    }
    if (!list.length) throw new ApiError(400, `Assign at least one question to the ${label}`);
    if (list.some((qe) => qe.status !== 'pending')) {
      throw new ApiError(409, `Some ${label} questions are already published`);
    }
    return list;
  };

  // fixed paper sizes: homework 15 questions, exam 10 questions
  const homework = chosenFor(homework_question_ids, 'homework');
  const exam = chosenFor(exam_question_ids, 'exam');
  const dup = homework.filter((h) => exam.some((e) => e.id === h.id));
  if (dup.length) throw new ApiError(409, 'A question cannot be in both the homework and the exam');
  if (homework.length !== HOMEWORK_QUESTION_COUNT) {
    throw new ApiError(400, `A homework has exactly ${HOMEWORK_QUESTION_COUNT} questions (picked ${homework.length})`);
  }
  if (exam.length !== EXAM_QUESTION_COUNT) {
    throw new ApiError(400, `An exam has exactly ${EXAM_QUESTION_COUNT} questions (picked ${exam.length})`);
  }

  // the pack hangs off its own course record inside the subject
  let code = `C-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  while (db.prepare('SELECT 1 FROM courses WHERE code = ?').get(code)) {
    code = `C-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  }
  const courseInfo = db
    .prepare('INSERT INTO courses (code, title, teacher_id, subject_id, school_id) VALUES (?, ?, ?, ?, ?)')
    .run(code, title, user.id, subject.id, subject.school_id);
  const courseId = courseInfo.lastInsertRowid;

  const day = (n) => new Date(Date.now() + n * 864e5 - new Date().getTimezoneOffset() * 60000).toISOString();
  const hwDue = homework_due_at && !Number.isNaN(Date.parse(homework_due_at)) ? new Date(homework_due_at).toISOString() : day(7);
  const exDue = exam_due_at && !Number.isNaN(Date.parse(exam_due_at)) ? new Date(exam_due_at).toISOString() : day(14);

  const hwQuiz = quizzes.create(user, {
    course_id: courseId,
    title: `${title} — Homework`,
    reward_points,
    questions: homework,
    kind: 'homework',
    due_at: hwDue,
  });
  // three exam papers (A/B/C) from the same questions — shuffled order and shuffled
  // options per paper, so neighbours can't copy answers
  const shuffle = (arr) => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const variantOf = (q, i) => {
    // keep the Arabic option list index-aligned with the English one, so the
    // language toggle can never point at the wrong answer
    let options = Array.isArray(q.options) && q.options.length > 1 ? shuffle(q.options) : q.options;
    let optionsAr = q.options_ar;
    if (Array.isArray(optionsAr) && Array.isArray(q.options) && optionsAr.length === q.options.length) {
      const pairs = q.options.map((en, idx) => ({ en, ar: optionsAr[idx] }));
      const order = shuffle(q.options.map((_, idx) => idx));
      options = order.map((idx) => pairs[idx].en);
      optionsAr = order.map((idx) => pairs[idx].ar);
    } else if (optionsAr && Array.isArray(q.options) && optionsAr.length !== q.options.length) {
      optionsAr = ''; // mismatched translation — hide it rather than mislabel
    }
    return {
      ...q,
      points: q.points,
      options,
      options_ar: optionsAr,
      diagram: q.diagram, // the figure travels with the question into every variant
    };
  };
  const exQuizzes = ['A', 'B', 'C'].map((label) =>
    quizzes.create(user, {
      course_id: courseId,
      title: `${title} — Exam ${label}`,
      reward_points,
      questions: shuffle(exam).map(variantOf),
      kind: 'exam',
      due_at: exDue,
    })
  );
  const exQuiz = exQuizzes[0];
  const all = [...homework, ...exam];
  const marks = all.map(() => '?').join(',');
  db.prepare(`UPDATE ai_questions SET status = 'published' WHERE id IN (${marks})`).run(...all.map((q) => q.id));
  db.prepare('UPDATE ai_questions SET quiz_id = ? WHERE id IN (' + homework.map(() => '?').join(',') + ')').run(hwQuiz.id, ...homework.map((q) => q.id));
  db.prepare('UPDATE ai_questions SET quiz_id = ? WHERE id IN (' + exam.map(() => '?').join(',') + ')').run(exQuiz.id, ...exam.map((q) => q.id));
  db.prepare('UPDATE ai_materials SET is_course = 1, title = ?, course_id = ? WHERE id = ?').run(title, courseId, materialId);

  // Explainer PDF fits the course panel; a failed call does not undo the publish.
  let pdf = null;
  try {
    pdf = await generateExplainerPdf(user, materialId);
  } catch {
    pdf = null;
  }

  return {
    courseId: materialId,
    courseRecordId: courseId,
    subject: subject.name,
    title,
    homework: { quizId: hwQuiz.id, questions: homework.length, due_at: hwDue },
    exam: { quizId: exQuiz.id, questions: exam.length, due_at: exDue, variants: ['A', 'B', 'C'] },
    pdf,
  };
}

// 3. PDF explainer
async function generateExplainerPdf(user, materialId, { force = false } = {}) {
  const material = db.prepare('SELECT * FROM ai_materials WHERE id = ?').get(materialId);
  if (!material) throw new ApiError(404, 'Material not found');
  assertOwn(user, material);
  const subject = material.subject_id ? db.prepare('SELECT name FROM subjects WHERE id = ?').get(material.subject_id) : null;

  // already written for this material → reuse it (publishing twice must not cost
  // another AI call, and a slow second generation is pure waiting for the teacher)
  if (!force) {
    const existing = db
      .prepare("SELECT id, file FROM ai_docs WHERE material_id = ? AND kind = 'curriculum_explainer' ORDER BY id DESC LIMIT 1")
      .get(materialId);
    if (existing && fs.existsSync(path.join(uploadsDir, existing.file))) {
      return {
        docId: existing.id,
        download: `/api/ai/docs/${existing.id}/download`,
        file: existing.file,
        cached: true,
      };
    }
  }

  // A rich book is a long answer. If the model truncates it (malformed JSON),
  // ask again for a shorter book instead of failing the whole publish.
  const writeBook = (compact) => gemini.generateJson(
    [
      {
        text:
          `Material title: "${material.title || 'Lesson material'}" (for ${subject ? `subject ${subject.name}` : 'the school'}). \n` +
          'Here is the analyzed curriculum material:\n' +
          (material.extracted || '') + '\n\n' +
          'Write a complete, detailed STUDY BOOK that teaches EVERY part of this material. ' +
          'It is printed as an A4 book that students study from — a cover, numbered chapters, drawn figures, worked examples, practice questions, answers and a glossary. ' +
          'Return STRICT JSON:\n' +
          '{"title":"book title", "subtitle":"one short line for the cover", ' +
          '"intro":"2-3 sentences telling the student what they will be able to do after the book", ' +
          '"howToUse":"2 sentences on how to study with this book", ' +
          '"sections":[{"heading":"short number-free heading","lead":"one-sentence opening that previews the chapter", ' +
          '"paragraphs":["full paragraph"],"bullets":["key point"], ' +
          '"rules":[{"rule":"one clear rule of this chapter in a single short sentence","explain":"1-2 sentences saying why the rule is true and how a student uses it","figure":<figure object or null>,"figureCaption":"Figure 2.1 — what the drawing shows"}], ' +
          '"figure":<figure object or null>,"figureCaption":"Figure 1 — what it shows", ' +
          '"example":"a full example solved step by step","recap":"one or two sentences", ' +
          '"questions":["a question that checks this chapter"]}], ' +
          '"questionBank":[' +
          '{"type":"true_false","prompt":"statement to judge","answer":"True"},' +
          '{"type":"complete","prompt":"a sentence with ______ in the place of the missing words","answer":"the missing words"},' +
          '{"type":"multiple_choice","prompt":"question","options":["first choice","second choice","third choice","fourth choice"],"answer":"the exact text of the right choice"},' +
          '{"type":"short","prompt":"short-answer question","answer":"model answer"},' +
          '{"type":"essay","prompt":"long-answer question","answer":"model answer in 2-3 sentences"}], ' +
          '"keyTerms":[{"term":"...","definition":"clear one-sentence definition"}]}\n' +
          'RULES: ' + (compact ? '5-6' : '7-10') + ' chapters; every chapter has ' + (compact ? '2-3' : '3-5') + ' full paragraphs of 60-110 words, 3-6 bullets, ' + (compact ? '2-3' : '3-5') + ' objects in "rules" (each one with a real "explain"), one example, one recap and ' + (compact ? '3' : '3-5') + ' questions; ' +
          'every rule is printed on its own card, so give each one a real "explain" and its OWN small "figure" (the same figure declarations listed below) whenever that rule can be drawn — a gate rule shows the gate, a geometry rule shows the shape, a rate rule shows the graph; ' +
          'aim for 2-4 rule figures per chapter and only use "figure": null for a rule that truly cannot be drawn; ' +
          'never attach a plain shape (a random triangle, rectangle or circle) to a rule that is not about that shape — a wrong drawing is worse than no drawing; ' +
          'the figure declarations below are SHAPES OF THE FORMAT ONLY: always replace their numbers, labels and captions with values that fit this material (never print the example values like "y = x² - 4" unless the material is really about that equation); ' +
          'the chapter-level "figure" is the big overview drawing, the rule figures are small diagrams of that one rule; ' +
          'explain every term in plain words a secondary-school student understands; short sentences; everything must come from the material itself; ' +
          (compact ? '18-20' : '24-30') + ' questions in "questionBank" — at least 6 true_false, 6 complete, 6 multiple_choice (exactly four options each, answer is the text of one of them) and 6 short or essay; every question has an answer; ' +
          (compact ? '8-10' : '12-18') + ' keyTerms; no markdown symbols, no asterisks.\n' +
          'FIGURES: when the material describes a shape, a graph, forces, an angle, a bearing or a logic circuit, put a "figure" in that chapter and write a "figureCaption". ' +
          'Draw ONLY these semantic declarations (never pixel coordinates):\n' +
          '  {"figure":"triangle","sides":{"AB":8,"AC":6},"rightAngle":"A","labels":{"AB":"8 cm","AC":"6 cm","BC":"? cm"},"angleLabels":{"A":"60°"}}\n' +
          '  {"figure":"rectangle","width":8,"height":5,"labels":{"width":"8 cm","height":"5 cm"}}\n' +
          '  {"figure":"square","side":6}\n' +
          '  {"figure":"circle","radius":5,"diameter":true,"chord":true,"chordAngle":40,"labels":{"diameter":"d = 10 cm"}}\n' +
          '  {"figure":"angle","angle":60,"label":"60°"}\n' +
          '  {"figure":"polygon","sides":5,"side":4}\n' +
          '  {"figure":"trapezium","bottom":8,"top":4,"height":3,"heightLine":true}\n' +
          '  {"figure":"parallelogram","base":6,"side":4,"angle":60,"diagonal":true}\n' +
          '  {"figure":"kite","width":4,"top":3,"bottom":5}\n' +
          '  {"figure":"lshape","width":8,"height":6,"notchWidth":4,"notchHeight":3}\n' +
          '  {"figure":"graph","xRange":[-4,4],"yRange":[-2,6],"functions":[{"type":"parabola","a":1,"b":0,"c":-4,"label":"y = x² - 4"}],"points":[[2,0,"(2, 0)"]]}\n' +
          '  {"figure":"forces","block":[2,1],"forces":[{"label":"F = 20 N","angle":0,"size":3},{"label":"W","angle":-90,"size":2}]}\n' +
          '  {"figure":"incline","angle":30,"labels":{"weight":"W","normal":"N"}}\n' +
          '  {"figure":"bearing","rays":[{"bearing":40,"label":"N 40° E"},{"bearing":130,"label":"130°"}]}\n' +
          '  {"figure":"sector","radius":5,"angle":72,"labels":{"radius":"5 cm"}}\n' +
          '  {"figure":"elevation","angle":32,"distance":8,"labels":{"distance":"50 m","height":"? m"}}\n' +
          '  LOGIC GATES: {"figure":"logic","gate":"AND","inputs":["A","B"],"output":"Y"} where gate is AND, OR, NOT, NAND, NOR, XOR or XNOR; ' +
          'for a full circuit use {"figure":"circuit","gates":[{"gate":"AND","inputs":["A","B"],"out":"X"},{"gate":"OR","inputs":["X","C"],"out":"Y"}]} ' +
          'and add the matching {"figure":"truth","headers":["A","B","Y"],"rows":[[0,0,0],[0,1,0],[1,0,0],[1,1,1]]} as its own chapter figure when the material teaches gates. ' +
          'If no figure fits a chapter, set "figure": null — never invent another kind.',
      },
    ],
    { system: 'You write school study books: clear, thorough, exam-oriented, friendly, printable. Output must be plain text (no markdown symbols, no asterisks).', maxOutputTokens: compact ? 11000 : 22000 }
  );

  let doc;
  try {
    doc = await writeBook(false);
  } catch {
    doc = await writeBook(true); // shorter ask → smaller answer, still a real book
  }
  if (!doc || !Array.isArray(doc.sections) || !doc.sections.length) {
    throw new ApiError(502, 'The AI could not write the study book this time - try again');
  }

  const result = await buildPdf(
    {
      title: doc.title || material.title || 'Course explainer',
      subtitle: doc.subtitle || null,
      sections: Array.isArray(doc.sections) ? doc.sections : [],
      practice: Array.isArray(doc.questionBank) ? doc.questionBank : Array.isArray(doc.practice) ? doc.practice : [],
      meta: {
        subject: subject?.name || null,
        intro: doc.intro || null,
        howToUse: doc.howToUse || null,
        course: material.title || null,
        keyTerms: Array.isArray(doc.keyTerms) ? doc.keyTerms : [],
      },
    },
    uploadsDir
  );

  const info = db
    .prepare('INSERT INTO ai_docs (material_id, kind, file) VALUES (?, ?, ?)')
    .run(materialId, 'curriculum_explainer', result.file);

  return { docId: info.lastInsertRowid, download: `/api/ai/docs/${info.lastInsertRowid}/download`, file: result.file };
}

function listDocs(materialId) {
  return db.prepare('SELECT id, kind, file, created_at FROM ai_docs WHERE material_id = ? ORDER BY id').all(materialId);
}

function docStream(user, docId, res) {
  const doc = db.prepare('SELECT * FROM ai_docs WHERE id = ?').get(docId);
  if (!doc) throw new ApiError(404, 'Document not found');
  // a lesson PDF belongs to its school — no cross-school downloads
  const material = db.prepare('SELECT * FROM ai_materials WHERE id = ?').get(doc.material_id);
  if (materialSchool(material) !== user.school_id) {
    throw new ApiError(403, 'That document belongs to another school');
  }
  const p = path.join(uploadsDir, doc.file);
  if (!fs.existsSync(p)) throw new ApiError(404, 'File missing on disk');
  res.download(p, 'course-explainer.pdf');
  return;
}

// tutor chat — grounded in one course pack
const TUTOR_SYSTEM =
  'You are a friendly school tutor inside a student portal. You ONLY help with questions about the ' +
  'course material provided and general study help around it. Explain at a student level with short paragraphs, ' +
  'concrete examples, and when helpful, numbered steps. Keep answers under ~180 words unless asked for more.';

// the AI mirrors the student's language: Arabic question in, Arabic answer out
const LANG_LINE = 'If the student writes in Arabic, reply in Modern Standard Arabic (clear, simple school Arabic). If they write in English, reply in English.';

// validate + decode an optional chat photo (same rules as the material analyzer)
function parseChatImage(image) {
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/.exec(image || '');
  if (!match) return null;
  return { mime: match[1], data: match[2] };
}

// weak areas for personalization: wrong questions grouped by quiz + recent scores
function weakSpotsProfile(studentId, schoolId) {
  const rows = db
    .prepare(
      `SELECT a.detail, a.score, a.max_score, q.title AS quiz_title, q.kind
         FROM quiz_attempts a JOIN quizzes q ON q.id = a.quiz_id
         JOIN courses c ON c.id = q.course_id
        WHERE a.student_id = ? AND c.school_id = ? ORDER BY a.id DESC LIMIT 20`
    )
    .all(studentId, schoolId);
  const wrong = {};
  const scores = [];
  for (const row of rows) {
    let detail = [];
    try { detail = JSON.parse(row.detail || '[]'); } catch { detail = []; }
    let missed = 0;
    for (const r of detail) {
      if (!r.correct && r.prompt) {
        missed += 1;
        const key = r.prompt.slice(0, 90);
        wrong[key] = wrong[key] || { count: 0, quiz: row.quiz_title };
        wrong[key].count += 1;
      }
    }
    scores.push(`${row.quiz_title} (${row.kind}): ${row.score}/${row.max_score}${missed ? ` — missed ${missed}` : ''}`);
  }
  return { wrong, scores };
}

// repeated identical questions (students re-ask the same doubt a lot) reuse the
// last answer for a few minutes — instant reply, zero extra AI time
const CHAT_CACHE_MS = 10 * 60_000;
const CHAT_CACHE_MAX = 300;
const chatCache = new Map();

function chatLookup(key) {
  const hit = chatCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CHAT_CACHE_MS) {
    chatCache.delete(key);
    return null;
  }
  return hit.answer;
}

function chatRemember(key, answer) {
  chatCache.set(key, { at: Date.now(), answer });
  if (chatCache.size > CHAT_CACHE_MAX) {
    const oldest = chatCache.keys().next().value;
    if (oldest) chatCache.delete(oldest);
  }
}

async function tutorAsk(student, materialId, question, lang = 'en', image = null) {
  if ((!question || !String(question).trim()) && !image) throw new ApiError(400, 'Ask something first!');

  const pack = packDetail(student, materialId); // group/visibility guards run here

  const note = db.prepare('SELECT note FROM learning_notes WHERE student_id = ? ORDER BY id DESC LIMIT 1').get(student.id);
  const { wrong } = weakSpotsProfile(student.id, student.school_id);
  const history = db
    .prepare('SELECT role, text FROM ai_tutor WHERE material_id = ? AND student_id = ? ORDER BY id')
    .all(materialId, student.id);

  const roleLabel = { student: 'Student', ai: 'Tutor' };
  const context = [
    `Lesson: ${pack.pack.title} (subject: ${pack.pack.subject_name || 'school-wide'})`,
    pack.pack.summary ? `Course explainer:\n${pack.pack.summary}` : '',
    pack.pack.keyTopics?.length ? `Key topics: ${pack.pack.keyTopics.join(', ')}` : '',
    note ? `IMPORTANT personalization for THIS student from their teacher: ${note.note}` : '',
    Object.keys(wrong).length
      ? `This student got these wrong recently (connect your explanation to them when relevant): ${Object.entries(wrong).map(([q, w]) => `${q} (×${w.count})`).join(' | ')}`
      : '',
  ].filter(Boolean).join('\n\n');

  const img = parseChatImage(image);
  const parts = [];
  if (img) {
    parts.push({
      text:
        'The student photographed a page (their lesson book, worksheet, or handwritten work — it may be messy ' +
        'handwriting, Arabic or English). Read it carefully, then explain it clearly for this student, ' +
        'connected to the lesson material. ' + (question ? `The student asks: ${question}` : 'Explain the whole page.'),
    });
    parts.push({ inline_data: { mime_type: img.mime, data: img.data } });
    parts.push({ text: `COURSE MATERIAL:\n${context}\n\nRECENT CHAT:\n${history.slice(-8).map((m) => `${roleLabel[m.role]}: ${m.text}`).join('\n') || '(new conversation)'}` });
  } else {
    parts.push({
      text: `COURSE MATERIAL:\n${context}\n\nRECENT CHAT:\n${history.slice(-8).map((m) => `${roleLabel[m.role]}: ${m.text}`).join('\n') || '(new conversation)'}\n\nSTUDENT QUESTION: ${question}`,
    });
  }

  const chatKey = img
    ? null
    : `tutor|${student.id}|${materialId}|${lang}|${String(question || '').trim().toLowerCase()}`;
  let answer = chatKey ? chatLookup(chatKey) : null;
  if (!answer) {
    answer = await gemini.generate(parts, { system: TUTOR_SYSTEM + ' ' + LANG_LINE, maxOutputTokens: 1500 });
    if (chatKey) chatRemember(chatKey, answer);
  }

  const ins = db.prepare('INSERT INTO ai_tutor (material_id, student_id, role, text) VALUES (?, ?, ?, ?)');
  ins.run(materialId, student.id, 'student', String(question || '[sent a photo of a lesson page]').slice(0, 2000));
  ins.run(materialId, student.id, 'ai', answer);

  return { answer };
}

function tutorHistory(studentId, materialId) {
  return db
    .prepare('SELECT role, text, created_at FROM ai_tutor WHERE material_id = ? AND student_id = ? ORDER BY id')
    .all(materialId, studentId);
}

// Course packs: a published material with its homework + exam + PDF panels.

function packQuizzes(materialId, { keys = false, studentId = null } = {}) {
  const out = { homework: null, exam: null, examVariants: 0 };
  const material = db.prepare('SELECT course_id FROM ai_materials WHERE id = ?').get(materialId);
  if (!material?.course_id) return out;

  // every paper of this lesson's course record — the three exam variants included
  const rows = db
    .prepare('SELECT id, title, kind, due_at, reward_points FROM quizzes WHERE course_id = ? ORDER BY id')
    .all(material.course_id);
  const homeworkRow = rows.find((q) => q.kind === 'homework');
  const examRows = rows.filter((q) => q.kind === 'exam');
  out.examVariants = examRows.length;

  const entryFor = (q) => {
    if (!q) return null;
    const questions = keys
      ? questionsWithKeysLike(q.id)
      : db.prepare('SELECT id, prompt, type, options, options_ar, points, diagram, from_book, book_ref, prompt_ar FROM quiz_questions WHERE quiz_id = ? ORDER BY id').all(q.id);
    questions.forEach((one) => {
      if (one.options) {
        try { one.options = JSON.parse(one.options); } catch { one.options = []; }
      } else if ('options' in one) {
        delete one.options;
      }
      if (one.options_ar) {
        try { one.options_ar = JSON.parse(one.options_ar); } catch { one.options_ar = []; }
      } else if ('options_ar' in one) {
        delete one.options_ar;
      }
    });
    return {
      ...q,
      questions,
      attempted: studentId
        ? !!db.prepare('SELECT 1 FROM quiz_attempts WHERE quiz_id = ? AND student_id = ?').get(q.id, studentId)
        : false,
    };
  };

  out.homework = entryFor(homeworkRow);
  // each student sits their own exam variant (stable pick across A/B/C) — no copying
  let exam = examRows[0] || null;
  let variant = examRows.length > 1 ? 'A' : null;
  if (examRows.length > 1 && studentId) {
    exam = examRows[studentId % examRows.length];
    variant = ['A', 'B', 'C'][examRows.indexOf(exam)] || 'A';
  }
  out.exam = entryFor(exam);
  if (out.exam && variant) out.exam.variant = variant;
  return out;
}

function questionsWithKeysLike(quizId) {
  const rows = db.prepare('SELECT id, prompt, answer, type, options, options_ar, points, diagram, from_book, book_ref, prompt_ar FROM quiz_questions WHERE quiz_id = ? ORDER BY id').all(quizId);
  return rows.map((row) => {
    if (row.options) {
      try { row.options = JSON.parse(row.options); } catch { row.options = []; }
    } else {
      delete row.options;
    }
    if (row.options_ar) {
      try { row.options_ar = JSON.parse(row.options_ar); } catch { row.options_ar = []; }
    } else {
      delete row.options_ar;
    }
    return row;
  });
}

// which materials a user may open, by role — always inside their own school
function packScopeWhere(user) {
  if (user.role === 'admin') return { where: ' AND c.school_id = ?', params: [user.school_id] };
  if (user.role === 'teacher') {
    return {
      where:
        ' AND c.school_id = ? AND (m.teacher_id = ? OR c.subject_id IN (SELECT id FROM subjects WHERE teacher_id = ?))',
      params: [user.school_id, user.id, user.id],
    };
  }
  // students see the lessons of their own group's subjects
  return {
    where: ' AND c.subject_id IN (SELECT id FROM subjects WHERE group_id = (SELECT group_id FROM users WHERE id = ?))',
    params: [user.id],
  };
}

function packSummarySnippet(m) {
  let summary = m.summary || '';
  if (!summary) {
    try {
      summary = String(JSON.parse(m.extracted || '{}').summary || '');
    } catch {
      summary = '';
    }
  }
  return summary.slice(0, 180);
}

function listPacks(user) {
  const scope = packScopeWhere(user);
  const rows = db
    .prepare(
      `SELECT m.id, m.title, m.title_ar, m.summary, m.summary_ar, m.extracted, m.created_at, m.course_id, m.subject_id, m.teacher_id,
              c.code AS course_code, c.title AS course_title,
              sub.name AS subject_name, u.name AS teacher_name
         FROM ai_materials m
         JOIN courses c ON c.id = m.course_id
         LEFT JOIN subjects sub ON sub.id = m.subject_id
         LEFT JOIN users u ON u.id = m.teacher_id
        WHERE m.is_course = 1${scope.where}
        ORDER BY m.id DESC`
    )
    .all(...scope.params);
  return rows.map((p) => {
    const t = packQuizzes(p.id, { studentId: user.role === 'student' ? user.id : null });
    p.homework = t.homework;
    p.exam = t.exam;
    // a lesson is completed once the student solved both its homework and its exam
    p.completed = user.role === 'student' ? !!(t.homework?.attempted && t.exam?.attempted) : false;
    p.docs = listDocs(p.id);
    p.mine = p.teacher_id === user.id;
    p.summary = packSummarySnippet(p);
    delete p.extracted;
    delete p.teacher_id;
    return p;
  });
}

function packDetail(user, packId) {
  const scope = packScopeWhere(user);
  const pack = db
    .prepare(
      `SELECT m.*, c.code AS course_code, c.title AS course_title,
              sub.name AS subject_name, u.name AS teacher_name
         FROM ai_materials m
         JOIN courses c ON c.id = m.course_id
         LEFT JOIN subjects sub ON sub.id = m.subject_id
         LEFT JOIN users u ON u.id = m.teacher_id
        WHERE m.id = ? AND m.is_course = 1${scope.where}`
    )
    .get(packId, ...scope.params);
  if (!pack) throw new ApiError(404, 'Course not found');

  const staff = user.role !== 'student';
  const isOwner = staff && (user.role === 'admin' || pack.teacher_id === user.id);

  const panels = packQuizzes(packId, { keys: isOwner, studentId: staff ? null : user.id });
  let doc;
  try {
    doc = JSON.parse(pack.extracted || '{}');
  } catch {
    doc = {};
  }
  pack.keyTopics = Array.isArray(doc.keyTopics) ? doc.keyTopics : [];
  if (!pack.summary) pack.summary = String(doc.summary || '');
  delete pack.extracted;
  delete pack.images;
  delete pack.teacher_id;

  return {
    pack,
    homework: panels.homework,
    exam: panels.exam,
    completed:
      user.role === 'student' ? !!(panels.homework?.attempted && panels.exam?.attempted) : false,
    docs: listDocs(packId),
    isOwner,
  };
}

// ===== General AI assistant: a cross-course study coach for the student =====
const COACH_SYSTEM =
  'You are the student personal study coach inside a school portal. You can see ALL the course ' +
  'packs of the student school, their summaries, the student quiz attempts including which ' +
  'questions they got wrong and their scores, and a WEAKNESS PROFILE of what this student keeps missing. ' +
  'Your job: (1) when asked, explain any topic from their courses at a student level; ' +
  '(2) proactively point out what the student seems weak at — lead study advice with their weakest ' +
  'topics first and be specific about which questions/topics keep tripping them up; ' +
  '(3) when the student sends a photo of a page, read it (printed or messy handwriting, Arabic or English) ' +
  'and explain it, connecting it to their weak areas where relevant; ' +
  '(4) keep answers under ~200 words, concrete, friendly, no markdown symbols. ' +
  'If asked about something outside their courses, gently steer back to their material.';

async function coachAsk(student, question, lang = 'en', image = null) {
  if ((!question || !String(question).trim()) && !image) throw new ApiError(400, 'Ask something first!');

  const packs = listPacks(student); // school scoping runs inside
  const { wrong, scores } = weakSpotsProfile(student.id, student.school_id);
  const note = db.prepare('SELECT note FROM learning_notes WHERE student_id = ? ORDER BY id DESC LIMIT 1').get(student.id);
  const history = db
    .prepare('SELECT role, text FROM ai_coach WHERE student_id = ? ORDER BY id')
    .all(student.id);

  const weakness = Object.keys(wrong).length
    ? `WEAKNESS PROFILE (questions missed, with counts — focus here first):\n${Object.entries(wrong)
        .sort((a, b) => b[1].count - a[1].count)
        .map(([q, w]) => `- "${q}" from ${w.quiz} (missed ×${w.count})`)
        .join('\n')}`
    : 'No wrong answers on record yet — no known weak spots.';
  const recent = scores.length ? `RECENT PAPER RESULTS:\n${scores.map((s) => '- ' + s).join('\n')}` : '';

  const context = [
    packs.length
      ? `THE STUDENT LESSONS:\n${packs.map((p) => `- ${p.title} (${p.subject_name || 'no subject'}, teacher ${p.teacher_name}): ${p.summary || 'no summary yet'}`).join('\n')}`
      : 'The student has no course packs yet — give general study help and encourage them.',
    weakness,
    recent,
    note ? `IMPORTANT personalization from the student teacher: ${note.note}` : '',
  ].filter(Boolean).join('\n\n');

  const img = parseChatImage(image);
  const parts = [];
  if (img) {
    parts.push({
      text:
        'The student photographed a page (lesson book, worksheet, or handwritten notes — possibly messy ' +
        'handwriting, Arabic or English). Read it and explain it clearly for this student. Use the weakness ' +
        'profile: end with one or two sentences on how the page relates to what they should focus on. ' +
        (question ? `The student asks: ${question}` : 'Explain the whole page.'),
    });
    parts.push({ inline_data: { mime_type: img.mime, data: img.data } });
    parts.push({
      text:
        `${context}\n\nRECENT CHAT:\n${history.slice(-8).map((m) => `${m.role === 'student' ? 'Student' : 'Coach'}: ${m.text}`).join('\n') || '(new conversation)'}`,
    });
  } else {
    parts.push({
      text:
        `${context}\n\nRECENT CHAT:\n${history.slice(-8).map((m) => `${m.role === 'student' ? 'Student' : 'Coach'}: ${m.text}`).join('\n') || '(new conversation)'}\n\nSTUDENT MESSAGE: ${question}`,
    });
  }

  const chatKey = img
    ? null
    : `coach|${student.id}|${lang}|${String(question || '').trim().toLowerCase()}`;
  let answer = chatKey ? chatLookup(chatKey) : null;
  if (!answer) {
    answer = await gemini.generate(parts, { system: COACH_SYSTEM + ' ' + LANG_LINE, maxOutputTokens: 1500 });
    if (chatKey) chatRemember(chatKey, answer);
  }

  const ins = db.prepare('INSERT INTO ai_coach (student_id, role, text) VALUES (?, ?, ?)');
  ins.run(student.id, 'student', String(question || '[sent a photo of a page]').slice(0, 2000));
  ins.run(student.id, 'ai', answer);

  return { answer };
}

function coachHistory(studentId) {
  return db
    .prepare('SELECT role, text, created_at FROM ai_coach WHERE student_id = ? ORDER BY id')
    .all(studentId);
}

function coachReset(studentId) {
  db.prepare('DELETE FROM ai_coach WHERE student_id = ?').run(studentId);
  return { cleared: true };
}

module.exports = {
  analyzeCurriculum,
  analyzePdf,
  reviseSummaryWithAi,
  materialForTeacher,
  addQuestion,
  updateSummary,
  approveQuestion,
  editQuestion,
  publishCourse,
  generateExplainerPdf,
  listDocs,
  docStream,
  tutorAsk,
  tutorHistory,
  listPacks,
  packDetail,
  coachAsk,
  coachHistory,
  coachReset,
  adminAssistant,
  executeAdminAction,
};

// ===== Admin AI assistant — natural language → school management actions =====

const ADMIN_SYSTEM = `You are the AI admin assistant for AL Anwar Portal. You help the school admin manage everything.

CRITICAL RULES:
1. ALWAYS look at the CURRENT SCHOOL STATE below to find existing groups, classes, subjects and members by their EXACT names
2. Use the ID from the school state — NEVER invent IDs or create duplicates
3. Only create new groups/classes/subjects when the admin explicitly asks to CREATE something that doesn't exist yet
4. If the admin says "add a subject to Secondary 1", find the group named "Secondary 1" in the state and use its ID — do NOT create a new group
5. Match names case-insensitively and allow partial matches (e.g. "secondary 1" matches "Secondary 1")

Available actions:
- create_group { name } — ONLY when the admin wants a brand new group that doesn't exist
- create_class { group_name, name } — group_name must EXACTLY match a group from the school state
- create_subject { name, group_name } — group_name must EXACTLY match a group from the school state
- create_staff { name, role } — role is "teacher" or "admin", creates account with credentials
- create_student_account { name, group_name?, login_id?, password? } — create a student account (auto-generates user ID and password if not specified)
- create_students_batch { names: [...], group_name? } — create a student account for EVERY name in the list (use when the admin sends a photo of a name list and asks to create the accounts). One account per name, exactly as written.
- set_role { member_name_or_id, role } — find the member by name or login_id from the state
- remove_member { member_name_or_id } — delete the member
- adjust_points { member_name_or_id, amount, reason } — give or take points
- rename_room { room_current_name, new_name }
- create_room { name, audience, group_name?, class_name? }

Examples:
Admin says: "add a subject called Arabic to Secondary 1"
→ {"action":"create_subject","parameters":{"name":"Arabic","group_name":"Secondary 1"},"reply":"Subject Arabic added to Secondary 1."}

Admin says: "make sp-0002 a teacher"
→ {"action":"set_role","parameters":{"member_name_or_id":"sp-0002","role":"teacher"},"reply":"Role updated."}

Admin says: "how many students do I have?"
→ {"action":null,"reply":"Based on the school state, you have X students."}

When they ask a QUESTION, return action=null and answer using the school data.
If a PHOTO is attached, read it first (it may be handwritten, Arabic or English):
- a list of student names + the admin wants accounts → create_students_batch with EVERY name, exactly as written
- a list of teachers/staff → create them with create_staff (one per name, replying with every credential)
- any other document (schedule, price list, report) → summarize it in the reply
Always reply in the same language the admin wrote in.`;

function adminAssistant(admin, { message, history = [], image = null }) {
  if (admin.role !== 'admin') throw new ApiError(403, 'Admins only');

  const groups = db.prepare('SELECT id, name FROM groups ORDER BY name').all();
  const classes = db.prepare('SELECT c.id, c.name, g.name AS group_name FROM classes c JOIN groups g ON g.id = c.group_id ORDER BY c.name').all();
  const subjects = db.prepare('SELECT s.id, s.name, u.name AS teacher_name FROM subjects s LEFT JOIN users u ON u.id = s.teacher_id ORDER BY s.name').all();
  const members = db.prepare("SELECT id, member_no, login_id, name, role FROM users WHERE school_id = ? ORDER BY role, name").all(admin.school_id);
  const rooms = db.prepare('SELECT id, name FROM chat_groups ORDER BY name').all();

  const historyText = history.slice(-6).map((h) => (h.role === 'admin' ? 'Admin' : 'You') + ': ' + (h.message || h.reply || '')).join('\n') || '(new conversation)';

  const context = 'CURRENT SCHOOL STATE:\n'
    + 'Groups: ' + JSON.stringify(groups.map((g) => ({ id: g.id, name: g.name }))) + '\n'
    + 'Classes: ' + JSON.stringify(classes.map((c) => ({ id: c.id, name: c.name, group_name: c.group_name }))) + '\n'
    + 'Subjects: ' + JSON.stringify(subjects.map((s) => ({ id: s.id, name: s.name, group_name: s.group_name, teacher_name: s.teacher_name }))) + '\n'
    + 'Members: ' + JSON.stringify(members.map((m) => ({ id: m.id, login_id: m.login_id, name: m.name, role: m.role }))) + '\n'
    + 'Chat rooms: ' + JSON.stringify(rooms.map((r) => ({ id: r.id, name: r.name }))) + '\n\n'
    + 'ADMIN MESSAGE: ' + (message || '(no text — see the attached photo)') + '\n\n'
    + 'Recent history:\n' + historyText;

  const img = parseChatImage(image);
  const parts = img
    ? [
        { text: 'The admin attached a photo. Read it carefully (handwriting included, Arabic or English) and act on it together with the message below.' },
        { inline_data: { mime_type: img.mime, data: img.data } },
        { text: context },
      ]
    : [{ text: context }];

  return gemini.generateJson(
    parts,
    { system: ADMIN_SYSTEM + '\n\nAlways reply in the same language the admin wrote in.', json: true, maxOutputTokens: 1800 }
  );
}

function resolveMember(admin, nameOrId) {
  const clean = String(nameOrId ?? '').trim().toLowerCase();
  // exact match first
  let member = db
    .prepare('SELECT id, name FROM users WHERE school_id = ? AND (LOWER(login_id) = ? OR LOWER(member_no) = ? OR LOWER(name) = ?)')
    .get(admin.school_id, clean, clean, clean);
  if (member) return member;
  // fuzzy match — handles typos
  member = db
    .prepare("SELECT id, name FROM users WHERE school_id = ? AND (LOWER(name) LIKE ? OR LOWER(login_id) LIKE ?) LIMIT 1")
    .get(admin.school_id, '%' + clean + '%', '%' + clean + '%');
  if (!member) throw new ApiError(404, 'No member found matching "' + nameOrId + '"');
  return member;
}

function resolveGroup(admin, nameOrId) {
  const clean = String(nameOrId ?? '').trim().toLowerCase();
  let group = db.prepare('SELECT id, name FROM groups WHERE school_id = ? AND LOWER(name) = ?').get(admin.school_id, clean);
  if (group) return group;
  group = db.prepare('SELECT id, name FROM groups WHERE school_id = ? AND LOWER(name) LIKE ? LIMIT 1').get(admin.school_id, '%' + clean + '%');
  if (!group) throw new ApiError(404, 'No group found matching "' + nameOrId + '"');
  return group;
}

function resolveSubject(admin, nameOrId) {
  const clean = String(nameOrId ?? '').trim().toLowerCase();
  let subject = db.prepare('SELECT id, name FROM subjects WHERE school_id = 1 AND LOWER(name) = ?').get(clean);
  if (subject) return subject;
  subject = db.prepare('SELECT id, name FROM subjects WHERE school_id = 1 AND LOWER(name) LIKE ? LIMIT 1').get('%' + clean + '%');
  if (!subject) throw new ApiError(404, 'No subject found matching "' + nameOrId + '"');
  return subject;
}

function executeAdminAction(admin, action, params) {
  if (!action) return { reply: params.reply || 'Done.' };
  const groupsSvc = require('./groups.service');
  params = params || {};

  switch (action) {
    case 'create_group': {
      const r = groupsSvc.create(admin, { name: params.name });
      return { reply: 'Group "' + r.group.name + '" created.', data: r };
    }
    case 'create_class': {
      const grp = params.group_name ? resolveGroup(admin, params.group_name) : groupsSvc.assertGroupExists(params.group_id);
      const r = groupsSvc.addClass(admin, grp.id, { name: params.name });
      return { reply: 'Class "' + r.name + '" created in ' + grp.name + '.', data: r };
    }
    case 'create_subject': {
      const subjectSvc = require('./subjects.service');
      const grp = params.group_name ? resolveGroup(admin, params.group_name) : resolveGroup(admin, params.group_id);
      const r = subjectSvc.create(admin, { name: params.name, group_id: grp.id, teacher_id: params.teacher_id });
      return { reply: 'Subject "' + r.subject.name + '" created in ' + grp.name + '.', data: r };
    }
    case 'create_staff': {
      return createStaff(admin, { name: params.name, role: params.role });
    }
    case 'create_student_account': {
      const r = createStudentAccount(admin, params);
      return { reply: 'Student account created — ID: ' + r.loginId + ', password: ' + r.password + '. Parent login: ' + r.parentLoginId + ', password: ' + r.parentPassword, data: r };
    }
    case 'create_students_batch': {
      const names = (Array.isArray(params.names) ? params.names : []).map((n) => String(n).trim()).filter(Boolean);
      if (!names.length) return { reply: 'No names found in the photo — try a clearer photo or type the names.' };
      const results = names.map((name) => createStudentAccount(admin, { ...params, name }));
      const lines = results.map((r, i) => `${i + 1}. ${names[i]} — ID: ${r.loginId}, password: ${r.password} (parent: ${r.parentLoginId} / ${r.parentPassword})`);
      return {
        reply: `Created ${results.length} student accounts from the photo:\n` + lines.join('\n'),
        data: { accounts: results.map((r, i) => ({ name: names[i], ...r })) },
      };
    }
    case 'set_role': {
      const member = resolveMember(admin, params.member_name_or_id || params.member_name || params.member_id);
      return setRole(admin, member.id, params.role);
    }
    case 'remove_member': {
      const member = resolveMember(admin, params.member_name_or_id || params.member_name || params.member_id);
      return kick(admin, member.id);
    }
    case 'adjust_points': {
      const member = resolveMember(admin, params.member_name_or_id || params.member_name || params.member_id);
      return adjustPoints(admin, { user_id: member.id, amount: params.amount, reason: params.reason || 'AI assistant adjustment' });
    }
    case 'rename_room': {
      const messagesSvc = require('./messages.service');
      return messagesSvc.renameRoom(admin, params.room_id, { name: params.new_name });
    }
    case 'create_room': {
      const messagesSvc = require('./messages.service');
      const grp = params.group_name ? resolveGroup(admin, params.group_name) : null;
      return messagesSvc.createRoom(admin, { name: params.name, audience: params.audience || 'group', group_id: grp ? grp.id : null, class_id: params.class_id });
    }
    default:
      return { reply: params.reply || 'Unknown action: ' + action };
  }
}

// kick and setRole and adjustPoints are defined in admin.service — alias them here
function kick(admin, userId) {
  const adminSvc = require('./admin.service');
  return adminSvc.kick(admin, userId);
}

// one student + an auto-created parent account (shared by single + photo-batch creation)
function createStudentAccount(admin, { name, group_name, login_id, password }) {
  if (!name || !String(name).trim()) throw new ApiError(400, 'The student needs a name');
  name = String(name).trim();
  const bcrypt = require('bcryptjs');
  const pw = () => {
    const chars = '23456789ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz';
    const bytes = require('node:crypto').randomBytes(8);
    let out = '';
    for (let i = 0; i < 8; i++) out += chars[bytes[i] % chars.length];
    return out;
  };
  password = password || pw();
  const memberNo = db.nextMemberNo();
  const loginId = login_id || memberNo.toLowerCase();
  const info = db
    .prepare("INSERT INTO users (name, password_hash, role, member_no, login_id, initial_password, school_id) VALUES (?, ?, 'student', ?, ?, ?, 1)")
    .run(name, bcrypt.hashSync(password, 10), memberNo, loginId, password);
  if (group_name) {
    const grp = resolveGroup(admin, group_name);
    db.prepare('UPDATE users SET group_id = ? WHERE id = ?').run(grp.id, info.lastInsertRowid);
  }
  const parentPassword = pw();
  const parentLoginId = memberNo.toLowerCase() + '-p';
  db.prepare("INSERT INTO users (name, password_hash, role, member_no, login_id, initial_password, school_id, child_id) VALUES (?, ?, 'parent', ?, ?, ?, 1, ?)")
    .run('Parent of ' + name, bcrypt.hashSync(parentPassword, 10), db.nextMemberNo(), parentLoginId, parentPassword, info.lastInsertRowid);
  return { id: info.lastInsertRowid, name, loginId, password, parentLoginId, parentPassword };
}

function setRole(admin, userId, role) {
  const adminSvc = require('./admin.service');
  return adminSvc.setRole(admin, userId, role);
}

function adjustPoints(admin, opts) {
  const adminSvc = require('./admin.service');
  return adminSvc.adjustPoints(admin, opts);
}
