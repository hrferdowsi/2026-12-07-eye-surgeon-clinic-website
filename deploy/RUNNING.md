# Running the site in production

Nothing here has been deployed. The live site at drferdousi.com runs on Cloudflare instead:
see [CLOUDFLARE.md](CLOUDFLARE.md). This page is the self-hosted target. These files let the clinic, or whoever hosts it, run the site on
one machine with Docker. Architecture section 9 describes the layout. One container runs the
Node server with SQLite, and Caddy sits in front of it to handle TLS.

## Once

1. Put the real facts in `config/site.yaml`, then run `npm run release-check` from `product/`.
   It must pass before a release.
2. In `deploy/`, create `.env`. It is never committed.

   ```
   SITE_ADDRESS=clinic.example     # the domain in config site.url, without https://
   CLIENT_HASH_KEY=<output of: openssl rand -base64 32>
   ```

3. Point the domain's DNS at the machine and open ports 80 and 443.

## Start, release, stop

From `product/deploy/`:

| What | Command |
|---|---|
| Build and start | `docker compose up -d --build` |
| Release a new version | `git pull`, `npm run release-check` (from `product/`), then `docker compose up -d --build app`. The database stays on the volume, and schema changes are applied at start. |
| Logs | `docker compose logs -f app` (no patient data: route patterns and status only) |
| Stop | `docker compose down`. The volumes, and with them the data, stay. |

Run exactly one `app` container. SQLite and the attempt limits assume a single process.

## Repeat visits: the service worker

The site ships one service worker, `/sw.js`, written by the build. It speeds up a returning
visitor's second page view and nothing else.

- **What it stores.** Only same-origin GET responses with status 200: the public pages the build
  produced (its allow-list) and the fingerprinted files under `/assets/`. Only what the visitor
  opened is stored; nothing is fetched ahead, and at most 60 pages are kept.
- **What it never stores or answers.** Booking, the confirmation and ticket pages, check a
  booking, requests, staff pages, the calendar file, `/preview/` pages, any POST, and any
  response that is `no-store`. The build refuses an allow-list that names one of them.
- **Every release changes the build id.** The id comes from the built pages and assets, so a
  release that changes any of them gives the worker a new id. The new worker deletes the caches of
  the old id when it activates; a release that changes nothing keeps the id and the caches.
  There is nothing to clear by hand.
- **The kill switch, `SW_KILL`.** `1` builds the worker that deletes every cache it made and then
  unregisters itself; `0` or unset builds the normal one; any other value stops the build with one
  line naming it. Use it when a stored page must not be served again at all, for example when a
  wrong fact was published and the old pages must go from visitors' browsers at their next visit
  rather than when their cache turns over. Release with it set, keep it for as long as visitors
  who kept the old worker may still return (weeks), then release again without it:
  `SW_KILL=1 docker compose up -d --build app`, later `docker compose up -d --build app`.
  Outside Docker: `SW_KILL=1 npm run build`.

## Staff accounts (R30)

```
docker compose exec -it app node backend/dist/commands/staff.js add <name>
docker compose exec -it app node backend/dist/commands/staff.js password <name>
```

The password is typed at the prompt. It must be at least 12 characters.

## Daily jobs (R37, R37a)

The server already runs the clean-up once a day on its own. Add both jobs to the host's
scheduler as well, for example in `crontab -e` on the host:

```
15 3 * * *  cd /path/to/product/deploy && docker compose exec -T app node backend/dist/commands/backup.js
45 3 * * *  cd /path/to/product/deploy && docker compose exec -T app node backend/dist/commands/cleanup.js
```

These are the `backup` and `cleanup` commands of standards section 3, run inside the container.
The backup writes `clinic-<UTC time>.db` to `/data/backups` on the volume, with mode 0600, and
deletes copies older than 30 days. Copy that folder off the machine as well. A backup kept on
the same disk does not survive the loss of that disk.

## Restore

```
docker compose stop app
docker compose run --rm --entrypoint sh app -c 'cp /data/backups/clinic-<time>.db /data/clinic.db && rm -f /data/clinic.db-wal /data/clinic.db-shm'
docker compose start app
```

## What the files do

- `Dockerfile`: Node 26 on Debian slim. It builds the site, then copies only the built output,
  the migrations and the production dependencies. `sharp` and the build tools are not in it. It
  runs as the `node` user, with `/data` as the only volume.
- `compose.yaml`: `app` (not published) and `proxy` (ports 80 and 443) on a private network.
  `TRUSTED_PROXY` is the proxy's fixed address, so each visitor gets their own attempt limit.
- `Caddyfile`: automatic TLS, HTTP/2, HSTS, no access log, no compression of its own (Node
  compresses), and `Host` passed through unchanged.
