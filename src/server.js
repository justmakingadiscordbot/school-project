// application entry point.
// Serves the /api routes AND the website from /public on the same server.
const path = require('node:path');
const express = require('express');

const config = require('./config');
const apiRoutes = require('./routes');
const { logger } = require('./middleware/logger');
const { errorHandler, notFound } = require('./middleware/errors');
const seed = require('./db/seed');

const app = express();

app.disable('x-powered-by');
app.use(express.json());
app.use(logger);

// API
app.use('/api', apiRoutes);

// Website (public folder)
const publicDir = path.join(__dirname, '..', 'public');
app.use(express.static(publicDir));
// Canva-exported login page works under its original deploy path
app.use('/your-paragraph-text', express.static(path.join(publicDir, 'login-canva')));

// 404 + errors (must be after all routes)
app.use(notFound);
app.use(errorHandler);

// Seed demo data if the database is empty (or on forced reset)
if (config.db.reset) seed.resetAndSeed();
else seed.seedIfEmpty();

app.listen(config.port, () => {
  console.log(`\n🏫 School Portal running`);
  console.log(`   Website: http://localhost:${config.port}`);
  console.log(`   API:     http://localhost:${config.port}/api`);
  console.log(`   Demo login: admin@school.edu / admin123\n`);
});
