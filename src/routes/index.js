// routes/index.js — mounts every feature module under /api.
const express = require('express');

const authRoutes = require('./auth.routes');
const studentsRoutes = require('./students.routes');
const coursesRoutes = require('./courses.routes');
const gradesRoutes = require('./grades.routes');
const announcementsRoutes = require('./announcements.routes');
const dashboardRoutes = require('./dashboard.routes');
const lessonsRoutes = require('./lessons.routes');
const quizzesRoutes = require('./quizzes.routes');
const pointsRoutes = require('./points.routes');
const marketRoutes = require('./market.routes');
const giftsRoutes = require('./gifts.routes');
const messagesRoutes = require('./messages.routes');
const adminRoutes = require('./admin.routes');
const aiRoutes = require('./ai.routes');
const classesRoutes = require('./classes.routes');

const router = express.Router();

router.use('/auth', authRoutes);
router.use('/students', studentsRoutes);
router.use('/courses', coursesRoutes);
router.use('/grades', gradesRoutes);
router.use('/announcements', announcementsRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/lessons', lessonsRoutes);
router.use('/quizzes', quizzesRoutes);
router.use('/points', pointsRoutes);
router.use('/market', marketRoutes);
router.use('/gifts', giftsRoutes);
router.use('/messages', messagesRoutes);
router.use('/admin', adminRoutes);
router.use('/ai', aiRoutes);
router.use('/classes', classesRoutes);

module.exports = router;
