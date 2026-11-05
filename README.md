# school-project — Student Portal

A **multi-module student portal**: a Node.js + Express app with a SQLite database, JWT authentication, and a full website. Built collaboratively by the team with OpenCode.

## Architecture

```
school-project/
├── src/
│   ├── server.js            # app entry: serves /api AND the website
│   ├── config/              # environment configuration module
│   ├── db/                  # SQLite connection, schema.sql, seed data
│   ├── middleware/          # logger, JWT auth, central error handling
│   ├── routes/              # one module per feature (auth, students, courses, grades, announcements, dashboard)
│   ├── services/            # business logic per feature
│   └── utils/               # ApiError, validators
├── public/                  # the website (pages + css/ + js/ modules)
└── data/                    # SQLite database file (gitignored)
```

**Layers:** `routes → services → db` — routes only handle HTTP, services own the business logic and SQL, the db module owns the connection.

## Getting started

```bash
npm install     # install dependencies
npm start       # start the server → http://localhost:3000
npm run dev     # same, with auto-restart on file changes
```

### Demo accounts (created automatically on first start)

| Role | Email | Password |
|---|---|---|
| Admin | admin@school.edu | admin123 |
| Teacher | harper@school.edu | teacher123 |
| Student | alex@student.edu | student123 |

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
| GET | `/api/lessons` `…/:id` | logged in (enrolled) |
| GET/POST/DELETE | `/api/notes` `…` | student + own teacher |
| GET/POST/PATCH | `/api/quizzes` `…` | student takes / staff publishes |
| GET | `/api/points/me` `/market/…` `/gifts/…` | logged in |
| GET/POST | `/api/messages/…` | logged in (rooms/DMs) |
| GET/POST/DELETE | `/api/admin/…` | admin |
| POST | `/api/ai/lessons/:id/analyze` | teacher/admin (photo upload) |
| POST | `/api/ai/materials/:id/publish` `/pdf` | teacher/admin |
| POST/GET | `/api/ai/lessons/:id/tutor` | student |
| GET/POST/DELETE | `/api/classes…` | admin (+ `/mine` for everyone) |

## AI features (Gemini)

- **Teacher flow:** on a lesson, upload curriculum **photos** → Gemini reads them, writes a summary, proposes quiz questions → teacher approves → "publish" creates a **Quiz, Homework or Exam** students take (auto-graded, point rewards). One click also generates a **PDF explainer** of the material.
- **Homework & Exams:** dedicated page (📝 in the nav). Homework = practice (full marks earn points, due-dated, blocked when late). Exams = pass at 80% → earns the reward **and** the grade is recorded in the student gradebook (staff only see class averages).
- **Student flow:** every lesson has an **"Ask the AI tutor"** chat — answers are grounded in the lesson text, teacher notes, and the uploaded curriculum.
- The Gemini key/model live in `.env` (committed for the team). If a model is busy (503), fallback models are tried automatically (`GEMINI_FALLBACKS`).

## Team members

See **[SETUP-FRIENDS.md](SETUP-FRIENDS.md)** for how to connect your machine and the team workflow.
