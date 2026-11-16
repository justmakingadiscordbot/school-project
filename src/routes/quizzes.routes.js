// create, browse, take (strict answer-key grading)
const express = require('express');
const service = require('../services/quizzes.service');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/', authRequired, (req, res) => res.json(service.listAll(req.user)));

router.get('/mine/attempts', authRequired, requireRole('student'), (req, res) => {
  res.json(service.attempts(req.user.id));
});

router.get('/course/:courseId', authRequired, (req, res) => res.json(service.listByCourse(req.params.courseId)));

router.post('/', authRequired, requireRole('teacher', 'admin'), (req, res) => {
  res.status(201).json(service.create(req.user, req.body));
});

// Answer keys are protected — students get prompts only
router.get('/:id', authRequired, (req, res) => {
  const quiz = service.get(req.params.id);
  if (req.user.role === 'teacher') {
    // Teacher sees own quizzes WITH keys; staff teaching others' course still can't peek
    return res.json({ ...quiz, questions: quiz.teacher_id === req.user.id ? service.questionsWithKeys(quiz.id) : service.questionsForStudent(quiz.id) });
  }
  if (req.user.role === 'admin') {
    return res.json({ ...quiz, questions: service.questionsWithKeys(quiz.id) });
  }
  res.json({ ...quiz, questions: service.questionsForStudent(quiz.id) });
});

// Practice mode: check one answer at a time (server-side evaluation — exact key,
// math equivalence, then a fair AI meaning check)
router.post('/:id/check-answer', authRequired, requireRole('student'), async (req, res, next) => {
  try {
    res.json(await service.checkAnswer(req.user, req.params.id, req.body.questionIndex, req.body.answer));
  } catch (err) {
    next(err);
  }
});

// Practice mode with pen and paper: the student photographs their handwritten
// answer; the AI reads the writing and grades what it reads
router.post('/:id/check-answer-photo', authRequired, requireRole('student'), async (req, res, next) => {
  try {
    res.json(await service.checkAnswerPhoto(req.user, req.params.id, req.body.questionIndex, req.body.image));
  } catch (err) {
    next(err);
  }
});

// Students sit the quiz → strict grading + an AI meaning pass for typed answers
router.post('/:id/attempts', authRequired, requireRole('student'), async (req, res, next) => {
  try {
    res.status(201).json(await service.take(req.user, req.params.id, req.body.answers));
  } catch (err) {
    next(err);
  }
});

// After handing in: why each wrong answer was wrong + the correct steps
router.post('/attempts/:attemptId/analyze', authRequired, requireRole('student'), async (req, res, next) => {
  try {
    res.json(await service.analyzeAttempt(req.user, req.params.attemptId));
  } catch (err) {
    next(err);
  }
});

// Dispute one graded answer — a fresh AI regrade; can overturn the mark
router.post('/attempts/:attemptId/rethink', authRequired, requireRole('student'), async (req, res, next) => {
  try {
    res.json(await service.rethinkAnswer(req.user, req.params.attemptId, req.body.index, {
      note: req.body.note,
      image: req.body.image,
    }));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
