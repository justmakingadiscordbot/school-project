// quiz, homework and exam content with strict grading.
const db = require('../db');
const ApiError = require('../utils/ApiError');
const { requireFields } = require('../utils/validators');
const { gradeAttempt } = require('../utils/grading');
const gemini = require('../utils/gemini');
const points = require('./points.service');
const { QUESTION_TYPES, EXAM_QUESTION_COUNT, HOMEWORK_QUESTION_COUNT, AI_GRADE_SHORT } = require('../config/content');
const { mathEquivalent } = require('../utils/mathcheck');
// QUESTION_TYPES now includes 'diagram'
const {
  FULL_MARK_STUDENT_REWARD,
  EXAM_PASS_PERCENT,
} = require('../config/economy');

const KINDS = ['quiz', 'homework', 'exam'];

// options arrive as an array of strings (multiple choice); stored as JSON text
function cleanOptions(type, options) {
  if (type !== 'multiple_choice') return '';
  if (!Array.isArray(options)) throw new ApiError(400, 'Multiple choice needs a list of options');
  const list = options.map((o) => String(o).trim()).filter(Boolean);
  if (list.length < 2 || list.length > 6) throw new ApiError(400, 'Multiple choice needs between 2 and 6 options');
  if (new Set(list.map((o) => o.toLowerCase())).size !== list.length) {
    throw new ApiError(400, 'Multiple-choice options must be different from each other');
  }
  return JSON.stringify(list);
}

// Arabic options mirror the English list; store as JSON text when supplied.
function cleanOptionsAr(optionsAr) {
  if (!optionsAr) return '';
  let list = optionsAr;
  if (typeof list === 'string') {
    try { list = JSON.parse(list); } catch { return ''; }
  }
  if (!Array.isArray(list)) return '';
  const clean = list.map((o) => String(o).trim()).filter(Boolean);
  return clean.length ? JSON.stringify(clean) : '';
}

// validates one incoming question and shapes it for storage
function shapeQuestion(q) {
  requireFields({ prompt: q.prompt, answer: q.answer }, ['prompt', 'answer']);
  const type = q.type || 'short';
  if (!QUESTION_TYPES.includes(type)) throw new ApiError(400, 'Unknown question type');
  const answer = String(q.answer).trim();
  if (type === 'true_false') {
    const norm = answer.toLowerCase();
    if (!['true', 'false'].includes(norm.split('|')[0])) {
      throw new ApiError(400, 'True/false questions answer with the word true or false');
    }
  }
  if (type === 'multiple_choice') {
    let raw = q.options;
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch { raw = null; }
    }
    if (!Array.isArray(raw) || !raw.some((o) => String(o).trim() === answer)) {
      throw new ApiError(400, 'The answer key must be one of the multiple-choice options');
    }
  }
  // diagram JSON rides along for diagram questions (any shape: polygon, lines,
  // arrows, circles, labels…); stored as text, handed to the UI as-is
  let diagram = null;
  if (type === 'diagram' && q.diagram != null) {
    try {
      diagram = JSON.stringify(typeof q.diagram === 'string' ? JSON.parse(q.diagram) : q.diagram);
    } catch {
      throw new ApiError(400, 'The diagram data must be valid JSON');
    }
    if (diagram.length > 8000) throw new ApiError(400, 'The diagram data is too large');
  }
  const fromBook = q.from_book === true || q.from_book === 1 || q.from_book === '1' || q.from_book === 'true';
  return {
    prompt: String(q.prompt).trim(),
    answer,
    options: cleanOptions(type, Array.isArray(q.options) ? q.options : (typeof q.options === 'string' ? (() => { try { return JSON.parse(q.options); } catch { return []; } })() : [])),
    type,
    points: q.points || 1,
    diagram,
    from_book: fromBook ? 1 : 0,
    book_ref: q.book_ref ? String(q.book_ref).trim().slice(0, 160) : null,
    prompt_ar: q.prompt_ar ? String(q.prompt_ar).trim() : null,
    options_ar: cleanOptionsAr(q.options_ar),
  };
}

