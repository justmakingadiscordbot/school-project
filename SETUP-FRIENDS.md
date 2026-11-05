# Team Setup Guide

Welcome! Follow these steps to connect your machine to our shared project and use OpenCode with us.

## 1. Prerequisites (one time only)

- Install [Node.js](https://nodejs.org) (v20 or newer)
- Install [OpenCode](https://opencode.ai) — the AI coding tool the team uses
- Install [Git](https://git-scm.com/downloads) and [GitHub CLI](https://cli.github.com) (`winget install GitHub.cli`)
- Have a GitHub account and **accept the collaboration invite** from the repo owner

## 2. Log in to GitHub

```bash
gh auth login
```

## 3. Clone & run the project

```bash
git clone https://github.com/justmakingadiscordbot/school-project.git
cd school-project
npm install
npm start
```

Then open **http://localhost:3000** — the same server hosts the website AND the API.

## 4. Open the project with OpenCode

Run this inside the `school-project` folder:

```bash
opencode
```

What to ask it for (it does the work, you supervise):

- *"pull the latest first, then implement <feature>"*
- *"run the project and verify <feature> works"*
- *"commit and push my changes"*

The repo has an `AGENTS.md` with house rules OpenCode reads automatically
(always pull first, auto-push after every change, respect the layering and
the design language). Keep those rules in place — every teammate's session
depends on them.

## 5. Demo accounts

| Role | Email | Password |
|---|---|---|
| Admin | admin@school.edu | admin123 |
| Teacher | harperr@school.edu | teacher123 |
| Teacher | okafor@school.edu | teacher123 |
| Student | alex@student.edu | student123 |
| Student | maya@student.edu | student123 |
| Student | sam@student.edu | student123 |

The Gemini AI key ships in the committed `.env` — AI features work right after cloning.

## 6. How we work together

- **Always pull first**: `git pull` before you start editing
- **Push your work** when you finish a change:

  ```bash
  git add -A
  git commit -m "Describe what you changed"
  git push
  ```

- Ask OpenCode to help: *"commit and push my changes"* also works.
- `data/` (the local SQLite file) is **gitignored** — everyone gets their own database, seeded automatically on first run (see `.env.example` to customize).

## 7. Who publishes, who hosts

Roles are deliberately split (and your write access to the repo is permanent —
nothing about hosting changes it):

- **Contributors (you)**: clone, improve, commit, push. Every pushed commit is a
  published version of the code. You never host the live site — no obligation
  to keep your machine on.
- **The repo owner**: runs `host.bat` on their PC. That single window is the
  live environment (website + API + database) for the phones and for anyone
  visiting the public HTTPS address it prints. Owner keeps PC on during use.

New version hits your phone-machine flow:

1. Owner pulls: `git pull`
2. Owner restarts the server window (or reruns `host.bat`)
3. Installs anything new only if `package.json` changed: `npm install`

For the phone app there is nothing to reinstall for content changes — the app
loads whatever the server serves. Rebuild the APK only when the wrapper itself
changes (rare).

## Project structure

Multi-module app: `src/routes` → `src/services` → `src/db` (see README.md for the full layout). Website lives in `public/` and is served by the same server at http://localhost:3000.
