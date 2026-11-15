// Central configuration — reads environment variables once.
// Teammates: the .env file is committed (private repo); copy .env.example for a fresh machine.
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
  ai: {
    geminiKey: process.env.GEMINI_API_KEY || '',
    geminiKeys: [process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_2, process.env.GEMINI_API_KEY_3, process.env.GEMINI_API_KEY_4].filter(Boolean),
    // gemini-1.5-* is retired on new Google accounts; 3.5-flash is the fast current-gen default
    geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash',
    uploadsDir: 'data/uploads',
  },
};

module.exports = config;
