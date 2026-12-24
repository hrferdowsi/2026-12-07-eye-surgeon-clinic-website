# Dr Ferdousi: office website and booking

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
| `npm run dev` | Builds everything, then serves the public site and booking on `http://127.0.0.1:3000/` (`PORT`, `HOST` change it). The clinic portal is not served here; its "Sign in" link answers 404. For it, use `npm run dev:worker` (below) |
| `npm test` | Format check, type check (which builds the packages lint needs), lint, repository scans, unit and integration tests, build, a smoke test of the served site, the preview build and its checks, the browser tests of `web/`, then the regression suite in `e2e/` (`npm run test:e2e` alone; it builds and serves the product on its own scratch port and database, `E2E_PORT`, default 4120) |

## Other commands

| Command | Does |
|---|---|
| `npm run dev:worker` | The Worker (public site and clinic portal) on `http://localhost:8787/`, after applying the migrations to a local database and seeding the test logins (see "Production") |
| `npm run test:e2e:worker` | The regression suite against the Worker. The portal's browser tests run only here, not in `npm test`; the pipeline runs both |
| `npm run build` | Type-checks and builds the three packages and the static site into `OUT_DIR` (`out/`) |
| `npm run scan` | The repository scans alone: secrets, real phone numbers, inline styles and scripts, other origins, SQL outside the database module (standards section 12) |
| `npm run smoke` | After a build: starts the server on the real build and checks the home pages, `/healthz` and a clean stop |
| `npm audit --omit=dev --audit-level=high` | The dependency audit the pipeline runs |
| `npm run release-check` | Refuses to pass while any fact in `config/site.yaml` is a sample or unconfirmed by the doctor, or the office map was drawn for other coordinates (R5, R14). Not part of `npm test`: it fails until the doctor has confirmed everything |
| `npm run to-confirm` | Regenerates `config/TO-CONFIRM.md`, the list of facts awaiting the doctor (a test fails when it is stale) |
| `npm run photo-check` | Checks that the committed photographs carry no metadata |
| `npm run build:preview` | Writes the static preview into `out/preview` (see "Preview") |

## Configuration

Through environment variables; `.env.example` lists every one with a harmless value. Copy it to
`.env` only for local use; `.env` is never committed. In production the server refuses to start
without `CLIENT_HASH_KEY` (base64 of 32 random bytes) and `TRUSTED_PROXY`, and with `FAKE_NOW` set.
The facts shown on the site are in `config/site.yaml`; the texts in `content/`.

## Pipeline

`.github/workflows/ci.yml` runs `npm ci`, then `npm test` in three parts that run side by side
(`npm run test:static`, `npm run test:web` in four parts, and the regression suite in two halves), then
`npm run test:e2e:worker`, the dependency audit and `npm run test:perf`, on Node 26. Other jobs scan the
whole history for committed secrets with gitleaks, build the container image and lint the workflows with
actionlint. It needs no secret and no service. It runs only when GitHub Actions is turned on for
this repository.

## Preview

`npm run build:preview` writes every page of the site as plain files into `out/preview`
(`PREVIEW_DIR` changes it), to show the client on a static host. It is not the product: there is
no server behind it, and `npm run build`, `out/public` and the container image are not touched.

- **What works.** Every built page, in both languages. The pages only the server answers
  (booking, the confirmation and its calendar file, the request confirmations, check a booking,
  staff sign-in and the staff pages) stand at their real addresses, each showing one sample
  state. A form's button moves to the page its answer would lead to, so each flow can be walked:
  book a time, send a request, check and cancel a booking, sign in as staff and use the staff
  actions. Every other state is listed at `/preview/`, which the note on each page links to.
- **What is sample data.** Every name, number, reference, booking and request on those pages is
  invented (the test fixtures), and whatever is typed into a form is dropped: forms cannot send
  (`method="dialog"`), the preview's script takes `fetch` away, and a browser test fails on any
  request that is not a GET for one of the preview's own files. The office's facts are those of
  `config/site.yaml`, confirmed or not.
- **Repeat visits.** The preview carries the site's `sw.js`, rewritten with an allow-list of the
  built pages only: none of the `/preview/` states and none of the addresses only the server
  answers (booking, the confirmation, check, request, staff) is ever stored. `npm run test:preview`
  fails if the list holds one.
- **It is marked.** `robots.txt` refuses every path, every page carries `noindex` and a note in
  its language, and there is no sitemap.

`.github/workflows/preview.yml` builds the folder and publishes it to GitHub Pages. It starts
only by hand and nobody on the team runs it. The steps that are the repository owner's:

1. Settings, Pages, "Build and deployment": set the source to **GitHub Actions**.
2. Actions, "preview", **Run workflow** (branch `main`).
3. Settings, Pages, "Custom domain": enter the domain and add the DNS record GitHub names. The
   preview must be served at the root of its domain, because every link starts with `/`; under
   `<user>.github.io/<repository>/` the pages load without their styles and links.

## Production

The live site is on Cloudflare (Workers static assets, one Worker, D1) at drferdousi.com. The
user's steps and the manual `deploy` workflow are in `deploy/CLOUDFLARE.md`. The rest of this
section is the self-hosted target.

To run the Worker on this computer, with a local database and the portal's test logins:
`npm run dev:worker`, then open <http://localhost:8787/sign-in/>. The test logins are listed in
`shared/src/fixtures/portal.ts`; their password is `SEED_PASSWORD` in `.dev.vars`. The one login that must change its password
takes it once; delete the `.wrangler` folder to start again from the seed.

`deploy/` holds the container image, the compose file and the Caddy proxy file. `deploy/RUNNING.md`
explains how to start the site, release a version, add staff accounts, and schedule the daily
backup and clean-up. Nothing has been deployed.

## Layout

`shared/` the types, form rules and configuration loader both sides use; `web/` the renderer,
static build and browser scripts; `backend/` the server; `config/` and `content/` the facts and
the texts; `tools/` the repository checks and the preview build (`tools/preview/`); `deploy/` the
production files; `.github/` the pipeline and the preview workflow.
