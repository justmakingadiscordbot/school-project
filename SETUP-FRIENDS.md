# Team Setup Guide

Welcome! Follow these steps to connect your machine to our shared project and use OpenCode with us.

## 1. Prerequisites (one time only)

- Install [OpenCode](https://opencode.ai) (the AI coding tool the team uses)
- Install [Git](https://git-scm.com/downloads)
- Install [GitHub CLI](https://cli.github.com) (or via `winget install GitHub.cli`)
- Have a GitHub account and accept the collaboration invite email from the repo owner

## 2. Log in to GitHub

```bash
gh auth login
```

## 3. Clone the project

```bash
git clone https://github.com/justmakingadiscordbot/school-project.git
cd school-project
```

## 4. Open the project with OpenCode

Run this inside the `school-project` folder:

```bash
opencode
```

## 5. How we work together

- **Always pull first**: `git pull` before you start editing
- **Push your work**: when you finish a change, commit and push:

  ```bash
  git add -A
  git commit -m "Describe what you changed"
  git push
  ```

- Ask OpenCode to help you commit: "commit and push my changes" also works.

## Project structure

- `website/` — the public-facing website (HTML/CSS/JS)
- `app/` — the application side, linked to the website
