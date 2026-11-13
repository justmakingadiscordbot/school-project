// quiz, homework and exam content with strict grading.
const db = require('../db');
const ApiError = require('../utils/ApiError');
const { requireFields } = require('../utils/validators');
const { gradeAttempt } = require('../utils/grading');
const gemini = require('../utils/gemini');
const points = require('./points.service');
const { QUESTION_TYPES, EXAM_QUESTION_COUNT, HOMEWORK_QUESTION_COUNT, AI_GRADE_SHORT } = require('../config/content');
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
  return {
    prompt: String(q.prompt).trim(),
    answer,
    options: cleanOptions(type, Array.isArray(q.options) ? q.options : (typeof q.options === 'string' ? (() => { try { return JSON.parse(q.options); } catch { return []; } })() : [])),
    type,
    points: q.points || 1,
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
  // fixed paper sizes: exams are 5 questions, homework is 15
  if (kind === 'exam' && questions.length !== EXAM_QUESTION_COUNT) {
    throw new ApiError(400, `An exam has exactly ${EXAM_QUESTION_COUNT} questions (got ${questions.length})`);
  }
  if (kind === 'homework' && questions.length !== HOMEWORK_QUESTION_COUNT) {
    throw new ApiError(400, `Homework has exactly ${HOMEWORK_QUESTION_COUNT} questions (got ${questions.length})`);
  }
  assertOwnsCourse(teacher, course_id);

  const shaped = questions.map(shapeQuestion);

  const tx = db.transaction(() => {
    const info = db
      .prepare("INSERT INTO quizzes (course_id, teacher_id, title, kind, due_at, reward_points) VALUES (?, ?, ?, ?, ?, ?)")
      .run(course_id, teacher.id, title, kind, due_at, reward_points);
    const qIns = db.prepare(
      'INSERT INTO quiz_questions (quiz_id, prompt, answer, options, type, points) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (const q of shaped) {
      qIns.run(info.lastInsertRowid, q.prompt, q.answer, q.options, q.type, q.points);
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
    .prepare('SELECT id, prompt, type, options, points FROM quiz_questions WHERE quiz_id = ? ORDER BY id')
    .all(quizId)
    .map(withOptions);
}

// For the quiz's author/admin: includes answer keys
function questionsWithKeys(quizId) {
  return db
    .prepare('SELECT id, prompt, answer, type, options, points FROM quiz_questions WHERE quiz_id = ? ORDER BY id')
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

  // Meaning pass: typed answers the strict key missed get one batched AI check —
  // a different wording of the same idea earns the point. AI trouble keeps the strict mark.
  let score = strictScore;
  if (AI_GRADE_SHORT) {
    const misses = results
      .map((r, i) => ({ r, i }))
      .filter(({ r, i }) => !r.correct && questions[i].type === 'short');
    if (misses.length) {
      try {
        const listing = misses
          .map(({ r, i }) => `{"index": ${i}, "question": ${JSON.stringify(questions[i].prompt)}, "key": ${JSON.stringify(questions[i].answer)}, "student": ${JSON.stringify(r.given)}}`)
          .join(',\n');
        const verdicts = await gemini.generateJson(
          [{
            text:
              'These are short-answer quiz questions the student missed under exact matching. ' +
              'For each, decide if the student answer carries the SAME MEANING as the accepted key ' +
              '(different wording, spelling fixed, extra polite filler, synonyms are OK; ' +
              'wrong facts, opposite meaning, or missing the point are NOT). ' +
              'Return STRICT JSON: {"verdicts": [{"index": <given index>, "equivalent": true|false}]}\n' +
              `[${listing}]`,
          }],
          { system: 'You are a fair, strict exam grader. Judge meaning, not wording. Output only JSON.' }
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
// see the raw key, but get instant feedback
function checkAnswer(student, quizId, questionIndex, answer) {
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

  return { correct, key: q.answer, questionIndex };
}

module.exports = { create, get, checkAnswer, shapeQuestion, questionsForStudent, questionsWithKeys, take, listByCourse, listAll, attempts };
