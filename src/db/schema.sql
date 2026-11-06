-- Database schema for the student portal. Loaded once on startup.

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'student'
                CHECK (role IN ('admin', 'teacher', 'student')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS courses (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  code       TEXT NOT NULL UNIQUE,
  title      TEXT NOT NULL,
  credits    INTEGER NOT NULL DEFAULT 3,
  teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS enrollments (
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id  INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  PRIMARY KEY (student_id, course_id)
);

CREATE TABLE IF NOT EXISTS grades (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id  INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  score      REAL NOT NULL,
  max_score  REAL NOT NULL DEFAULT 100,
  term       TEXT NOT NULL DEFAULT 'T1'
             CHECK (term IN ('T1', 'T2', 'T3')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS announcements (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  author_id  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_grades_student ON grades(student_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_course ON enrollments(course_id);

-- ===================== Learning & economy modules =====================

-- Lessons (video or written) published by teachers for a course
CREATE TABLE IF NOT EXISTS lessons (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id   INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  teacher_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  type        TEXT NOT NULL CHECK (type IN ('video', 'written')),
  -- video: the embed/watch URL; written: the full lesson text
  content     TEXT NOT NULL,
  notes       TEXT NOT NULL DEFAULT '',
  summary     TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Students following (subscribing to) a teacher per their preferences
CREATE TABLE IF NOT EXISTS follows (
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (student_id, teacher_id)
);

-- Teacher-authored per-student learning preference notes (assist the AI tailoring)
CREATE TABLE IF NOT EXISTS learning_notes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Quizzes, homework and exams — same strict-grading engine, three kinds
CREATE TABLE IF NOT EXISTS quizzes (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id     INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  teacher_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title         TEXT NOT NULL,
  kind          TEXT NOT NULL DEFAULT 'quiz' CHECK (kind IN ('quiz', 'homework', 'exam')),
  -- homework/exam deadline (ISO string); NULL = open forever
  due_at        TEXT,
  reward_points INTEGER NOT NULL DEFAULT 2, -- base student reward for full marks
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS quiz_questions (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  quiz_id  INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  prompt   TEXT NOT NULL,
  -- the strict answer key; | separates accepted alternative answers
  answer   TEXT NOT NULL,
  points   INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS quiz_attempts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  quiz_id    INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  score      REAL NOT NULL,
  max_score  REAL NOT NULL,
  full_marks INTEGER NOT NULL DEFAULT 0,
  earned_points INTEGER NOT NULL DEFAULT 0,
  detail     TEXT NOT NULL DEFAULT '[]', -- JSON: per-question results
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_attempts_student ON quiz_attempts(student_id);

-- Point economy ledger — every balance change is a transaction here
CREATE TABLE IF NOT EXISTS point_transactions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount     INTEGER NOT NULL, -- positive = earn, negative = spend
  type       TEXT NOT NULL CHECK (type IN
    ('exam_reward', 'gift_sent', 'gift_received', 'purchase', 'boost_spent',
     'teacher_bonus', 'learning_note_bonus', 'sale_income', 'salary_cashout', 'admin_adjust')),
  reason     TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_tx_user ON point_transactions(user_id);

-- Marketplace inventory
CREATE TABLE IF NOT EXISTS market_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  category   TEXT NOT NULL CHECK (category IN ('snack', 'supply', 'digital', 'salary')),
  audience   TEXT NOT NULL DEFAULT 'student' CHECK (audience IN ('student', 'teacher')),
  cost_points INTEGER NOT NULL,
  stock      INTEGER NOT NULL DEFAULT -1, -- -1 = unlimited
  description TEXT NOT NULL DEFAULT '',
  active     INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS purchases (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id    INTEGER NOT NULL REFERENCES market_items(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  qty        INTEGER NOT NULL DEFAULT 1,
  cost_total INTEGER NOT NULL,
  status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'fulfilled')),
  -- digital items are fulfilled instantly
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Student → teacher point gifts with anti-bribery review
CREATE TABLE IF NOT EXISTS gifts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  from_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount      INTEGER NOT NULL,
  reason      TEXT NOT NULL,      -- what the teacher did to earn appreciation
  proof       TEXT NOT NULL,      -- justification reviewed by the admin
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Group chats + direct messages
CREATE TABLE IF NOT EXISTS chat_groups (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  name      TEXT NOT NULL,
  owner_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS chat_members (
  group_id INTEGER NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
  user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, user_id)
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id     INTEGER REFERENCES chat_groups(id) ON DELETE CASCADE,
  sender_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  body         TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ===================== AI modules =====================

-- Curriculum material analyzed by Gemini (photos of the curriculum)
CREATE TABLE IF NOT EXISTS ai_materials (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  lesson_id   INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  course_id   INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  teacher_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  images      TEXT NOT NULL DEFAULT '[]', -- JSON array of upload file paths
  extracted   TEXT NOT NULL DEFAULT '',   -- what Gemini read from the photos
  summary     TEXT NOT NULL DEFAULT '',   -- Gemini's full explanation
  is_course   INTEGER NOT NULL DEFAULT 0, -- 1 = published as a course pack
  title       TEXT,                       -- pack title once published
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- AI-proposed quiz questions awaiting teacher review
CREATE TABLE IF NOT EXISTS ai_questions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  material_id INTEGER NOT NULL REFERENCES ai_materials(id) ON DELETE CASCADE,
  course_id  INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  quiz_id    INTEGER REFERENCES quizzes(id) ON DELETE SET NULL,
  prompt     TEXT NOT NULL,
  answer     TEXT NOT NULL,
  points     INTEGER NOT NULL DEFAULT 1,
  status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'published')),
  created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE
);

-- Student Q&A transcript with the AI tutor (per lesson)
CREATE TABLE IF NOT EXISTS ai_tutor (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  lesson_id  INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role IN ('student', 'ai')),
  text       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Generated PDF documents
CREATE TABLE IF NOT EXISTS ai_docs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  material_id INTEGER NOT NULL REFERENCES ai_materials(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL DEFAULT 'curriculum_explainer',
  file       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Classes (admin-managed rosters)
CREATE TABLE IF NOT EXISTS classes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS class_members (
  class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (class_id, user_id)
);

