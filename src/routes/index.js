// routes/index.js — mounts every feature module under /api.
const express = require('express');

const authRoutes = require('./auth.routes');
const studentsRoutes = require('./students.routes');
const coursesRoutes = require('./courses.routes');
const gradesRoutes = require('./grades.routes');
const announcementsRoutes = require('./announcements.routes');
const dashboardRoutes = require('./dashboard.routes');

const router = express.Router();

router.use('/auth', authRoutes);
router.use('/students', studentsRoutes);
router.use('/courses', coursesRoutes);
router.use('/grades', gradesRoutes);
router.use('/announcements', announcementsRoutes);
router.use('/dashboard', dashboardRoutes);

module.exports = router;
