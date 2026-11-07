# AGENTS.md — rules for OpenCode sessions in this repo

This is a shared team project. Every teammate edits the same GitHub repo. Follow these rules in every session.

## Workflow rules (always)

1. **Pull first, always**: run `git pull` before making any edits — teammates work on the same repo at the same time.
2. **Auto-push every change**: after EVERY completed change (any edit — code, docs, config, anything), automatically `git add` the relevant files, commit with a short clear message, and `git push` — do NOT wait for the user to ask. Finished work must never sit unpushed in the folder; teammates expect to see it in the repo right away.
3. **Never rewrite history**: no force pushes, no rebase of `main`.
4. **Push rejected?**: `git pull --rebase=false`, resolve conflicts keeping both teammates' intent where possible, then push again.

## Project architecture

- Stack: Node.js + Express 5, SQLite (better-sqlite3), JWT auth, vanilla JS frontend.
- Backend layering — respect it in all changes:
  - `src/routes/*` — HTTP handling only (status codes, req/res). No SQL or business logic.
  - `src/services/*` — business logic + SQL via `src/db/index.js`. Throw `ApiError` for expected failures.
  - `src/db/` — the SQLite connection, `schema.sql`, and seed data. Keep the schema in SQL; add new columns with the idempotent `ensureColumn` migration pattern in `src/db/index.js` (see `quizzes.kind` / `quizzes.due_at`).
  - `src/middleware/*` — logger, JWT (`authRequired`, `requireRole`), central error handler.
  - `src/config` — all environment/config access, read `process.env` only there.
- Frontend: `public/` pages + `public/js/` modules. All API calls go through `public/js/api.js` (attaches the JWT automatically).
- New API features: add a route module in `src/routes`, mount it in `routes/index.js`, and put logic in a matching `src/services` module. Follow the existing pattern.

## Feature rules (do not regress)

