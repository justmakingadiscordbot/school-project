// ai.service.js — the Gemini intelligence layer:
//   1. Teachers upload curriculum photos → Gemini reads & understands them
//   2. Gemini proposes quiz questions → teacher reviews → publishes as a real quiz
//   3. Gemini writes a full PDF explainer of the material
//   4. Students chat with the AI tutor about any lesson
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const db = require('../db');
const ApiError = require('../utils/ApiError');
const gemini = require('../utils/gemini');
const { buildPdf } = require('../utils/pdf');
const config = require('../config');
const quizzes = require('./quizzes.service');

const uploadsDir = path.resolve(__dirname, '../..', config.ai.uploadsDir);

// ---------- helpers ----------

function getLessonWithCourse(lessonId) {
  const lesson = db
    .prepare(
      `SELECT l.*, c.title AS course_title, c.code AS course_code, c.teacher_id AS course_teacher_id
         FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.id = ?`
    )
    .get(lessonId);
  if (!lesson) throw new ApiError(404, 'Lesson not found');
  return lesson;
}

function assertOwn(user, lesson) {
  if (user.role !== 'admin' && lesson.teacher_id !== user.id) {
    throw new ApiError(403, 'Only the lesson author or an admin can manage AI material here');
  }
}

const ANALYZE_SYSTEM =
  'You are an expert curriculum analyst for a school portal. You read photos of curriculum ' +
  'material (textbook pages, syllabi, worksheets) and extract its content precisely. ' +
  'You also author fair quiz questions whose answer keys are unambiguous and factual.';

// ---------- 1. Analyze curriculum photos ----------

async function analyzeCurriculum(teacher, lessonId, images = []) {
  if (!Array.isArray(images) || images.length === 0) {
    throw new ApiError(400, 'Upload at least one photo of the curriculum material');
  }
  if (images.length > 8) throw new ApiError(400, 'Up to 8 photos per analysis — split big curricula');

  const lesson = getLessonWithCourse(lessonId);
  assertOwn(teacher, lesson);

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

  const prompt =
    `Lesson: "${lesson.title}" (course ${lesson.course_code} — ${lesson.course_title}).\n` +
    'These are photos of the curriculum material for this lesson. Read every bit of text. ' +
    'Return STRICT JSON with exactly this shape:\n' +
    '{"summary": "a clear 2-4 paragraph explanation of the whole material for teachers",\n' +
    ' "keyTopics": ["topic"],\n' +
    ' "questions": [{"prompt": "...", "answer": "short factual answer key; use | for accepted alternatives", "points": 1}]}\n' +
    'Write 5-7 questions of mixed difficulty (some recall, some understanding). Answers must be short.';

  const out = await gemini.generateJson(
    [{ text: prompt }, ...parsed.map((p) => ({ inline_data: { mime_type: p.mime, data: p.data } }))],
    { system: ANALYZE_SYSTEM }
  );

  const summary = String(out.summary || '').trim();
  const keyTopics = Array.isArray(out.keyTopics) ? out.keyTopics.slice(0, 12) : [];
  const questions = (Array.isArray(out.questions) ? out.questions : []).filter((q) => q?.prompt && q?.answer);

  const info = db
    .prepare('INSERT INTO ai_materials (lesson_id, course_id, teacher_id, images, extracted) VALUES (?, ?, ?, ?, ?)')
    .run(
      lessonId,
      lesson.course_id,
      teacher.id,
      JSON.stringify(parsed.map((p) => ({ file: p.file, mime: p.mime }))),
      JSON.stringify({ summary, keyTopics, questions })
    );

  const qIns = db.prepare(
    "INSERT INTO ai_questions (material_id, course_id, prompt, answer, points, status, created_by) VALUES (?, ?, ?, ?, ?, 'pending', ?)"
  );
  const qIds = questions.map((q) =>
    qIns.run(info.lastInsertRowid, lesson.course_id, q.prompt, q.answer, q.points || 1, teacher.id).lastInsertRowid
  );

  return {
    materialId: info.lastInsertRowid,
    summary,
    keyTopics,
    questions: questions.map((q, i) => ({ id: qIds[i], prompt: q.prompt, answer: q.answer, points: q.points || 1, status: 'pending' })),
  };
}

