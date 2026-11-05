// quizzes.routes — create, browse, take (strict AI grading), boost rewards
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

// Students sit the quiz → instant strict grading
router.post('/:id/attempts', authRequired, requireRole('student'), (req, res) => {
  res.status(201).json(service.take(req.user, req.params.id, req.body.answers));
});

// Teacher spends points to raise the student reward for this quiz
router.post('/:id/boost', authRequired, requireRole('teacher', 'admin'), (req, res) => {
  res.status(201).json(service.boost(req.user, req.params.id, req.body.points));
});

module.exports = router;
