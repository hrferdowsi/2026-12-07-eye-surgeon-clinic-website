# Dr Ferdowsi: office website and booking

The office's own site (Persian and English) with online booking and the staff pages.
Plan, design and architecture live in the job folder beside this repository's working copy.

## Requirements

Node.js 26 (`.nvmrc`) and npm 11. Nothing else: the database is a local SQLite file.

## Commands (from this directory)

| Command | Does |
|---|---|
| `npm ci` | Installs everything from the lockfile |
| `npm test` | Lint, format check, type check, repository scans, unit and integration tests, build, browser tests |
| `npm run build` | Type-checks and builds the three packages (and, from task W1, the static site into `OUT_DIR`) |
| `npm run dev` | Builds, then starts the server on `PORT` (from task B2) |
| `npm run scan` | The repository scans alone (standards section 12) |
| `npm run photo-check` | Checks that the two committed photographs carry no metadata |

Configuration is through environment variables; `.env.example` lists every one with a harmless
value. The facts shown on the site are in `config/site.yaml`.

## Layout

`shared/` the types, form rules and configuration loader both sides use; `web/` the renderer,
static build and browser scripts; `backend/` the server; `config/` and `content/` the facts and
the texts; `tools/` the repository checks.
