// application entry point.
// Serves the /api routes AND the website from /public on the same server.
const path = require('node:path');
const express = require('express');

const config = require('./config');
const apiRoutes = require('./routes');
const { logger } = require('./middleware/logger');
const { errorHandler, notFound } = require('./middleware/errors');
const { bruteGuard } = require('./middleware/ratelimit');
const seed = require('./db/seed');

const app = express();

app.disable('x-powered-by');
// basic hardening headers on every response
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-XSS-Protection', '0'); // modern browsers: rely on CSP-style discipline, not the legacy auditor
  next();
});
// a teacher may upload a very large PDF (up to 5,000 pages). The browser sends
// the file as RAW BYTES (application/pdf), never as a base64 data URL — that
// alone used to double a 60 MB book into a 160 MB string and crash the tab.
app.use('/api/ai/materials/analyze-pdf', express.raw({ type: () => true, limit: '110mb' }));
// photo uploads arrive as base64 data URLs inside JSON — several phone photos
// blow past the default 100kb body limit long before the handlers see them.
// The teacher analyzer gets a tighter cap: the browser shrinks photos first, so
// anything over this is a mistake and must not be buffered into RAM.
app.use('/api/ai/materials/analyze', express.json({ limit: '14mb' }));
app.use(express.json({ limit: '25mb' }));
app.use(logger);
// slow down credential stuffing on the auth endpoints
app.use('/api/auth/login', bruteGuard({ windowMs: 15 * 60_000, max: 20 }));
app.use('/api/auth/register', bruteGuard({ windowMs: 60 * 60_000, max: 30 }));

// API
app.use('/api', apiRoutes);

// Website (public folder)
const publicDir = path.join(__dirname, '..', 'public');
// the project presentation is its own standalone site — clean URL, no portal chrome
app.get('/presentation', (_req, res) => {
  res.sendFile(path.join(publicDir, 'presentation.html'));
});
// short cache (60s): repeat tab switches reuse HTML/CSS/JS instantly instead of
// revalidating every file (that round trip was the visible pause), while edits
// still reach users within a minute
app.use(express.static(publicDir, {
  setHeaders: (res) => res.setHeader('Cache-Control', 'public, max-age=60'),
}));

// 404 + errors (must be after all routes)
app.use(notFound);
app.use(errorHandler);

// Seed demo data if the database is empty (or on forced reset)
if (config.db.reset) seed.resetAndSeed();
else seed.seedIfEmpty();

app.listen(config.port, () => {
  console.log(`\n🏫 AL Anwar Portal running`);
  console.log(`   Website: http://localhost:${config.port}`);
  console.log(`   API:     http://localhost:${config.port}/api`);
  console.log(`   Admin login: admin / admin123\n`);
});

// A stray rejection from one AI request must never take the whole portal down
// for every class — log it and keep serving.
process.on('unhandledRejection', (err) => {
  console.error('[unhandledRejection]', err && err.message ? err.message : err);
});
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err && err.stack ? err.stack : err);
});