function materialForTeacher(materialId) {
  const m = db.prepare('SELECT * FROM ai_materials WHERE id = ?').get(materialId);
  if (!m) throw new ApiError(404, 'Material not found');
  m.questions = db
    .prepare('SELECT id, prompt, answer, points, status FROM ai_questions WHERE material_id = ? ORDER BY id')
    .all(materialId);
  m.docs = db.prepare('SELECT id, kind, file, created_at FROM ai_docs WHERE material_id = ? ORDER BY id').all(materialId);
  m.images = JSON.parse(m.images || '[]');
  return m;
}

// ---------- 2. Review & publish proposed questions as a real quiz ----------

function approveQuestion(user, questionId) {
  const q = db.prepare("SELECT * FROM ai_questions WHERE id = ? AND status = 'pending'").get(questionId);
  if (!q) throw new ApiError(404, 'Pending question not found');
  const material = db.prepare('SELECT * FROM ai_materials WHERE id = ?').get(q.material_id);
  assertOwn(user, material);

  db.prepare("UPDATE ai_questions SET status = 'approved' WHERE id = ?").run(questionId);
  return { id: questionId, status: 'approved' };
}

function editQuestion(user, questionId, { prompt, answer, points }) {
  const q = db.prepare("SELECT * FROM ai_questions WHERE id = ? AND status != 'published'").get(questionId);
  if (!q) throw new ApiError(404, 'Editable question not found');
  const material = db.prepare('SELECT * FROM ai_materials WHERE id = ?').get(q.material_id);
  assertOwn(user, material);

  db.prepare('UPDATE ai_questions SET prompt = ?, answer = ?, points = ? WHERE id = ?')
    .run(prompt || q.prompt, answer || q.answer, points || q.points, questionId);
  return { id: questionId, updated: true };
}

function publish(user, materialId, { title, reward_points = 2, kind = 'quiz', due_at = null, question_ids = null }) {
  const material = db.prepare('SELECT * FROM ai_materials WHERE id = ?').get(materialId);
  if (!material) throw new ApiError(404, 'Material not found');
  assertOwn(user, material);

  // Teacher picks exactly which questions go into this homework/test (slot picker in the UI)
  let chosen;
  if (Array.isArray(question_ids) && question_ids.length) {
    const ids = question_ids.map(Number).filter(Number.isInteger);
    chosen = ids
      .map((id) => db.prepare('SELECT id, prompt, answer, points FROM ai_questions WHERE material_id = ? AND id = ?').get(materialId, id))
      .filter(Boolean);
  } else {
    chosen = db
      .prepare("SELECT id, prompt, answer, points FROM ai_questions WHERE material_id = ? AND status = 'approved' ORDER BY id")
      .all(materialId);
  }
  if (!chosen.length) throw new ApiError(400, 'Pick at least one question to publish');
  const lesson = getLessonWithCourse(material.lesson_id);

  const quiz = quizzes.create(user, {
    course_id: material.course_id,
    title,
    reward_points,
    questions: chosen,
    kind,
    due_at,
  });
  const marks = chosen
    .map(() => '?')
    .join(',');
  db.prepare(`UPDATE ai_questions SET status = 'published', quiz_id = ? WHERE id IN (${marks})`).run(
    quiz.id,
    ...chosen.map((q) => q.id)
  );
  return { quizId: quiz.id, kind: quiz.kind, published: chosen.length, quiz };
}

// ---------- 3. PDF explainer ----------

