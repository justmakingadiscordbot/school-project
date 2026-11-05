// Central configuration — reads environment variables once.
// Teammates: copy .env.example to .env to customize locally.
require('dotenv').config();

const config = {
  env: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 3000,
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-do-not-use-in-production',
  db: {
    file: process.env.DB_FILE || 'data/school.sqlite',
    reset: process.env.DB_RESET === 'true',
  },
  seed: {
    onStart: process.env.SEED_ON_START !== 'false',
  },
};

module.exports = config;
