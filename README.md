# Dr Ferdousi: office website and booking

The office's own site (Persian, English, Arabic and Tajik) with online booking and the clinic portal.
Plan, design and architecture live in the job folder beside this repository's working copy.

## Requirements

Node.js 26 (`.nvmrc`) and npm 11. Nothing else: the database is a local D1 that Wrangler keeps in a
folder; no Cloudflare account or token is needed. The browser
tests of `web/` use Playwright's Chromium, and the end-to-end tests in `e2e/` use Chromium and WebKit;
install both once with `npm exec -w web -- playwright install chromium webkit`
(on Linux add `--with-deps`).

## The three commands (from this directory)

| Command | Does |
|---|---|
| `npm ci` | Installs everything from the lockfile |
| `npm run dev:worker` | Builds everything, then serves the public site, booking and the clinic portal on `http://localhost:8787/` with the Worker in Wrangler's local mode, after applying the migrations to a local database and seeding the test logins (see "Production") |
| `npm test` | Format check, type check (which builds the packages lint needs), lint, repository scans, unit and integration tests, build, a smoke test of the served site, the preview build and its checks, the scans again over the built pages, the browser tests of `web/`, then the regression suite in `e2e/` against the Worker (`npm run test:e2e` alone; it builds and serves the product on its own scratch port and database, `E2E_PORT`, default 4120, and the 23 ports above it) |

## The Node server is frozen

The site runs on the Cloudflare Worker (`backend/worker/`). The Node server (`backend/src`,
`npm run dev`, `deploy/`) is frozen at the last release, the cr-10 release on `main`, commit
`b4272f3`. It gets no cr-11 change and serves no portal; `backend/src` changes only where
`@clinic/backend/pure` needs it. No release, container or deployment has been changed. The pipeline
no longer builds the container image. Some tests still use the frozen server: its unit tests in
`backend/test`, the flow tests in `web/e2e/flows`, and the specs in `e2e/` that build a site from an
edited configuration.

## Other commands

| Command | Does |
|---|---|
| `npm run dev` | The frozen Node server: the public site and booking on `http://127.0.0.1:3000/` (`PORT`, `HOST` change it), without the portal (its "Sign in" link answers 404) |
| `npm run test:e2e` | The regression suite against the Worker, as part of `npm test` and the pipeline (`test:e2e:worker` is the same command) |
| `npm run test:perf` | The performance budgets (about 15 minutes): builds, serves with the Worker locally, measures every page type against its limit (bytes, largest paint, layout shift, two slowed networks), the homes at `/` by country, every built page's HTML in every state of the online services, and one page of each state in the browser; prints the deployment's files, size and build time beside those from before the states and where the build's time goes; runs the home totals and Lighthouse; `-- --only=types` or `-- --only=pages` runs one half. Leaves `out/` built from the shipped configuration |
| `npm run deploy -- --dry-run` | Builds and lets Wrangler bundle what a deploy would upload, without sending anything. The script always passes `--dry-run`; a real deploy is the manual `deploy` workflow |
| `npm run build` | Type-checks and builds the three packages and the static site into `OUT_DIR` (`out/`) |
| `npm run scan` | The repository scans alone: secrets, real phone numbers, inline styles and scripts, other origins, changes to the append-only tables, separators in codes, retired names, second words for the office, physical left and right in the styles, a cache section in the Wrangler configuration, retired words and cookie names the contract does not hold (standards sections 12 and 13h). `npm run scan:built`, after the builds, also requires the built pages. What stands today and which task removes it is listed in `tools/scan-allowance.yaml` |
| `npm run smoke` | After a build: starts the Worker locally on the real build and checks the home pages, `/healthz` and booking |
| `npm audit --omit=dev --audit-level=high` | The dependency audit the pipeline runs |
| `npm run release-check` | Refuses to pass while any fact in `config/site.yaml` is a sample or unconfirmed by the doctor, or the office map was drawn for other coordinates (R5, R14). Not part of `npm test`: it fails until the doctor has confirmed everything |
| `npm run to-confirm` | Regenerates `config/TO-CONFIRM.md`, the list of facts awaiting the doctor (a test fails when it is stale) |
| `npm run photo-check` | Checks that the committed photographs are the approved ones, byte for byte, without metadata (also in `npm test`) |
| `npm run build:preview` | Writes the static preview into `out/preview` (see "Preview") |

## Configuration

Through environment variables; `.env.example` lists every one with a harmless value. Copy it to
`.env` only for local use; `.env` is never committed. In production the server refuses to start
without `CLIENT_HASH_KEY` (base64 of 32 random bytes) and `TRUSTED_PROXY`, and with `FAKE_NOW` set.
The facts shown on the site are in `config/site.yaml`; the texts in `content/`.

## Pipeline

`.github/workflows/ci.yml` runs `npm ci`, then `npm test` in three parts that run side by side
(the parts of `npm run test:static`, the Worker's unit tests and the web unit tests each in two
jobs of their own, `npm run test:web` in six parts with three browser workers, and the regression suite on the Worker in six, cut by spec
file into parts of about the same time: `node tools/e2e-parts.mjs 1/6` runs one of them; a failed browser part uploads Playwright's results, kept 7 days), on Node 26. Other jobs run the dependency audit and `npm run test:perf` (two jobs, `audit-perf (types)` and `audit-perf (pages)`), scan the whole
history for committed secrets with gitleaks and lint the workflows with actionlint. It needs no secret and no service. It runs only when GitHub Actions is turned on for
this repository.

The jobs that need a browser install it with `.github/scripts/install-browsers.sh`: the downloads
(system packages, then browsers) have a time limit and one more try, the second from Ubuntu's main
archive, for the times the runner's mirror is very slow.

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