// options column holds JSON text; hand the UI a plain array (or undefined)
function withOptions(row) {
  if (!row) return row;
  if (row.options) {
    try { row.options = JSON.parse(row.options); } catch { row.options = []; }
  } else if ('options' in row) {
    delete row.options; // short / true_false questions carry no options
  }
  if (row.options_ar) {
    try { row.options_ar = JSON.parse(row.options_ar); } catch { row.options_ar = []; }
  } else if ('options_ar' in row) {
    delete row.options_ar;
  }
  return row;
}

function assertOwnsCourse(teacher, courseId) {
  const course = db.prepare('SELECT id, teacher_id, subject_id, group_id, school_id FROM courses WHERE id = ?').get(courseId);
  if (!course) throw new ApiError(404, 'Course not found');
  if (course.school_id !== teacher.school_id) throw new ApiError(403, 'This course belongs to another school');
  if (teacher.role !== 'admin' && course.teacher_id !== teacher.id) {
    // granted to the subject, or granted to the group the course lives in
    const granted = (course.subject_id != null
      && !!db.prepare('SELECT 1 FROM subjects WHERE id = ? AND teacher_id = ?').get(course.subject_id, teacher.id))
      || (course.group_id != null
      && !!db.prepare('SELECT 1 FROM teacher_groups WHERE teacher_id = ? AND group_id = ?').get(teacher.id, course.group_id));
    if (!granted) throw new ApiError(403, 'You can only manage quizzes for your own courses or assigned subjects');
  }
  return course;
}

function create(teacher, { course_id, title, reward_points = FULL_MARK_STUDENT_REWARD, questions, kind = 'quiz', due_at = null }) {
  requireFields({ course_id, title, questions }, ['course_id', 'title', 'questions']);
  if (!KINDS.includes(kind)) throw new ApiError(400, 'kind must be quiz, homework or exam');
  if (due_at && Number.isNaN(Date.parse(due_at))) throw new ApiError(400, 'due_at must be a valid date/time');
  if (kind !== 'quiz' && !due_at) throw new ApiError(400, 'Homework and exams need a due date');
  if (!Array.isArray(questions) || questions.length === 0) {
    throw new ApiError(400, 'Add at least one question with its answer key');
  }
  // fixed paper sizes: exams are 10 questions, homework is 15
  if (kind === 'exam' && questions.length !== EXAM_QUESTION_COUNT) {
    throw new ApiError(400, `An exam has exactly ${EXAM_QUESTION_COUNT} questions (got ${questions.length})`);
  }
  if (kind === 'homework' && questions.length !== HOMEWORK_QUESTION_COUNT) {
    throw new ApiError(400, `Homework has exactly ${HOMEWORK_QUESTION_COUNT} questions (got ${questions.length})`);
  }
  assertOwnsCourse(teacher, course_id);

  const shaped = questions.map(shapeQuestion);
  // an exam tests understanding from several angles — never one question type repeated
  if (kind === 'exam' && new Set(shaped.map((q) => q.type)).size < 2) {
    throw new ApiError(400, 'An exam needs a mix of question types — include at least two different types (multiple choice, short, equation, diagram…)');
  }

  const tx = db.transaction(() => {
    const info = db
      .prepare("INSERT INTO quizzes (course_id, teacher_id, title, kind, due_at, reward_points) VALUES (?, ?, ?, ?, ?, ?)")
      .run(course_id, teacher.id, title, kind, due_at, reward_points);
    const qIns = db.prepare(
      'INSERT INTO quiz_questions (quiz_id, prompt, answer, options, type, points, diagram, from_book, book_ref, prompt_ar, options_ar) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const q of shaped) {
      qIns.run(info.lastInsertRowid, q.prompt, q.answer, q.options, q.type, q.points, q.diagram ?? null,
        q.from_book, q.book_ref, q.prompt_ar, q.options_ar);
    }
    return info.lastInsertRowid;
  });

  const quizId = tx();
  return get(quizId);
}

