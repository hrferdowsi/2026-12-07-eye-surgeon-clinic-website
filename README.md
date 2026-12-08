# Dr Ferdowsi: office website and booking

The office's own site (Persian and English) with online booking and the staff pages.
Plan, design and architecture live in the job folder beside this repository's working copy.

## Requirements

Node.js 26 (`.nvmrc`) and npm 11. Nothing else: the database is a local SQLite file. The browser
tests use Playwright's Chromium; install it once with `npm exec -w web -- playwright install chromium`
(on Linux add `--with-deps`).

## The three commands (from this directory)

| Command | Does |
|---|---|
| `npm ci` | Installs everything from the lockfile |
| `npm run dev` | Builds everything, then serves the site on `http://127.0.0.1:3000/` (`PORT`, `HOST` change it) |
| `npm test` | Format check, type check (which builds the packages lint needs), lint, repository scans, unit and integration tests, build, a smoke test of the served site, browser tests |

## Other commands

| Command | Does |
|---|---|
| `npm run build` | Type-checks and builds the three packages and the static site into `OUT_DIR` (`out/`) |
| `npm run scan` | The repository scans alone: secrets, real phone numbers, inline styles and scripts, other origins, SQL outside the database module (standards section 12) |
| `npm run smoke` | After a build: starts the server on the real build and checks the home pages, `/healthz` and a clean stop |
| `npm audit --omit=dev --audit-level=high` | The dependency audit the pipeline runs |
| `npm run release-check` | Refuses to pass while any fact in `config/site.yaml` is a sample or unconfirmed by the doctor, or the office map was drawn for other coordinates (R5, R14). Not part of `npm test`: it fails until the doctor has confirmed everything |
| `npm run to-confirm` | Regenerates `config/TO-CONFIRM.md`, the list of facts awaiting the doctor (a test fails when it is stale) |
| `npm run photo-check` | Checks that the committed photographs carry no metadata |

## Configuration

Through environment variables; `.env.example` lists every one with a harmless value. Copy it to
`.env` only for local use; `.env` is never committed. In production the server refuses to start
without `CLIENT_HASH_KEY` (base64 of 32 random bytes) and `TRUSTED_PROXY`, and with `FAKE_NOW` set.
The facts shown on the site are in `config/site.yaml`; the texts in `content/`.

## Pipeline

`.github/workflows/ci.yml` runs `npm ci`, `npm test`, the dependency audit and, once it exists,
`npm run test:perf`, on Node 26; a second job scans the whole history for committed secrets with
gitleaks. It needs no secret and no service. It runs only when GitHub Actions is turned on for
this repository.

## Production

`deploy/` holds the container image, the compose file and the Caddy proxy file. `deploy/RUNNING.md`
explains how to start the site, release a version, add staff accounts, and schedule the daily
backup and clean-up. Nothing has been deployed.

## Layout

`shared/` the types, form rules and configuration loader both sides use; `web/` the renderer,
static build and browser scripts; `backend/` the server; `config/` and `content/` the facts and
the texts; `tools/` the repository checks; `deploy/` the production files; `.github/` the pipeline.
