# school-project — Student Portal

A **multi-module student portal**: a Node.js + Express app with a SQLite database, JWT authentication, and a full website — courses, lessons, AI-powered material tools, homework & exams, quizzes, chatting, and a point economy. Built collaboratively by the team with OpenCode.

## Architecture

```
school-project/
├── src/
│   ├── server.js            # app entry: serves /api AND the website
│   ├── config/              # environment configuration module
│   ├── db/                  # SQLite connection, schema.sql, seed data
│   ├── middleware/          # logger, JWT auth, central error handling
│   ├── routes/              # one module per feature (auth, students, courses, grades, announcements, dashboard, ai, quizzes, …)
│   ├── services/            # business logic per feature
│   └── utils/               # ApiError, validators, Gemini REST client, PDF builder
├── public/                  # the website (pages + css/ + js/ modules)
└── data/                    # SQLite database file (gitignored, auto-seeded)
```

**Layers:** `routes → services → db` — routes only handle HTTP, services own the business logic and SQL, the db module owns the connection.

## Getting started

```bash
npm install     # install dependencies
npm start       # start the server → http://localhost:3000
npm run dev     # same, with auto-restart on file changes
```

The Gemini API key ships in the committed `.env`, so AI features work out of the box after cloning.

### Demo accounts (created automatically on first start)

| Role | Email | Password |
|---|---|---|
| Admin | admin@school.edu | admin123 |
| Teacher | harperr@school.edu | teacher123 |
| Teacher | okafor@school.edu | teacher123 |
| Student | alex@student.edu | student123 |
| Student | maya@student.edu | student123 |
| Student | sam@student.edu | student123 |

## Pages (site map)

| Page | Who | What |
|---|---|---|
| Dashboard | everyone | live school stats + latest lessons |
| Courses / Lessons | everyone | browse, watch, read; teachers publish lessons; students chat with the study assistant |
| **📤 Teacher Zone** | teacher/admin | **the only place teachers build material** — upload photos of the curriculum → ready homework draft + test draft + PDF explainer, publish in two clicks. No typing questions by hand. |
| Quizzes | everyone | take quizzes with strict answer-key grading (teachers can boost rewards / peek at keys) |
| Homework 📝 | everyone | due-dated homework & graded exams; exams pass at 80% and auto-record into the gradebook |
| Wallet / Market | everyone | points economy: wallet, shop, redeem gifts |
| Chats | everyone | class rooms + direct messages |
| News / Students / Admin | role-based | announcements, roster, admin panel |

The UI is a warm "paper + green" theme with a slim top bar and a **sections rail on the right** (slide-in drawer on phones) — fully responsive down to 320px.

## API overview

| Method | Route | Who |
|---|---|---|
| POST | `/api/auth/register` `…/login` | public |
| GET | `/api/auth/me` | logged in |
| GET | `/api/courses`, `/api/courses/:id` | logged in |
| POST/PATCH/DELETE | `/api/courses…` | admin |
| GET | `/api/students`, `/api/students/:id` | staff |
| POST/DELETE | `/api/students/:id/enroll` | staff |
| GET | `/api/grades/mine` | student |
| GET | `/api/grades/student/:id` | self or staff |
| POST/DELETE | `/api/grades…` | staff |
| GET | `/api/announcements` | logged in |
| POST/DELETE | `/api/announcements…` | staff |
| GET | `/api/lessons` `…/:id` | logged in (enrolled; staff see all) |
| POST | `/api/lessons` | teacher/admin |
| GET/POST/DELETE | `/api/notes` `…` | student + own teacher |
| GET/POST/PATCH | `/api/quizzes` `…` | student takes / staff manage |
| POST | `/api/ai/lessons/:id/analyze` | teacher/admin (photo upload) |
| POST | `/api/ai/materials/:id/publish` `/pdf` | teacher/admin |
| POST/GET | `/api/ai/lessons/:id/tutor` | student |
| GET | `/api/dashboard/stats` | logged in |
| GET/POST | `/api/messages/…` | logged in (rooms/DMs) |
| GET/POST/DELETE | `/api/classes…` | admin (+ `/mine` for everyone) |
| GET/POST/DELETE | `/api/admin/…` | admin |

## AI features (Gemini)

- **Teacher Zone flow (teachers never type questions):**
  1. Pick the course + lesson
  2. Snap photos of the teaching material (phone camera or files)
  3. **Read & build drafts** → Gemini writes a summary, key topics, and a question bank
  4. Route each proposed question with one dropdown: 📒 **homework** / 📝 **test** / ✖ leave out
  5. Publish the **Homework** (due date prefilled) and/or the **Test** (pass 80%, grade auto-recorded)
  6. Optional: generate the **PDF explainer** of the same material
- **Homework & Exams engine:** quizzes have a `kind` (`quiz`, `homework`, `exam`) and `due_at`. Homework = practice (full marks earn points, blocked when late). Exams pass at 80% (`EXAM_PASS_PERCENT`) and earn the reward plus a recorded grade.
- **Student flow:** every lesson has an **"Ask the study assistant"** chat — grounded in the lesson text, teacher notes, and the uploaded curriculum.
- Gemini config lives in `.env` (committed for the team): `GEMINI_MODEL=gemini-3.5-flash` with automatic fallbacks (`GEMINI_FALLBACKS`) when a model is busy (503/429).

## Testing

```bash
# from a FRESH database (delete data/ and restart the server first)
node tests/smoke.js
```

Covers 38 checks across auth, courses, lessons, quizzes/homework/exams grading, points, chat, and admin routes.

## Team members

See **[SETUP-FRIENDS.md](SETUP-FRIENDS.md)** for how to connect your machine and the team workflow.