async function generateExplainerPdf(user, materialId) {
  const material = db.prepare('SELECT * FROM ai_materials WHERE id = ?').get(materialId);
  if (!material) throw new ApiError(404, 'Material not found');
  assertOwn(user, material);
  const lesson = getLessonWithCourse(material.lesson_id);

  const doc = await gemini.generateJson(
    [
      {
        text:
          `Material title: "${lesson.title}" (course ${lesson.course_code}).\n` +
          'Here is the analyzed curriculum material:\n' +
          (material.extracted || '') + '\n\n' +
          'Write a complete, student-friendly explainer document that teaches EVERY part of this material. ' +
          'Return STRICT JSON:\n' +
          '{"title": "short document title", "sections": [{"heading": "...", "paragraphs": ["..."], "bullets": ["..."]}]}\n' +
          'Use 4-7 sections. Every topic from the material must be explained simply, with worked examples where sensible.',
      },
    ],
    { system: 'You write school explainer documents: clear, thorough, exam-oriented, friendly.' }
  );

  const result = await buildPdf(
    {
      title: doc.title || lesson.title,
      sections: Array.isArray(doc.sections) ? doc.sections : [],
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
  const p = path.join(uploadsDir, doc.file);
  if (!fs.existsSync(p)) throw new ApiError(404, 'File missing on disk');
  res.download(p, `lesson-explainer.pdf`);
  return;
}

// ---------- 4. Student AI tutor ----------

const TUTOR_SYSTEM =
  'You are a friendly school tutor inside a student portal. You ONLY help with lesson-related questions ' +
  'and general study help for the given lesson. Explain at a student level with short paragraphs, ' +
  'concrete examples, and when helpful, numbered steps. Keep answers under ~180 words unless asked for more.';

async function tutorAsk(student, lessonId, question) {
  const lesson = getLessonWithCourse(lessonId);
  const enrolled = db.prepare('SELECT 1 FROM enrollments WHERE student_id = ? AND course_id = ?')
    .get(student.id, lesson.course_id);
  if (!enrolled) throw new ApiError(403, 'Enroll in the course before chatting with its AI tutor');
  if (!question || !String(question).trim()) throw new ApiError(400, 'Ask something first!');

  const material = db.prepare('SELECT extracted FROM ai_materials WHERE lesson_id = ? ORDER BY id DESC').get(lessonId);
  const note = db.prepare('SELECT note FROM learning_notes WHERE student_id = ? ORDER BY id DESC LIMIT 1').get(student.id);
  const history = db
    .prepare("SELECT role, text FROM ai_tutor WHERE lesson_id = ? AND student_id = ? ORDER BY id")
    .all(lessonId, student.id);

  const roleLabel = { student: 'Student', ai: 'Tutor' };
  const context = [
    `Lesson: ${lesson.title} (course ${lesson.course_code})`,
    lesson.type === 'written' ? `Lesson text:\n${lesson.content}` : `Lesson is a video: ${lesson.content}`,
    lesson.notes ? `Teacher notes: ${lesson.notes}` : '',
    lesson.summary ? `Lesson summary: ${lesson.summary}` : '',
    material?.extracted ? `Curriculum analysis (from photos):\n${material.extracted.slice(0, 6000)}` : '',
    note ? `IMPORTANT personalization for THIS student from their teacher: ${note.note}` : '',
  ].filter(Boolean).join('\n\n');

  const parts = [
    { text: `LESSON MATERIAL:\n${context}\n\nRECENT CHAT:\n${history.slice(-8).map((m) => `${roleLabel[m.role]}: ${m.text}`).join('\n') || '(new conversation)'}\n\nSTUDENT QUESTION: ${question}` },
  ];

  const answer = await gemini.generate(parts, { system: TUTOR_SYSTEM });

  const ins = db.prepare('INSERT INTO ai_tutor (lesson_id, student_id, role, text) VALUES (?, ?, ?, ?)');
  ins.run(lessonId, student.id, 'student', String(question).slice(0, 2000));
  ins.run(lessonId, student.id, 'ai', answer);

  return { answer };
}

function tutorHistory(studentId, lessonId) {
  return db
    .prepare('SELECT role, text, created_at FROM ai_tutor WHERE lesson_id = ? AND student_id = ? ORDER BY id')
    .all(lessonId, studentId);
}

module.exports = {
  analyzeCurriculum,
  materialForTeacher,
  approveQuestion,
  editQuestion,
  publish,
  generateExplainerPdf,
  listDocs,
  docStream,
  tutorAsk,
  tutorHistory,
};
