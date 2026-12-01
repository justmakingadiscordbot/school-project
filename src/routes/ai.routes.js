// endpoints for every AI-powered feature: analyze → review → publish course.
const express = require('express');
const service = require('../services/ai.service');
const { authRequired, requireRole } = require('../middleware/auth');

const router = express.Router();
const staffOnly = [authRequired, requireRole('teacher', 'admin')];

// Curriculum analysis (teacher uploads photos for their subject, Gemini reads them)
router.post('/materials/analyze', ...staffOnly, (req, res, next) => {
  service
    .analyzeCurriculum(req.user, Number(req.body.subject_id), req.body.images)
    .then((r) => res.status(201).json(r))
    .catch(next);
});

// Large PDF → one named lesson: up to 5,000 pages, teacher must give the scope.
// The file arrives as raw bytes (express.raw) and the scope rides in the query
// string; an old client may still post a base64 data URL, which also works.
router.post('/materials/analyze-pdf', ...staffOnly, (req, res, next) => {
  let raw = req.body;
  // older app builds still send JSON { pdf: "data:application/pdf;base64,…" }
  if (Buffer.isBuffer(raw) && raw[0] === 0x7b) {
    try { raw = JSON.parse(raw.toString('utf8')); } catch { /* keep the bytes */ }
  }
  const meta = Buffer.isBuffer(raw) ? req.query : { ...req.query, ...(raw || {}) };
  const payload = { ...meta, pdf: Buffer.isBuffer(raw) ? raw : raw?.pdf };
  service
    .analyzePdf(req.user, Number(meta.subject_id), payload)
    .then((r) => res.status(201).json(r))
    .catch(next);
});

// Teacher rewrites the summary in natural language; manual edits stay available.
router.post('/materials/:id/summary-ai', ...staffOnly, (req, res, next) => {
  service
    .reviseSummaryWithAi(req.user, Number(req.params.id), req.body)
    .then((r) => res.json(r))
    .catch(next);
});

router.get('/materials/:id', authRequired, requireRole('teacher', 'admin'), (req, res, next) => {
  try {
    res.json(service.materialForTeacher(Number(req.params.id)));
  } catch (err) {
    next(err);
  }
});

// Teacher authors a question by hand into the draft pool
router.post('/materials/:id/questions', ...staffOnly, (req, res, next) => {
  try {
    res.status(201).json(service.addQuestion(req.user, Number(req.params.id), req.body));
  } catch (err) {
    next(err);
  }
});

// Teacher reshapes the material summary (feeds the course Explanation panel)
router.patch('/materials/:id', ...staffOnly, (req, res, next) => {
  try {
    res.json(service.updateSummary(req.user, Number(req.params.id), req.body));
  } catch (err) {
    next(err);
  }
});

// Question review: approve / edit, then publish the approved set as a quiz
router.post('/questions/:id/approve', authRequired, requireRole('teacher', 'admin'), (req, res) => {
  res.json(service.approveQuestion(req.user, req.params.id));
});

router.patch('/questions/:id', authRequired, requireRole('teacher', 'admin'), (req, res) => {
  res.json(service.editQuestion(req.user, req.params.id, req.body));
});

// One-button course publish: homework + exam + explainer PDF + course pack flag
router.post('/materials/:id/publish-course', ...staffOnly, (req, res, next) => {
  Promise.resolve(service.publishCourse(req.user, Number(req.params.id), req.body))
    .then((r) => res.status(201).json(r))
    .catch(next);
});

// Regenerate the explainer PDF on demand
router.post('/materials/:id/pdf', ...staffOnly, (req, res, next) => {
  service.generateExplainerPdf(req.user, Number(req.params.id), { force: req.body?.force === true })
    .then((r) => res.json(r)).catch(next);
});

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
    res.json(service.packDetail(req.user, Number(req.params.id)));
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

// tutor chat + history (per course pack, students only) — accepts an optional photo
// of a lesson page which the AI reads and explains with personalization
router.post('/materials/:id/tutor', authRequired, requireRole('student'), (req, res, next) => {
  service.tutorAsk(req.user, Number(req.params.id), req.body.question, req.body.lang, req.body.image).then((r) => res.json(r)).catch(next);
});

router.get('/materials/:id/tutor', authRequired, requireRole('student'), (req, res, next) => {
  try {
    res.json(service.tutorHistory(req.user.id, Number(req.params.id)));
  } catch (err) {
    next(err);
  }
});

// general AI assistant: cross-course coach for the student (weak spots + what to
// study) — also accepts a photo of a page to read and explain
router.post('/coach', authRequired, requireRole('student'), (req, res, next) => {
  service.coachAsk(req.user, req.body.question, req.body.lang, req.body.image).then((r) => res.json(r)).catch(next);
});

router.get('/coach', authRequired, requireRole('student'), (req, res) => {
  res.json(service.coachHistory(req.user.id));
});

router.delete('/coach', authRequired, requireRole('student'), (req, res) => {
  res.json(service.coachReset(req.user.id));
});

// PDF documents
router.get('/docs/:id/download', authRequired, (req, res, next) => {
  try {
    service.docStream(req.user, Number(req.params.id), res);
  } catch (err) {
    next(err);
  }
});


// admin AI assistant — natural language school management
router.post('/admin-assistant', ...staffOnly, (req, res, next) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admins only' });
  service.adminAssistant(req.user, req.body).then((r) => res.json(r)).catch(next);
});

router.post('/admin-assistant/execute', ...staffOnly, (req, res, next) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admins only' });
  try {
    const r = service.executeAdminAction(req.user, req.body.action, req.body.params || {});
    res.json(r);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
