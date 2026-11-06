// material analysis, question publishing, pdf explainers, tutor.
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

// helpers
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

// 1. Analyze curriculum photos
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
    .prepare('INSERT INTO ai_materials (lesson_id, course_id, teacher_id, images, extracted, summary) VALUES (?, ?, ?, ?, ?, ?)')
    .run(
      lessonId,
      lesson.course_id,
      teacher.id,
      JSON.stringify(parsed.map((p) => ({ file: p.file, mime: p.mime }))),
      JSON.stringify({ summary, keyTopics, questions }),
      summary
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

// 2. Review & publish proposed questions as a real quiz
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

// One-button course publish: chosen questions split into homework + exam,
// an explainer PDF is written, and the material becomes a course pack.
async function publishCourse(user, materialId, {
  title,
  reward_points = 2,
  homework_due_at = null,
  exam_due_at = null,
  homework_question_ids = null,
  exam_question_ids = null,
}) {
  const material = db.prepare('SELECT * FROM ai_materials WHERE id = ?').get(materialId);
  if (!material) throw new ApiError(404, 'Material not found');
  assertOwn(user, material);
  if (material.is_course) throw new ApiError(409, 'This material is already a published course');
  if (!title || !String(title).trim()) throw new ApiError(400, 'Give the course a title');
  title = String(title).trim();

  const chosenFor = (ids, label) => {
    let list;
    if (Array.isArray(ids) && ids.length) {
      const uniq = [...new Set(ids.map(Number).filter(Number.isInteger))];
      list = uniq
        .map((qe) => db.prepare('SELECT id, status, prompt, answer, points FROM ai_questions WHERE material_id = ? AND id = ?').get(materialId, qe))
        .filter(Boolean);
    } else {
      list = db
        .prepare("SELECT id, status, prompt, answer, points FROM ai_questions WHERE material_id = ? AND status = 'approved' ORDER BY id")
        .all(materialId);
    }
    if (!list.length) throw new ApiError(400, `Assign at least one question to the ${label}`);
    if (list.some((qe) => qe.status !== 'pending')) {
      throw new ApiError(409, `Some ${label} questions are already published`);
    }
    return list;
  };

  const homework = chosenFor(homework_question_ids, 'homework');
  const exam = chosenFor(exam_question_ids, 'exam');
  const dup = homework.filter((h) => exam.some((e) => e.id === h.id));
  if (dup.length) throw new ApiError(409, 'A question cannot be in both the homework and the exam');

  getLessonWithCourse(material.lesson_id);
  const day = (n) => new Date(Date.now() + n * 864e5 - new Date().getTimezoneOffset() * 60000).toISOString();
  const hwDue = homework_due_at && !Number.isNaN(Date.parse(homework_due_at)) ? new Date(homework_due_at).toISOString() : day(7);
  const exDue = exam_due_at && !Number.isNaN(Date.parse(exam_due_at)) ? new Date(exam_due_at).toISOString() : day(14);

  const hwQuiz = quizzes.create(user, {
    course_id: material.course_id,
    title: `${title} — Homework`,
    reward_points,
    questions: homework,
    kind: 'homework',
    due_at: hwDue,
  });
  const exQuiz = quizzes.create(user, {
    course_id: material.course_id,
    title: `${title} — Exam`,
    reward_points,
    questions: exam,
    kind: 'exam',
    due_at: exDue,
  });
  const all = [...homework, ...exam];
  const marks = all.map(() => '?').join(',');
  db.prepare(`UPDATE ai_questions SET status = 'published' WHERE id IN (${marks})`).run(...all.map((q) => q.id));
  db.prepare('UPDATE ai_questions SET quiz_id = ? WHERE id IN (' + homework.map(() => '?').join(',') + ')').run(hwQuiz.id, ...homework.map((q) => q.id));
  db.prepare('UPDATE ai_questions SET quiz_id = ? WHERE id IN (' + exam.map(() => '?').join(',') + ')').run(exQuiz.id, ...exam.map((q) => q.id));
  db.prepare('UPDATE ai_materials SET is_course = 1, title = ? WHERE id = ?').run(title, materialId);

  // Explainer PDF fits the course panel; a failed call does not undo the publish.
  let pdf = null;
  try {
    pdf = await generateExplainerPdf(user, materialId);
  } catch {
    pdf = null;
  }

  return {
    courseId: materialId,
    title,
    homework: { quizId: hwQuiz.id, questions: homework.length, due_at: hwDue },
    exam: { quizId: exQuiz.id, questions: exam.length, due_at: exDue },
    pdf,
  };
}

// 3. PDF explainer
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

// tutor chat
const TUTOR_SYSTEM =
  'You are a friendly school tutor inside a student portal. You ONLY help with lesson-related questions ' +
  'and general study help for the given lesson. Explain at a student level with short paragraphs, ' +
  'concrete examples, and when helpful, numbered steps. Keep answers under ~180 words unless asked for more.';

async function tutorAsk(student, lessonId, question, materialId = null) {
  const lesson = getLessonWithCourse(lessonId);
  const enrolled = db.prepare('SELECT 1 FROM enrollments WHERE student_id = ? AND course_id = ?')
    .get(student.id, lesson.course_id);
  if (!enrolled) throw new ApiError(403, 'Enroll in the course before chatting with its tutor');
  if (!question || !String(question).trim()) throw new ApiError(400, 'Ask something first!');

  const material = materialId
    ? db.prepare('SELECT extracted, summary FROM ai_materials WHERE id = ? AND lesson_id = ?').get(materialId, lessonId)
    : db.prepare('SELECT extracted, summary FROM ai_materials WHERE lesson_id = ? ORDER BY id DESC').get(lessonId);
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

// Course packs: a published material with its homework + exam + PDF panels.

function packQuizzes(materialId, { keys = false, studentId = null } = {}) {
  const rows = db
    .prepare(
      `SELECT q.id, q.title, q.kind, q.due_at, q.reward_points
         FROM ai_questions aq JOIN quizzes q ON q.id = aq.quiz_id
        WHERE aq.material_id = ? AND aq.status = 'published'
        ORDER BY q.id`
    )
    .all(materialId);
  const seen = new Set();
  const out = { homework: null, exam: null };
  for (const q of rows) {
    if (seen.has(q.id)) continue;
    seen.add(q.id);
    const questions = keys
      ? questionsWithKeysLike(q.id)
      : db.prepare('SELECT id, prompt, points FROM quiz_questions WHERE quiz_id = ? ORDER BY id').all(q.id);
    const entry = {
      ...q,
      questions,
      attempted: studentId
        ? !!db.prepare('SELECT 1 FROM quiz_attempts WHERE quiz_id = ? AND student_id = ?').get(q.id, studentId)
        : false,
    };
    if (q.kind === 'homework' && !out.homework) out.homework = entry;
    if (q.kind === 'exam' && !out.exam) out.exam = entry;
  }
  return out;
}

function questionsWithKeysLike(quizId) {
  return db.prepare('SELECT id, prompt, answer, points FROM quiz_questions WHERE quiz_id = ? ORDER BY id').all(quizId);
}

function listPacks(user) {
  const staff = user.role !== 'student';
  const where = staff
    ? (user.role === 'admin' ? 'WHERE m.is_course = 1' : 'WHERE m.is_course = 1 AND m.teacher_id = ?')
    : `WHERE m.is_course = 1 AND EXISTS (
         SELECT 1 FROM enrollments e WHERE e.course_id = m.course_id AND e.student_id = ?
       )`;
  const rows = db
    .prepare(
      `SELECT m.id, m.title, m.summary, m.created_at, m.course_id,
              c.code AS course_code, c.title AS course_title, l.title AS lesson_title
         FROM ai_materials m
         JOIN lessons l ON l.id = m.lesson_id
         JOIN courses c ON c.id = m.course_id
         ${where}
        ORDER BY m.id DESC`
    )
    .all(...(staff ? (user.role === 'admin' ? [] : [user.id]) : [user.id]));
  return rows.map((p) => {
    const t = packQuizzes(p.id, { studentId: staff ? null : user.id });
    p.homework = t.homework;
    p.exam = t.exam;
    p.docs = listDocs(p.id);
    let summary = p.summary || '';
    if (!summary) {
      try {
        summary = String(JSON.parse(p.extracted || '{}').summary || '');
      } catch {
        summary = '';
      }
    }
    p.summary = summary.slice(0, 180);
    return p;
  });
}

function packDetail(user, packId) {
  const pack = db
    .prepare(
      `SELECT m.*, c.code AS course_code, c.title AS course_title, l.title AS lesson_title
         FROM ai_materials m
         JOIN lessons l ON l.id = m.lesson_id
         JOIN courses c ON c.id = m.course_id
        WHERE m.id = ? AND m.is_course = 1`
    )
    .get(packId);
  if (!pack) throw new ApiError(404, 'Course not found');

  const staff = user.role !== 'student';
  const isOwner = staff && (user.role === 'admin' || pack.teacher_id === user.id);
  if (!staff) {
    const enrolled = db.prepare('SELECT 1 FROM enrollments WHERE student_id = ? AND course_id = ?').get(user.id, pack.course_id);
    if (!enrolled) throw new ApiError(403, 'Enroll in this course before opening it');
  }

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

  return {
    pack,
    homework: panels.homework,
    exam: panels.exam,
    docs: listDocs(packId),
    isOwner,
  };
}

module.exports = {
  analyzeCurriculum,
  materialForTeacher,
  approveQuestion,
  editQuestion,
  publish,
  publishCourse,
  generateExplainerPdf,
  listDocs,
  docStream,
  tutorAsk,
  tutorHistory,
  listPacks,
  packDetail,
};
