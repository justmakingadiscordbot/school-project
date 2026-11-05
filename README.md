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
| GET | `/api/dashboard/stats` | logged in |

## Team members

See **[SETUP-FRIENDS.md](SETUP-FRIENDS.md)** for how to connect your machine and the team workflow.
