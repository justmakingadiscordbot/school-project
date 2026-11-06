// endpoints for every Gemini-powered feature.
const express = require('express');
const service = require('../services/ai.service');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();

// Curriculum analysis (teacher uploads photos, Gemini reads them)
router.post(
  '/lessons/:id/analyze',
  authRequired,
  requireRole('teacher', 'admin'),
  (req, res, next) => {
    service.analyzeCurriculum(req.user, req.params.id, req.body.images).then((r) => res.status(201).json(r)).catch(next);
  }
);

router.get('/materials/:id', authRequired, requireRole('teacher', 'admin'), (req, res) => {
  res.json(service.materialForTeacher(req.params.id));
});

// Question review: approve / edit, then publish the approved set as a quiz
router.post('/questions/:id/approve', authRequired, requireRole('teacher', 'admin'), (req, res) => {
  res.json(service.approveQuestion(req.user, req.params.id));
});

router.patch('/questions/:id', authRequired, requireRole('teacher', 'admin'), (req, res) => {
  res.json(service.editQuestion(req.user, req.params.id, req.body));
});

router.post('/materials/:id/publish', authRequired, requireRole('teacher', 'admin'), (req, res) => {
  res.status(201).json(service.publish(req.user, req.params.id, req.body));
});

// One-button course publish: homework + exam + explainer PDF + course pack flag
router.post(
  '/materials/:id/publish-course',
  authRequired,
  requireRole('teacher', 'admin'),
  (req, res, next) => {
    Promise.resolve(service.publishCourse(req.user, req.params.id, req.body))
      .then((r) => res.status(201).json(r))
      .catch(next);
  }
);

// Course packs the signed-in user may open
router.get('/course-packs', authRequired, (req, res) => {
  try {
    res.json(service.listPacks(req.user));
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

router.get('/course-packs/:id', authRequired, (req, res) => {
  try {
    res.json(service.packDetail(req.user, req.params.id));
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

// PDF explainer
router.post('/materials/:id/pdf', authRequired, requireRole('teacher', 'admin'), (req, res, next) => {
  service.generateExplainerPdf(req.user, req.params.id).then((r) => res.status(201).json(r)).catch(next);
});

router.get('/materials/:id/docs', authRequired, requireRole('teacher', 'admin'), (req, res) => {
  res.json(service.listDocs(req.params.id));
});

router.get('/docs/:id/download', authRequired, (req, res) => {
  try {
    service.docStream(req.user, req.params.id, res);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

// tutor chat (anchors the analysis context when a specific pack is open)
router.post('/lessons/:id/tutor', authRequired, requireRole('student'), (req, res, next) => {
  service.tutorAsk(req.user, req.params.id, req.body.question, req.query.material ? Number(req.query.material) : null)
    .then((r) => res.json(r)).catch(next);
});

router.get('/lessons/:id/tutor', authRequired, requireRole('student'), (req, res) => {
  res.json(service.tutorHistory(req.user.id, req.params.id));
});

module.exports = router;
