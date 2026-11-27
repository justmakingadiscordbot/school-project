-- Database schema for the student portal. Loaded once on startup.

-- Schools: the portal hosts many schools; every account belongs to at most one.
-- The account that creates a school becomes its admin; others join with the code.
CREATE TABLE IF NOT EXISTS schools (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  code       TEXT NOT NULL UNIQUE, -- the join code new members enter
  owner_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS groups (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  school_id  INTEGER REFERENCES schools(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (school_id, name)
);

-- Classes belong to a group (e.g. "1A" inside "Secondary 1")
CREATE TABLE IF NOT EXISTS classes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id   INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS teacher_groups (
  teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_id   INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  PRIMARY KEY (teacher_id, group_id)
);

-- Subjects: the curriculum containers (Math, Biology…). Admin creates them and
-- assigns each to one teacher; lessons are published inside them.
CREATE TABLE IF NOT EXISTS subjects (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  school_id  INTEGER NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  group_id   INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE, -- the group this subject belongs to
  name       TEXT NOT NULL,
  teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (school_id, group_id, name)
);

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'student'
                CHECK (role IN ('admin', 'teacher', 'student', 'parent', 'hr')),
  -- single-school portal: every account belongs to the one school
  school_id     INTEGER REFERENCES schools(id) ON DELETE SET NULL,
  -- the handle the member types to log in ("admin", "SP-0004"…)
  login_id      TEXT UNIQUE,
  -- signed member number shown on the account ("SP-0004"): unique, stable, never reused
  member_no     TEXT UNIQUE,
  -- students: which group/class of the school tree they belong to
  group_id      INTEGER REFERENCES groups(id) ON DELETE SET NULL,
  class_id      INTEGER REFERENCES classes(id) ON DELETE SET NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Courses are created when a teacher publishes a course pack; scoped to a group
CREATE TABLE IF NOT EXISTS courses (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  code       TEXT NOT NULL UNIQUE,
  title      TEXT NOT NULL,
  credits    INTEGER NOT NULL DEFAULT 3,
  teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  group_id   INTEGER REFERENCES groups(id) ON DELETE SET NULL,
  school_id  INTEGER REFERENCES schools(id) ON DELETE CASCADE,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE CASCADE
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

CREATE INDEX IF NOT EXISTS idx_grades_student ON grades(student_id);

-- School news feed (school-wide when group_id is NULL, otherwise per group)
CREATE TABLE IF NOT EXISTS announcements (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  school_id INTEGER REFERENCES schools(id) ON DELETE CASCADE, -- which school's feed this lives in
  group_id  INTEGER REFERENCES groups(id) ON DELETE SET NULL, -- scope: school-wide or one group
  title     TEXT NOT NULL,
  body      TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ===================== Learning & economy modules =====================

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

-- question types: short (short answer), true_false, multiple_choice, complete (fill the
-- blank), diagram (drawn from diagram JSON — any shape/lines/labels), equation (math value)
CREATE TABLE IF NOT EXISTS quiz_questions (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  quiz_id  INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  prompt   TEXT NOT NULL,
  -- the strict answer key; | separates accepted alternative answers
  answer   TEXT NOT NULL,
  -- for multiple choice: the option list as a JSON array (option text as the key)
  options  TEXT NOT NULL DEFAULT '',
  type     TEXT NOT NULL DEFAULT 'short' CHECK (type IN ('short', 'true_false', 'multiple_choice', 'complete', 'diagram', 'equation')),
  points   INTEGER NOT NULL DEFAULT 1,
  -- diagram data as JSON: { elements: [polygon/line/circle/rect/ray/angle/label/point…] }
  -- (legacy triangles keep the old { shape, vertices[], angleLabels[], sideLabels[] } form)
  diagram  TEXT,
  -- 1 = the question (or a close paraphrase) comes straight from the school book
  from_book INTEGER NOT NULL DEFAULT 0,
  book_ref  TEXT,                    -- where it appears, e.g. "Unit 1, Lesson 1, page 12"
  prompt_ar TEXT,                    -- Arabic rendering of the question
  options_ar TEXT NOT NULL DEFAULT '' -- Arabic multiple-choice options as a JSON array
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
  -- cached AI review: why each wrong answer was wrong + the correct step-by-step solution
  analysis   TEXT,
  -- JSON array of question indexes the student already "rethought" (one regrade each)
  rethought  TEXT,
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
  school_id  INTEGER REFERENCES schools(id) ON DELETE CASCADE,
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

-- Group chats + direct messages
-- audience: who the room belongs to — custom members, a whole group, or one class
CREATE TABLE IF NOT EXISTS chat_groups (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  name      TEXT NOT NULL,
  owner_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  audience  TEXT NOT NULL DEFAULT 'custom' CHECK (audience IN ('custom', 'group', 'class')),
  group_id  INTEGER REFERENCES groups(id) ON DELETE CASCADE,
  class_id  INTEGER REFERENCES classes(id) ON DELETE CASCADE,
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

-- Curriculum material analyzed from photos; becomes a course pack when published
CREATE TABLE IF NOT EXISTS ai_materials (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id   INTEGER REFERENCES courses(id) ON DELETE SET NULL, -- set once the pack is published
  group_id    INTEGER REFERENCES groups(id) ON DELETE SET NULL,  -- legacy: the school group this material targeted
  subject_id  INTEGER REFERENCES subjects(id) ON DELETE SET NULL, -- the subject this material is a lesson of
  teacher_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  images      TEXT NOT NULL DEFAULT '[]', -- JSON array of upload file paths
  extracted   TEXT NOT NULL DEFAULT '',   -- what Gemini read from the photos
  summary     TEXT NOT NULL DEFAULT '',   -- Gemini's full explanation
  is_course   INTEGER NOT NULL DEFAULT 0, -- 1 = published as a course pack
  title       TEXT,                       -- pack title once published
  title_ar    TEXT,                       -- Arabic pack title (language toggle)
  summary_ar  TEXT NOT NULL DEFAULT '',   -- Arabic explanation (language toggle)
  source_kind TEXT NOT NULL DEFAULT 'photos', -- photos | pdf
  lesson_scope TEXT,                      -- e.g. "Unit 1 · Lesson 1"
  source_pages TEXT,                      -- e.g. "11-17"
  page_count  INTEGER NOT NULL DEFAULT 0, -- pages in the uploaded PDF
  pdf_file    TEXT,                       -- stored PDF filename (Teacher Zone upload)
  ai_description TEXT NOT NULL DEFAULT '',-- plain-language note on what the AI built
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- AI-proposed quiz questions awaiting teacher review (course known only after publish)
CREATE TABLE IF NOT EXISTS ai_questions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  material_id INTEGER NOT NULL REFERENCES ai_materials(id) ON DELETE CASCADE,
  quiz_id    INTEGER REFERENCES quizzes(id) ON DELETE SET NULL,
  prompt     TEXT NOT NULL,
  answer     TEXT NOT NULL,
  options    TEXT NOT NULL DEFAULT '',       -- multiple-choice options as a JSON array
  type       TEXT NOT NULL DEFAULT 'short' CHECK (type IN ('short', 'true_false', 'multiple_choice', 'complete', 'diagram', 'equation')),
  points     INTEGER NOT NULL DEFAULT 1,
  diagram    TEXT,                           -- diagram JSON for diagram questions
  from_book  INTEGER NOT NULL DEFAULT 0,     -- 1 = taken from the school book
  book_ref   TEXT,                           -- e.g. "Unit 1, Lesson 1, page 12"
  prompt_ar  TEXT,                           -- Arabic rendering of the question
  options_ar TEXT NOT NULL DEFAULT '',       -- Arabic options as a JSON array
  status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'published')),
  created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE
);

-- Student Q&A transcript with the AI tutor (per course pack)
CREATE TABLE IF NOT EXISTS ai_tutor (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  material_id INTEGER NOT NULL REFERENCES ai_materials(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role IN ('student', 'ai')),
  text       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Student Q&A with the general AI assistant (cross-course study coach)
CREATE TABLE IF NOT EXISTS ai_coach (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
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

-- ===================== HR: report-a-problem inbox =====================
-- Anyone in the school can raise a problem for the HR desk. The raw message is
-- always kept intact; the AI only fills in a cleaned summary + severity so HR
-- can sort the queue. HR gets two views: AI-picked and the full unfiltered list.
CREATE TABLE IF NOT EXISTS reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  school_id   INTEGER REFERENCES schools(id) ON DELETE CASCADE,
  author_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  category    TEXT NOT NULL DEFAULT 'other',      -- safety / account / grades / payments / technical / other
  severity    INTEGER NOT NULL DEFAULT 3,         -- 1 mild … 5 critical (AI, may be retried)
  ai_summary  TEXT NOT NULL DEFAULT '',           -- cleaned neutral restatement (never replaces body)
  ai_status   TEXT NOT NULL DEFAULT 'pending'     -- pending | triaged | failed
              CHECK (ai_status IN ('pending', 'triaged', 'failed')),
  ai_pick     INTEGER NOT NULL DEFAULT 1,         -- 1 = AI would put it in the prioritized queue
  status      TEXT NOT NULL DEFAULT 'open'        -- open | in_review | resolved
              CHECK (status IN ('open', 'in_review', 'resolved')),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_reports_author ON reports(author_id);
CREATE INDEX IF NOT EXISTS idx_reports_school ON reports(school_id);

CREATE TABLE IF NOT EXISTS report_replies (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id  INTEGER NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  author_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_report_replies ON report_replies(report_id);
