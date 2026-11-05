# AGENTS.md — rules for OpenCode sessions in this repo

This is a shared team project. Every teammate edits the same GitHub repo. Follow these rules in every session.

## Workflow rules (always)

1. **Pull first, always**: run `git pull` before making any edits.
2. **Push after finishing**: when a change is complete, `git add` the relevant files, commit with a clear message describing what changed, and `git push`.
3. **Never rewrite history**: no force pushes, no rebase of `main`.
4. **Pull before pushing**: if the push is rejected, `git pull --rebase=false`, resolve conflicts keeping both teammates' intent where possible, then push.

## Project architecture

- Stack: Node.js + Express 5, SQLite (better-sqlite3), JWT auth, vanilla JS frontend.
- Backend layering — respect it in all changes:
  - `src/routes/*` — HTTP handling only (status codes, req/res). No SQL or business logic.
  - `src/services/*` — business logic + SQL via `src/db/index.js`. Throw `ApiError` for expected failures.
  - `src/db/` — the SQLite connection, `schema.sql`, and seed data. Keep the schema in SQL, don't create tables from JS.
  - `src/middleware/*` — logger, JWT (`authRequired`, `requireRole`), central error handler.
  - `src/config` — all environment/config access, read `process.env` only there.
- Frontend: `public/` pages + `public/js/` modules. All API calls go through `public/js/api.js` (attaches the JWT automatically).
- New API features: add a route module in `src/routes`, mount it in `routes/index.js`, and put logic in a matching `src/services` module. Follow the existing pattern.

## Conventions

- CommonJS (`require`/`module.exports`) — match existing files.
- Small focused modules; descriptive names; no inline `process.env` access outside config.
- Validations: services throw new `ApiError(4xx, message)` with friendly messages (the client displays them directly).
- Roles: `admin`, `teacher`, `student` — protect staff-only endpoints with `authRequired` + `requireRole(...)`.

## Local environment

- Run: `npm install`, then `npm start` → http://localhost:3000 (website + API on one server).
- The SQLite file in `data/` is gitignored and auto-seeded on first start (`SEED_ON_START` in `.env`, copy from `.env.example`). Never commit `.env` or `data/`.
- Demo accounts: admin@school.edu / admin123 · harper@school.edu / teacher123 (teacher) · alex@student.edu / student123.

## Testing changes

After modifying the backend: restart the server and verify the affected endpoint (e.g. with browser or curl). Report what you tested to the user.