function get(id) {
  const quiz = db
    .prepare('SELECT q.*, c.code AS course_code, u.name AS teacher_name FROM quizzes q JOIN courses c ON c.id = q.course_id JOIN users u ON u.id = q.teacher_id WHERE q.id = ?')
    .get(id);
  if (!quiz) throw new ApiError(404, 'Quiz not found');
  return quiz;
}

// For students: questions without the answer keys
function questionsForStudent(quizId) {
  return db
    .prepare('SELECT id, prompt, type, options, points, diagram, from_book, book_ref, prompt_ar, options_ar FROM quiz_questions WHERE quiz_id = ? ORDER BY id')
    .all(quizId)
    .map(withOptions);
}

// For the quiz's author/admin: includes answer keys
function questionsWithKeys(quizId) {
  return db
    .prepare('SELECT id, prompt, answer, type, options, points, diagram, from_book, book_ref, prompt_ar, options_ar FROM quiz_questions WHERE quiz_id = ? ORDER BY id')
    .all(quizId)
    .map(withOptions);
}

// The strict-marking attempt engine — instant result, zero subjectivity.
async function take(student, quizId, answers) {
  const quiz = get(quizId);
  const course = db
    .prepare(
      'SELECT c.school_id, c.group_id, sub.group_id AS subject_group FROM courses c LEFT JOIN subjects sub ON sub.id = c.subject_id WHERE c.id = ?'
    )
    .get(quiz.course_id);
  if (!course || course.school_id !== student.school_id) {
    throw new ApiError(403, 'This course belongs to another school');
  }
  const meGroup = db.prepare('SELECT group_id FROM users WHERE id = ?').get(student.id)?.group_id;
  const effectiveGroup = course.subject_group ?? course.group_id;
  if (!meGroup || meGroup !== effectiveGroup) {
    throw new ApiError(403, 'This lesson belongs to another group of students');
  }

  // Homework & exams close at their deadline
  if (quiz.due_at && new Date(quiz.due_at).getTime() < Date.now()) {
    throw new ApiError(403, `${quiz.kind === 'exam' ? 'This exam' : 'This homework'} closed on ${new Date(quiz.due_at).toLocaleString()}`);
  }

  const already = db.prepare('SELECT id FROM quiz_attempts WHERE quiz_id = ? AND student_id = ?').get(quizId, student.id);
  if (already) throw new ApiError(409, 'You already completed this quiz');

  const questions = questionsWithKeys(quizId);
  const { score: strictScore, maxScore, results } = gradeAttempt(questions, answers);

  // Meaning pass: typed answers the strict key missed get one batched AI check.
  // The grader understands multiple valid solution forms — "x = 5" vs "5",
  // fraction vs decimal, a different-but-equivalent method's result, misspelled
  // words, Arabic-Indic digits — so a student is never punished for phrasing.
  let score = strictScore;
  if (AI_GRADE_SHORT) {
    const typed = ['short', 'complete', 'equation', 'diagram'];
    const misses = results
      .map((r, i) => ({ r, i }))
      .filter(({ r, i }) => !r.correct && typed.includes(questions[i].type));
    if (misses.length) {
      try {
        const listing = misses
          .map(({ r, i }) => `{"index": ${i}, "question": ${JSON.stringify(questions[i].prompt)}, "key": ${JSON.stringify(questions[i].answer)}, "student": ${JSON.stringify(r.given)}}`)
          .join(',\n');
        const verdicts = await gemini.generateJson(
          [{
            text:
              'These are school quiz answers the student missed under exact matching. ' +
              'For each, decide if the student answer is MATHEMATICALLY OR FACTUALLY CORRECT against the accepted key. ' +
              'Accept freely when: it is the same value written differently (x=5 vs 5, fraction vs decimal, √25, 10/2, ' +
              'different units of the same measure, Arabic-Indic digits ٠١٢٣٤٥٦٧٨٩, minor spelling slips); ' +
              'it expresses the same idea in other words; or it is the correct result of a DIFFERENT valid solution method. ' +
              'Reject when the value is actually wrong, facts are off, or the answer contradicts the question. ' +
              'Be fair to a student who solved it their own way — grade the result, not the handwriting of the method. ' +
              'Return STRICT JSON: {"verdicts": [{"index": <given index>, "equivalent": true|false}]}\n' +
              `[${listing}]`,
          }],
          { system: 'You are a fair, mathematically sharp exam grader. You accept every correct form of the right answer and nothing else. Output only JSON.', maxOutputTokens: 1600 }
        );
        for (const v of verdicts?.verdicts || []) {
          const hit = misses.find((m) => m.i === v.index);
          if (hit && v.equivalent === true) {
            hit.r.correct = true;
            hit.r.earned = hit.r.value;
            hit.r.aiGraded = true; // accepted for meaning, not exact wording
            score += hit.r.value;
          }
        }
      } catch {
        // AI unavailable → the strict mark stands
      }
    }
  }
  const fullMarks = maxScore > 0 && score === maxScore;
  const percent = maxScore ? (score / maxScore) * 100 : 0;

  // Exams always record the result in the gradebook (teacher sees class average)
  if (quiz.kind === 'exam') {
    db.prepare('INSERT INTO grades (student_id, course_id, score, max_score, term) VALUES (?, ?, ?, ?, ?)')
      .run(student.id, quiz.course_id, score, maxScore, 'T1');
  }

  let earned = 0;
  const passes =
    quiz.kind === 'exam' ? percent >= EXAM_PASS_PERCENT : fullMarks;
  if (passes) {
    // student reward for passing — the teacher economy no longer exists
    earned = quiz.reward_points;
    points.grant(student.id, earned, 'exam_reward', `Passed: ${quiz.title}`);
  }

  const info = db
    .prepare('INSERT INTO quiz_attempts (quiz_id, student_id, score, max_score, full_marks, earned_points, detail) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(quizId, student.id, score, maxScore, fullMarks ? 1 : 0, earned, JSON.stringify(results));

  // Learning-preference note from the teacher (helps tailor feedback per student)
  const learningNote = db
    .prepare('SELECT note FROM learning_notes WHERE student_id = ? ORDER BY id DESC LIMIT 1')
    .get(student.id);

  return {
    attemptId: info.lastInsertRowid,
    score,
    maxScore,
    percent: Math.round(percent),
    passed: passes,
    fullMarks,
    earnedPoints: earned,
    balance: points.balance(student.id),
    results,
    learningTip: learningNote?.note || null,
  };
}

function listByCourse(courseId) {
  return db
    .prepare(
      `SELECT q.*, c.code AS course_code,
              (SELECT COUNT(*) FROM quiz_questions qq WHERE qq.quiz_id = q.id) AS question_count
         FROM quizzes q JOIN courses c ON c.id = q.course_id
        WHERE q.course_id = ? ORDER BY q.created_at DESC`
    )
    .all(courseId);
}

function listAll(student) {
  // staff see their slice by subject; students see every quiz of their school's subjects
  const rows = db
    .prepare(
      `SELECT q.id, q.title, q.kind, q.due_at, q.reward_points, q.created_at, c.code AS course_code,
              (SELECT COUNT(*) FROM quiz_questions qq WHERE qq.quiz_id = q.id) AS question_count,
              (SELECT COUNT(*) FROM quiz_attempts a WHERE a.quiz_id = q.id AND a.student_id = ?) AS attempted
         FROM quizzes q JOIN courses c ON c.id = q.course_id
        WHERE c.school_id = ? AND (? = 'admin'
               OR c.subject_id IN (SELECT id FROM subjects WHERE teacher_id = ? AND ? = 'teacher')
               OR c.subject_id IN (SELECT id FROM subjects WHERE group_id = (SELECT group_id FROM users WHERE id = ?)))
        ORDER BY q.created_at DESC`
    )
    .all(student.id, student.school_id, student.role, student.id, student.role, student.id);
  return rows;
}

function attempts(studentId) {
  return db
    .prepare(
      `SELECT a.*, q.title AS quiz_title, c.code AS course_code FROM quiz_attempts a
         JOIN quizzes q ON q.id = a.quiz_id JOIN courses c ON c.id = q.course_id
        WHERE a.student_id = ? ORDER BY a.created_at DESC`
    )
    .all(studentId);
}


// check a single practice answer against the key — server-side so students never
// see the raw key, but get instant feedback. Layers: exact key → math equivalence
// → one AI meaning check (accepts every correct form of the right answer).
async function checkAnswer(student, quizId, questionIndex, answer) {
  const quiz = get(quizId);
  const course = db.prepare('SELECT school_id FROM courses WHERE id = ?').get(quiz.course_id);
  if (!course || course.school_id !== student.school_id) {
    throw new ApiError(403, 'This course belongs to another school');
  }
  const questions = questionsWithKeys(quizId);
  const q = questions[questionIndex];
  if (!q) throw new ApiError(404, 'Question not found');

  const norm = (t) => String(t ?? '').toLowerCase().trim().replace(/[.,;:!?"'`()\[\]{}]/g, '').replace(/\s+/g, ' ');
  const keyAlt = String(q.answer || '').split('|').map((k) => norm(k)).filter(Boolean);
  const given = norm(answer);
  let correct = keyAlt.includes(given);
  if (q.type === 'true_false') {
    const isTrue = ['true', 't', 'yes', 'y'].includes(given);
    const isFalse = ['false', 'f', 'no', 'n'].includes(given);
    correct = keyAlt.includes(isTrue ? 'true' : isFalse ? 'false' : given);
  }
  if (!correct && q.type !== 'multiple_choice' && q.type !== 'true_false' && given && AI_GRADE_SHORT) {
    correct = keyAlt.some((k) => mathEquivalent(k, given));
  }
  if (!correct && q.type !== 'multiple_choice' && q.type !== 'true_false' && given && AI_GRADE_SHORT) {
    try {
      const verdict = await gemini.generateJson(
        [{
          text:
            'School quiz question. Decide if the student answer is correct against the accepted key.\n' +
            `Question: ${JSON.stringify(q.prompt)}\nAccepted key: ${JSON.stringify(q.answer)}\nStudent answer: ${JSON.stringify(given)}\n` +
            'Accept every correct form of the right answer: same value written differently (x=5 vs 5, fraction vs decimal, ' +
            '√25, different units of the same measure, Arabic-Indic digits, minor spelling slips), same idea in other words, ' +
            'or the correct result of a DIFFERENT valid solution method. Reject wrong values or wrong facts. ' +
            'If the student answer is wrong, also give ONE short sentence on what went wrong and how to solve it correctly. ' +
            'Return STRICT JSON: {"equivalent": true|false, "explanation": "short sentence or empty"}',
        }],
        { system: 'You are a fair, mathematically sharp exam grader. Output only JSON.', maxOutputTokens: 900 }
      );
      if (verdict?.equivalent === true) correct = true;
      const explanation = String(verdict?.explanation || '').trim();
      return { correct, key: q.answer, questionIndex, ...(explanation && !correct ? { explanation } : {}) };
    } catch {
      // AI unavailable → the deterministic mark stands
    }
  }
  return { correct, key: q.answer, questionIndex };
}

// the student photographs their handwritten answer — the AI reads the writing
// (messy handwriting, Arabic or English both fine) and grades what it reads
async function checkAnswerPhoto(student, quizId, questionIndex, image) {
  const quiz = get(quizId);
  const course = db.prepare('SELECT school_id FROM courses WHERE id = ?').get(quiz.course_id);
  if (!course || course.school_id !== student.school_id) {
    throw new ApiError(403, 'This course belongs to another school');
  }
  const questions = questionsWithKeys(quizId);
  const q = questions[questionIndex];
  if (!q) throw new ApiError(404, 'Question not found');
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/.exec(image || '');
  if (!match) throw new ApiError(400, 'Send the answer photo as a base64 image (png/jpeg/webp)');

  try {
    const out = await gemini.generateJson(
      [
        {
          text:
            'A student answered a quiz question by hand on paper and photographed it. ' +
            'Read their handwriting (it may be messy — do your best, Arabic or English both possible), ' +
            'transcribe what they wrote, then grade it against the accepted key.\n' +
            `Question: ${JSON.stringify(q.prompt)}\nAccepted key: ${JSON.stringify(q.answer)}\n` +
            'Accept every correct form of the right answer: different notation, fraction vs decimal, units, ' +
            'Arabic-Indic digits, a different valid solution method that reaches the right result. ' +
            'Reject only genuinely wrong values. ' +
            'Return STRICT JSON: {"read": "what the student wrote, transcribed", "correct": true|false, ' +
            '"explanation": "if wrong: one short sentence on the mistake and the correct way"}',
        },
        { inline_data: { mime_type: match[1], data: match[2] } },
      ],
      { system: 'You are an expert at reading messy handwritten schoolwork and a fair, mathematically sharp grader. Output only JSON.', maxOutputTokens: 900 }
    );
    return {
      correct: out?.correct === true,
      read: String(out?.read || '').trim(),
      key: q.answer,
      questionIndex,
      ...(out?.explanation && out?.correct !== true ? { explanation: String(out.explanation).trim() } : {}),
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(502, 'Could not read the photo right now — try again');
  }
}

// After a homework/exam: AI explains each wrong answer — what the student likely
// did wrong, and the correct step-by-step solution. Cached on the attempt.
async function analyzeAttempt(student, attemptId) {
  const attempt = db.prepare('SELECT * FROM quiz_attempts WHERE id = ?').get(attemptId);
  if (!attempt || attempt.student_id !== student.id) throw new ApiError(404, 'Attempt not found');
  const wrong = (JSON.parse(attempt.detail || '[]') || [])
    .map((r, i) => ({ ...r, index: i }))
    .filter((r) => !r.correct);
  if (!wrong.length) return { items: [] };
  if (attempt.analysis) {
    try { return { items: JSON.parse(attempt.analysis) }; } catch { /* regenerate */ }
  }

  const items = wrong.map((r) => ({
    index: r.index,
    question: r.prompt,
    studentAnswer: r.given || '(blank)',
    correctAnswer: r.key || '(unknown)',
  }));
  let analysis = [];
  try {
    const out = await gemini.generateJson(
      [{
        text:
          'A student finished a school quiz. For EVERY wrong answer below, act like a patient math tutor:\n' +
          '1. "why" — one or two sentences on what the student MOST LIKELY did wrong given their answer\n' +
          '(wrong formula, arithmetic slip, misunderstood the question, wrong step order…).\n' +
          '2. "steps" — the correct solution spelled out step by step, numbered (1. 2. 3.), ' +
          'short and student-friendly; show the method so they can redo it themselves. ' +
          'If the same idea has several valid methods, teach the clearest one.\n' +
          `Wrong answers: ${JSON.stringify(items)}\n` +
          'Return STRICT JSON: {"items": [{"index": <given index>, "why": "...", "steps": "..."}]}',
      }],
      { system: 'You are a skilled school tutor for math, physics and every other subject. Output only JSON.', maxOutputTokens: 6000 }
    );
    analysis = (Array.isArray(out?.items) ? out.items : [])
      .filter((it) => items.some((w) => w.index === it.index))
      .map((it) => ({ index: it.index, why: String(it.why || '').trim(), steps: String(it.steps || '').trim() }));
    db.prepare('UPDATE quiz_attempts SET analysis = ? WHERE id = ?').run(JSON.stringify(analysis), attemptId);
  } catch {
    // AI unavailable — the caller shows the plain review instead
  }
  return { items: analysis };
}

// "Rethink my answer": the student disputes one graded question (maybe the AI
// misread their method). A fresh AI look at the original question + their answer,
// optionally with a photo of their written work or a short note. If the regrade
// overturns the mark, the attempt score (and gradebook/points for exams) updates.
async function rethinkAnswer(student, attemptId, index, { note = '', image = null } = {}) {
  const attempt = db.prepare('SELECT * FROM quiz_attempts WHERE id = ?').get(attemptId);
  if (!attempt || attempt.student_id !== student.id) throw new ApiError(404, 'Attempt not found');
  const detail = JSON.parse(attempt.detail || '[]');
  const r = detail[index];
  if (!r) throw new ApiError(404, 'Question not found in this attempt');
  const already = JSON.parse(attempt.rethought || '[]');
  if (already.includes(index)) {
    throw new ApiError(409, 'You already rethought this answer — one recheck per question');
  }

  const quiz = get(attempt.quiz_id);
  const questions = questionsWithKeys(quiz.id);
  const q = questions[index];
  if (!q) throw new ApiError(404, 'Question not found');

  const parts = [{
    text:
      'REGRADE REQUEST. A student believes their graded answer was actually correct (perhaps the ' +
      'grader missed their method or misread their writing). Look at it fresh and grade FAIRLY but ' +
      'STRICTLY — accept a different valid solution method or notation when the result is right; ' +
      'do not accept a wrong value.\n' +
      `Question: ${JSON.stringify(q.prompt)}\nAccepted key: ${JSON.stringify(q.answer)}\n` +
      `Student's answer (as recorded): ${JSON.stringify(r.given || '(blank)')}\n` +
      (note ? `Student's explanation of their method: ${JSON.stringify(String(note).slice(0, 600))}\n` : '') +
      'Return STRICT JSON: {"overturn": true|false, "explanation": "two sentences: what you decided and why"}',
  }];
  if (image) {
    const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/.exec(image || '');
    if (!match) throw new ApiError(400, 'Send the work photo as a base64 image (png/jpeg/webp)');
    parts.push({ inline_data: { mime_type: match[1], data: match[2] } });
  }

  const verdict = await gemini.generateJson(parts, {
    system: 'You are a fair, mathematically sharp examiner doing a second look at a disputed school answer. Output only JSON.',
    maxOutputTokens: 500,
  });
  const overturned = verdict?.overturn === true;
  const explanation = String(verdict?.explanation || '').trim();

  already.push(index);
  if (!overturned) {
    db.prepare('UPDATE quiz_attempts SET rethought = ? WHERE id = ?').run(JSON.stringify(already), attemptId);
    return { overturned: false, explanation: explanation || 'We re-checked it — the original mark stands.', score: attempt.score, maxScore: attempt.max_score };
  }

  // overturned: patch the attempt (score, marks, detail) and the gradebook when it is an exam
  r.correct = true;
  r.earned = r.value;
  r.aiGraded = true;
  r.rethought = true;
  const newScore = detail.reduce((s, x) => s + (x.correct ? x.earned : 0), 0);
  const maxScore = detail.reduce((s, x) => s + x.value, 0);
  const fullMarks = newScore === maxScore;
  const percent = maxScore ? (newScore / maxScore) * 100 : 0;
  const passes = quiz.kind === 'exam' ? percent >= EXAM_PASS_PERCENT : fullMarks;
  let granted = attempt.earned_points;
  if (passes && !attempt.earned_points) {
    points.grant(student.id, quiz.reward_points, 'exam_reward', `Regrade passed: ${quiz.title}`);
    granted = quiz.reward_points;
  }

  db.transaction(() => {
    db.prepare('UPDATE quiz_attempts SET score = ?, max_score = ?, full_marks = ?, earned_points = ?, detail = ?, rethought = ? WHERE id = ?')
      .run(newScore, maxScore, fullMarks ? 1 : 0, granted, JSON.stringify(detail), JSON.stringify(already), attemptId);
    if (quiz.kind === 'exam') {
      // the exam's gradebook row was written at submit time — keep it in sync
      db.prepare('UPDATE grades SET score = ?, max_score = ? WHERE id = (SELECT id FROM grades WHERE student_id = ? AND course_id = ? ORDER BY id DESC LIMIT 1)')
        .run(newScore, maxScore, student.id, quiz.course_id);
    }
  })();

  return { overturned: true, explanation: explanation || 'You were right — the mark is updated.', score: newScore, maxScore, percent: Math.round(percent), passed: passes };
}

module.exports = { create, get, checkAnswer, checkAnswerPhoto, analyzeAttempt, rethinkAnswer, shapeQuestion, questionsForStudent, questionsWithKeys, take, listByCourse, listAll, attempts };
