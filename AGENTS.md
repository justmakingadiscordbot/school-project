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

- **Teacher Zone (`teacher.html` + `public/js/teacher.js`) is the only place teachers create material.** Do NOT re-add manual question-typing forms anywhere — the team explicitly removed them. The backend `POST /api/quizzes` stays as an internal/API endpoint (the AI publish flows use `quizzes.create`), but the UI must stay form-free.
- **Courses are the center of the student UI.** There are NO standalone Quizzes or Homework tabs/pages — everything lives inside a course (`course.html#m=<materialId>`) with four panels: Explanation (summary + explainer PDF), AI assistant (tutor chat), Exam, Homework. `quizzes.html` / `homework.html` were deleted on purpose; do not recreate them.
- Teacher flow (one button): photo upload → `/api/ai/lessons/:id/analyze` → review drafts + per-question slot picker (homework / test / off) → **Publish course** → `/api/ai/materials/:id/publish-course` with `{ title, reward_points, homework_due_at, homework_question_ids, exam_question_ids }`. That endpoint creates the homework quiz + exam quiz, writes the explainer PDF automatically, and flags the material as a course (`ai_materials.is_course`, idempotently migrated in `src/db/index.js`). The older `POST /api/ai/materials/:id/publish` remains as an API endpoint but the UI no longer uses it.
- Students see their packs at `GET /api/ai/course-packs` (enrollment required per course) and open one at `GET /api/ai/course-packs/:id`. Enrollments are managed by staff on the Students page.
- Quizzes are `kind: 'quiz' | 'homework' | 'exam'`. Homework = full-marks points, blocked after `due_at`. Exams pass at `EXAM_PASS_PERCENT` (80%, in `src/config`) and insert a row in `grades`.
- Dashboard has no "quick links" section — it shows stats + latest lessons.

## UI conventions

- Design language: the "ledger" look — a from-scratch editorial school-paper style, NOT a SaaS template. Tokens in `public/css/main.css`: warm paper `#f0ede3`, ink `#191510` borders (`1.5px`–`2px`), sharp `2px` corners, Georgia serif for headings/numbers, hard offset shadows on hover (`4px 4px 0`), uppercase letterspaced micro-labels and buttons, blue `#1d50a2` accent / gold `#b48a1c` for points.
- Forbidden (they read as AI-generated): soft card grids with blur shadows, gradient/glass hero effects, pill badges, glow, emojis anywhere in the UI, centered marketing-template layout.
- `public/js/nav.js` renders the top bar and a **left sidebar rail with numbered sections** (01, 02 …) plus a square "SP" stamp brand block; phones (≤960px) get a slide-in drawer from the left with a scrim. It adds `body.has-rail`.
- `public/css/app.css` holds chat styles + the phone layer (tables collapse to cards ≤640px, chats stack ≤960px); `public/css/auth.css` tweaks the login/register pages.
- Every page must work at 320px–1440px with no overflow or overlapping elements.
- Landing page (`index.html`) is a hand-set editorial page (badge stamp, big serif hero, spec band, numbered feature sheet, ink footer) — keep it that way.
- Toasts/errors surface the backend `ApiError` message verbatim.

## Conventions

- CommonJS (`require`/`module.exports`) — match existing files.
- Small focused modules; descriptive names; no inline `process.env` access outside config.
- Validations: services throw new `ApiError(4xx, message)` with friendly messages (the client displays them directly).
- Roles: `admin`, `teacher`, `student` — protect staff-only endpoints with `authRequired` + `requireRole(...)`.

## Local environment

- Run: `npm install`, then `npm start` → http://localhost:3000 (website + API on one server).
- **`.env` is committed** (private repo) so teammates get the Gemini key by cloning: `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash`, `GEMINI_FALLBACKS=gemini-3.1-flash-lite,gemini-3.8-flash` (auto-retry on 503/429).
- The SQLite file in `data/` is gitignored and auto-seeded on first start (`SEED_ON_START` in `.env`). Never commit `data/`; keep `.env` in sync with `.env.example`.
- Demo accounts: admin@school.edu / admin123 · harperr@school.edu, okafor@school.edu / teacher123 (teachers) · alex|maya|sam@student.edu / student123 (students).

## Testing changes

- After modifying the backend: kill stale node processes first (`Get-Process node | Stop-Process -Force` — zombie servers on port 3000 mask your changes), restart, and verify the affected endpoint (browser or curl). Report what you tested.
- Full regression: `node tests/smoke.js` from a **fresh database** (delete `data/`, restart server) — 38 checks must pass.
- UI changes: verify layout at 1440px and 390px (no horizontal overflow, no overlapping elements).
- PowerShell note: use the editor tools or UTF8 .NET methods for text with emoji/Unicode (Get-Content/Set-Content mangles it); send curl JSON payloads from temp files with `--data-binary "@file"`.
