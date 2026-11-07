// mounts every feature module under /api.
const express = require('express');

const authRoutes = require('./auth.routes');
const schoolsRoutes = require('./schools.routes');
const subjectsRoutes = require('./subjects.routes');
const studentsRoutes = require('./students.routes');
const coursesRoutes = require('./courses.routes');
const gradesRoutes = require('./grades.routes');
const announcementsRoutes = require('./announcements.routes');
const dashboardRoutes = require('./dashboard.routes');
const groupsRoutes = require('./groups.routes');
const quizzesRoutes = require('./quizzes.routes');
const pointsRoutes = require('./points.routes');
const marketRoutes = require('./market.routes');
const messagesRoutes = require('./messages.routes');
const adminRoutes = require('./admin.routes');
const aiRoutes = require('./ai.routes');

const router = express.Router();

router.use('/auth', authRoutes);
router.use('/schools', schoolsRoutes);
router.use('/subjects', subjectsRoutes);
router.use('/students', studentsRoutes);
router.use('/courses', coursesRoutes);
router.use('/grades', gradesRoutes);
router.use('/announcements', announcementsRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/groups', groupsRoutes);
router.use('/quizzes', quizzesRoutes);
router.use('/points', pointsRoutes);
router.use('/market', marketRoutes);
router.use('/messages', messagesRoutes);
router.use('/admin', adminRoutes);
router.use('/ai', aiRoutes);

module.exports = router;