- **The portal is multi-school.** The seed is EMPTY — no accounts exist until someone registers. A fresh account has no school and lands on the setup page (`setup.html`): it either **creates a school** (`POST /api/schools` — becomes that school's **admin**, gets a 6-char join code) or **joins one by code** (`POST /api/schools/join` — enters as a **student**; the school admin promotes roles on the Admin page). Every account belongs to at most one school (`users.school_id`), and `authRequired` reloads the account fresh on every request so role/school changes apply immediately.
- **The curriculum is subjects → lessons.** The school admin creates **subjects** (`/api/subjects`, Admin page) and assigns each to ONE teacher of their school; that teacher publishes **lessons** into the subject from the Teacher Zone (same photo → drafts → publish flow). Each lesson is a course pack (explanation + PDF, AI tutor, exam, homework). Subjects are school-wide: every student of the school sees every subject. A lesson shows **completed** for a student once they solved BOTH its homework and its exam (`completed` flag computed from quiz attempts, never stored).
- **The school tree (groups → classes) remains for student placement, chats and classes-scoped rooms** — but content scoping (lessons, quizzes, packs) keys off the subject's school, not groups. Every service still filters by `user.school_id` — never add an unscoped global query.
- **Teacher Zone (`teacher.html` + `public/js/teacher.js`) is the only place teachers create material.** Teachers work from AI drafts AND their own hands: every draft is editable inline (prompt, answer, type, options, points via `PATCH /api/ai/questions/:id`), questions can be added by hand (`POST /api/ai/materials/:id/questions`), and the material summary is editable (`PATCH /api/ai/materials/:id`) — it feeds the course Explanation panel. No question-typing forms anywhere else (course pages, etc. stay form-free). The backend `POST /api/quizzes` stays as an internal/API endpoint (the AI publish flow uses `quizzes.create`).
- **Subjects/lessons are the center of the student UI, and there is NO catalog.** Students browse `subjects.html` → open a subject (`subject.html#s=<id>`, lesson cards with solved/completed states) → open a lesson pack (`course.html#m=<materialId>`) with four panels: Explanation (summary + explainer PDF), AI assistant (tutor chat), Exam, Homework. Course records come from two real paths only: the AI lesson publish flow (into the teacher's assigned subject) or an admin opening one by hand inside a subject (`POST /api/courses` with `subject_id`). No fake/seeded content — an empty portal starts with zero subjects.
- Teacher flow (one button): pick assigned subject → photo upload → `POST /api/ai/materials/analyze { subject_id, images }` → review drafts (editable, or add questions by hand) + per-question slot picker (homework / test / off) → **Publish lesson** → `POST /api/ai/materials/:id/publish-course` with `{ title, reward_points, homework_due_at, homework_question_ids, exam_question_ids }`. That endpoint creates the subject-scoped course row, the homework quiz + exam quiz, writes the explainer PDF automatically, and flags the material as a published pack (`ai_materials.is_course`). There is no other publish endpoint.
- Students see their packs at `GET /api/ai/course-packs` (group-matched, no enrollment system) and open one at `GET /api/ai/course-packs/:id`. Admins place students in groups/classes on the Admin page; the Students page is a staff directory with tree placement.
- Quizzes are `kind: 'quiz' | 'homework' | 'exam'`. **Paper sizes are fixed: an exam has exactly 5 questions, homework exactly 15** (enforced in `POST /api/quizzes` and in the AI publish flow; `kind: 'quiz'` accepts any count). Homework = full-marks points, blocked after `due_at`. Exams pass at `EXAM_PASS_PERCENT` (80%, in `src/config`) and insert a row in `grades`.
- **Question types** (`src/config/content.js`): `short`, `true_false`, `multiple_choice` (with 2–6 distinct options, key = one of the options), `complete` (fill the blank, graded like `short`). Truth/false accepts common spellings (True/False/T/F/Yes/No). Options live as JSON in `quiz_questions.options` / `ai_questions.options` and are handed to the UI as plain arrays. The analyzer asks Gemini for exactly 20 drafts (5 per type) and sanitizes them (broken MC drafts downgrade to `short`); the Teacher Zone slot picker defaults to first 5 → exam, next 15 → homework and refuses to publish until both counts are exact.
- **Grading is strict-first, then AI meaning-match.** The exact answer key marks first (instant, deterministic); typed `short` answers the key missed get ONE batched Gemini meaning check — same idea in different words earns the point (`AI_GRADE_SHORT=false` in .env forces strict-only). Attempt results carry `given` (the student's answer) and `aiGraded` flags, and the course page renders a per-question right/wrong review after handing in.
- **The general AI assistant is a student page** (`assistant.html` + `public/js/assistant.js`, rail entry "AI Assistant"): cross-course coach backed by `POST/GET/DELETE /api/ai/coach` and the `ai_coach` table. It reads ALL the student's course-pack summaries plus the wrong questions from recent attempts (school-scoped) and answers with explanations and a prioritized what-to-study list. Students only.
- **The point economy is STUDENT-ONLY — do not re-add a teacher economy.** Students earn points on papers and spend at the market; the market has no teacher audience or salary conversion; there is no gifting (the `gifts` table/routes were removed on purpose and the startup migration drops them); teachers earn no points and there is no reward-boost endpoint. Admins keep the point-adjustment tool for any account in their school.
- **The explainer PDF is a printable study handout** (`src/utils/pdf.js`, fed by `generateExplainerPdf`): white paper, small-caps STUDY NOTES masthead + date, serif (Times) headings and justified body, numbered sections with hairline rules, square bullets, a washed "WORKED EXAMPLE" box per section, a REMEMBER recap per section, a KEY TERMS glossary, and a footer with course label + page numbers on every page. The Gemini prompt returns `{ title, intro, sections[{heading, paragraphs, bullets, example, recap}], keyTerms[] }` — keep `pdf.js` tolerant of missing fields. Footer stamping must release each page's `bottom: 0` margin before writing below the content area (PDFKit per-page margins — writing there otherwise spawns stray pages).
- **There is no News tab — school announcements live in each group's auto-created announcement chat room.** The old `announcements` feature was replaced by those rooms (the backend endpoints still exist but no UI points at them). Do not re-add a News page.
- **Chats are school-made only.** Students cannot create rooms (`POST /messages/groups` is admin-only). Every school group automatically gets an announcement room (`<Group> — Announcements`) and every class its own chat (`<Class> — Class Chat`) — created inside `groups.service` create/addClass. Admins can also create custom rooms and RENAME any room (`PATCH /messages/admin/rooms/:id`). Messenger-style UI in `app.css`; the course AI-assistant chat reuses the same classes.
- `lessons` / `enrollments` / `follows` tables and their routes are deleted on purpose — do not recreate them (the migration in `src/db/index.js` drops them). `/api/ai/lessons/*` paths are gone; tutor endpoints are `/api/ai/materials/:id/tutor`.
- Dashboard has no "quick links" section — it shows stats + latest lessons (school-scoped).
- **Exams run as timed, personalized papers.** Every lesson publish creates THREE exam papers (A/B/C) from the same questions — question order and multiple-choice options shuffled per paper. Each student is assigned one variant deterministically (`studentId % variants`, stable) so neighbours can't copy. The client enforces a 20-minute window with auto hand-in, and while an exam is open the AI assistant (course tutor + general coach) is locked via a shared exam lock (`sp_exam_lock`).
- **The UI is bilingual English/Arabic** (`public/js/i18n.js`): the rail toggle switches language, flips the document to RTL, and AI endpoints accept `{ lang }` so the tutor/coach answer in Arabic when selected. Dictionary covers nav/auth/main headings; extend `AR` in i18n.js rather than hard-coding Arabic strings elsewhere.
- **Phone photo upload**: the Teacher Zone file input must NOT use the `capture` attribute — inside the APK WebView a raw camera intent returns no file. Without it the standard picker opens (camera still selectable).

## UI conventions

- Design language: the team's official **design sheet** (Canva mock in `design.jpeg`, app icon in `app icon.jpeg`) — vivid blue `#0a7feb`, mint `#c4ea9a` CTAs, navy `#17255c` ink edges, white paper. Tokens in `public/css/main.css`: white bg, navy `2px` borders, `16px` rounded cards / pill `999px` buttons, bold Segoe sans as the display face (`--serif` token is intentionally set to the sans stack), mint `--amber` family for points, soft navy/blue-tinted shadows.
- The landing page (`index.html`) is NOT the raw design sheet anymore: it is the portal's own theme page (white paper, navy 2px frames, mint + blue pill CTAs) while keeping the team slogan "progress today, points tomorrow" as crisp HTML text. The clean headline-free grads photo lives in `assets/hero-grads-clean.jpg`; the original design-sheet build is preserved at `design-backup/landing-design-sheet.html` and in git history (`2a5a17c`).
- Buttons are pills: primary action = mint pill w/ navy text (`.btn-primary`), blue pill for strong actions, red for danger. Rail is the blue column with mint section numbers and a white active item.
- Brand: `assets/icon-192.png` / `icon-512.png` / `icon-180.png` come from `app icon.jpeg` (favicon, apple-touch, PWA manifest); avoid emojis anywhere in the UI and keep the layout centered-role, not marketing-template.
- `public/js/nav.js` renders the top bar and a **left sidebar rail with numbered sections** (01, 02 …) plus a square "SP" stamp brand block; phones (≤960px) get a slide-in drawer from the left with a scrim. It adds `body.has-rail`.
- `public/css/app.css` holds chat styles + the phone layer (tables collapse to cards ≤640px, chats stack ≤960px); `public/css/auth.css` tweaks the login/register pages.
- Every page must work at 320px–1440px with no overflow or overlapping elements.
- Landing page (`index.html`) is a slogan-first hero built with the portal theme (see above) — keep it matching the rest of the site, not the raw design sheet.
- Toasts/errors surface the backend `ApiError` message verbatim.

## Conventions

- CommonJS (`require`/`module.exports`) — match existing files.
- Small focused modules; descriptive names; no inline `process.env` access outside config.
- Validations: services throw new `ApiError(4xx, message)` with friendly messages (the client displays them directly).
- Roles: `admin`, `teacher`, `student` — protect staff-only endpoints with `authRequired` + `requireRole(...)`.
- **Every account carries a signed member number** (`users.member_no`, "SP-0004" style): unique, stable, never reused (the counter always starts above the highest issued number). `db.nextMemberNo()` is used by registration and seeding; the startup migration backfills any account missing one. It shows in the sidebar (under role), the staff student directory, and the admin user list — keep it in any user-facing payload (`/auth/login`, `/auth/me`, `/students`, `/admin/users`).

## Local environment

- Run: `npm install`, then `npm start` → http://localhost:3000 (website + API on one server).
- **`.env` is committed** (private repo) so teammates get the Gemini key by cloning: `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash`, `GEMINI_FALLBACKS=gemini-3.1-flash-lite,gemini-3.8-flash` (auto-retry on 503/429).
- The SQLite file in `data/` is gitignored and auto-seeded on first start (`SEED_ON_START` in `.env`). Never commit `data/`; keep `.env` in sync with `.env.example`.
- **The seed contains NOTHING** — an empty portal has zero accounts. Everything gets built through the real portal features (register → create/join school; admins open groups/classes/courses/inventory, teachers publish from photos, points come from admin adjustments and the economy). There are no demo accounts anywhere in the UI.

## Testing changes

- After modifying the backend: kill stale node processes first (`Get-Process node | Stop-Process -Force` — zombie servers on port 3000 mask your changes), restart, and verify the affected endpoint (browser or curl). Report what you tested.
- Full regression: `node tests/smoke.js` from a **fresh database** (delete `data/`, restart server) — all checks must pass. The suite builds TWO schools through the real API (register → create/join → promote → groups → courses → quizzes → market → gifts → chats) and asserts cross-school isolation, so reseed (`delete data/`, restart) afterwards to hand the portal to users clean.
- UI changes: verify layout at 1440px and 390px (no horizontal overflow, no overlapping elements).
- PowerShell note: use the editor tools or UTF8 .NET methods for text with emoji/Unicode (Get-Content/Set-Content mangles it); send curl JSON payloads from temp files with `--data-binary "@file"`.
