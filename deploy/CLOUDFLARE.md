# Running the site on Cloudflare (drferdousi.com)

This is the live target (plan `changes/cr-7/plan.md`, section 3; standards 13f). The site is the
built pages as Workers static assets plus one Worker, `clinic`, on a D1 database, also called
`clinic`. The Node server and the Docker files (`deploy/RUNNING.md`) stay as the self-hosted
target; this guide does not touch them.

**The team deploys nothing.** No agent runs the deploy workflow or any remote Wrangler command:
every release is started by you (GitHub, Actions, "deploy" shows the ones so far). The set-up
steps below are yours, once. The public site fits Cloudflare's free plan; the clinic portal needs
Workers Paid ($5 a month, step 11).

Commands starting with `npx wrangler` or `npm run` are run on your Mac in the repository's
`product/` folder after `npm ci`. Wrangler is installed with the project (version 4.176.1); no
global install is needed.

**Your commands on the live database need `-c deploy/d1-remote.toml`** (steps 5, 8 and 9 show
it). `wrangler.toml` holds a placeholder database id, which only the deploy workflow replaces, on
its runner. Without the flag Wrangler looks for that placeholder, which is not your database. The
file named by the flag holds no id, so Wrangler finds `clinic` by its name in your account. There
is no id to copy, and do not write one into `wrangler.toml`.

## Releasing the portal (sign-in, patient records, staff roles)

This applies to the first release whose `main` holds
`backend/worker/migrations/0003_portal.sql`. Until that file is there, there is no portal to
release. The site is already live, so do these in this order:

1. **Switch to Workers Paid** (step 11), before anything is deployed. Without it, sign-in fails
   with Cloudflare error 1102.
2. **Make a restore point** before the deploy workflow applies migration 0003 to the live
   database. In `product/`, on your Mac, print the time and write it down, then take the export of
   step 9:

   ```
   date -u +%Y-%m-%dT%H:%M:%SZ
   ```

3. **Extend the rate-limit rule** with the portal's paths (step 6).
4. **Run the deploy workflow** (step 4). It applies every migration the live database does not have yet (0003 onwards)
   and deploys the portal.
   Staff accounts you already have become admins and keep their user name and password.
5. **Make the first admin**, if you have none yet (step 5).

If the release has to be undone, undo both halves, because the old code cannot use the new
database and the new code cannot use the old one: in the dashboard, Workers & Pages, `clinic`,
Deployments, roll back to the previous version; then restore the database to the time you wrote
down (step 8). Bookings and requests made after that time are lost.

The portal is for test data only until you have decided where real patient records are kept.

## What you need

- A Cloudflare account with the zone `drferdousi.com` on it (its nameservers already at Cloudflare).
- The `gh` command signed in as `hrferdowsi`, and Node (see `.nvmrc`).
- The release on the `main` branch: the workflow deploys `main` only.

## 1. Account ID

Cloudflare dashboard, Workers & Pages. "Account ID" is in the right-hand column (it is also on
the Overview page of `drferdousi.com`, under "API"). Copy it.

## 2. API token

Dashboard, avatar (top right), My Profile, API Tokens, Create Token, "Create Custom Token".

- Token name: `clinic-deploy`.
- Permissions, one row each:
  - Account, Workers Scripts, Edit
  - Account, D1, Edit
  - Account, Account Settings, Read
  - Zone, Workers Routes, Edit
  - Zone, DNS, Edit (the custom domain creates its DNS record). This one is assumed: if the
    first deploy works without it, remove it from the token.
- Account Resources: Include, your account.
- Zone Resources: Include, Specific zone, `drferdousi.com`.
- TTL: optional (a short one is safer; make a new token when it expires).

Create the token and copy it. It is shown once.

## 3. Store both values as repository secrets

Each command asks for the value on the terminal, so it never lands in the shell history or a file:

```
gh secret set CLOUDFLARE_API_TOKEN --repo hrferdowsi/2026-12-07-eye-surgeon-clinic-website
gh secret set CLOUDFLARE_ACCOUNT_ID --repo hrferdowsi/2026-12-07-eye-surgeon-clinic-website
```

(Or in GitHub: the repository, Settings, Secrets and variables, Actions, New repository secret.)
The names must be exactly these two. Nothing else is stored on GitHub.

## 4. Run the deploy workflow

GitHub, the repository, Actions, "deploy" (left list), "Run workflow", branch `main`, Run.

The workflow, which only ever starts this way and never on a push:

1. checks out `main` and runs `npm ci`, `npm run build` and `npm test -w backend` (the Worker's
   tests);
2. finds the D1 database `clinic` or creates it, and writes its id into `wrangler.toml` on the
   runner only (the file in git keeps a placeholder);
3. runs `wrangler d1 migrations apply DB --remote`;
4. runs `wrangler deploy`, which attaches `drferdousi.com` and `www.drferdousi.com` as custom
   domains (Cloudflare adds their DNS records and certificates);
5. creates the Worker secret `CLIENT_HASH_KEY` only when it does not exist, without printing it
   (after the deploy, because the Worker then certainly exists);
6. requests `https://drferdousi.com/healthz`, `/` and `/booking/` and requires status 200 and a
   `Content-Security-Policy` header on each, retrying for about 2.5 minutes while the certificate
   is issued.

It never creates `STAFF_PASSWORD_KEY`; that is step 5. Until you do step 5, the site is up and
nobody can sign in. The workflow can be run again at any time to release a new
version of `main`; it leaves the database, the secrets and the staff accounts as they are.

## 5. First admin login

The first admin is made on your Mac; every other staff login is then made by an admin on the site.
Do this after the deploy of step 4, which creates the database table the login goes into.

1. Sign Wrangler in once: `npx wrangler login` (a browser window opens).
2. **The live site, drferdousi.com, has its password key** (`STAFF_PASSWORD_KEY`) since
   2026-12-25. It had none before that date. For the live site, do not make another one: on a new
   Mac or in a fresh clone, copy your key file, `backend/worker/.staff-key`, from where you kept
   it into the same place in this `product/` folder, then do item 3. Only a site that has never
   had a key (a new set-up) has no file to copy: do item 4 in place of item 3.
3. **With the key file in place**, create the login, in `product/`:

   ```
   npm run staff:sql -w backend -- <user name>
   ```

   Do not add `--new-key`, and run no `secret put` command: a new key does not match the live one.
   Without the key file the command refuses and writes nothing.

4. **Only for a site that has never had a key**, instead of item 3, make the key together with the
   login:

   ```
   npm run staff:sql -w backend -- --new-key <user name>
   ```

   It creates `backend/worker/.staff-key` and prints the command that stores it. Run that once:

   ```
   npx wrangler secret put STAFF_PASSWORD_KEY < backend/worker/.staff-key
   ```

   Keep the key file safe, and never commit it. If the file is already there, the command refuses
   `--new-key`.

   Item 3 and item 4 ask for no password. Each shows a **one-time password** once on the
   terminal. Write it down now: it is not saved anywhere and cannot be shown again. The site
   makes you choose your own password (at least 12 characters) the first time you sign in, and a
   one-time password lapses after seven days.

5. The command also writes a small SQL file in your temporary folder (it holds a hash, never the
   password) and prints a `wrangler d1 execute` line with its path. Run that line. It must contain
   `-c deploy/d1-remote.toml`; if it does not, run this one with the printed path at the end:

   ```
   npx wrangler d1 execute clinic --remote -c deploy/d1-remote.toml --file <the printed path>
   ```

6. Delete the SQL file. Then open `https://drferdousi.com/sign-in/`, sign in with the user name
   and the one-time password, and choose your password.

For an admin who is locked out or has forgotten the password, run items 3, 5 and 6 again with the
same user name.

**Never change (rotate) `STAFF_PASSWORD_KEY`, except after a leak.** Every password on the site,
staff's and patients', is checked together with this key, so a new key makes all of them fail at
once and nobody can change them back. After a leak: move the old key file aside, run `staff:sql`
with `--new-key` for the admin (item 4), store the new key with the line it prints, apply the SQL
(item 5), and have staff give everyone else a new one-time password. The same is needed if the key
file is lost and the secret on the site has to be replaced.

## 6. Dashboard settings for drferdousi.com

- SSL/TLS, Overview: set the mode to "Full (strict)" (harmless: the Worker has no origin server).
- SSL/TLS, Edge Certificates: "Always Use HTTPS" on; "Minimum TLS Version" 1.2.
- Security, WAF, Rate limiting rules, Create rule (the free plan allows one). If you already have
  the `forms` rule, edit it and replace its expression:
  - Name: `forms`.
  - Expression (Edit expression):

    ```
    (http.request.method eq "POST" and (
      starts_with(http.request.uri.path, "/booking/") or
      starts_with(http.request.uri.path, "/request/") or
      starts_with(http.request.uri.path, "/abroad/request/") or
      starts_with(http.request.uri.path, "/check/") or
      starts_with(http.request.uri.path, "/staff/") or
      starts_with(http.request.uri.path, "/sign-in/") or
      starts_with(http.request.uri.path, "/sign-up/") or
      starts_with(http.request.uri.path, "/password/") or
      starts_with(http.request.uri.path, "/en/sign-in/") or
      starts_with(http.request.uri.path, "/en/sign-up/") or
      starts_with(http.request.uri.path, "/en/password/") or
      starts_with(http.request.uri.path, "/en/") or
      starts_with(http.request.uri.path, "/ar/") or
      starts_with(http.request.uri.path, "/tg/")))
    ```

  The three `/en/...` portal lines are already covered by the `/en/` line; they are listed so
  that they stay protected if that line is ever narrowed.

  - Same characteristics: IP. Requests: 20. Period: 10 seconds. Action: Block. Duration: 10
    seconds.

  This sits beside the limits in the database, which stay the real rule.

## 7. blueanars.com redirect

Its DNS must be on Cloudflare for a Redirect Rule to work.

- If `blueanars.com` is already a zone in this account: Dashboard, `blueanars.com`, DNS, Records,
  add two proxied records (orange cloud): type AAAA, name `@`, value `100::`; and type AAAA, name
  `www`, value `100::`.
- If it is registered elsewhere: Dashboard, Add a domain, `blueanars.com`, the Free plan; then
  change the nameservers at the registrar to the two Cloudflare gives you, wait until the zone is
  "Active", and add the two records above. The registrar's own URL forwarding is the fallback.
- Then: `blueanars.com`, Rules, Redirect Rules, Create rule, "Custom filter expression":

  ```
  (http.host eq "blueanars.com") or (http.host eq "www.blueanars.com")
  ```

  Then: Dynamic, expression `concat("https://drferdousi.com", http.request.uri.path)`, status
  code 301. Keep "Preserve query string" on. Deploy.
- A GitHub Pages stub can only use a meta refresh, not a 301: it is the last resort.
- After the switch, remove the GitHub Pages custom domain and turn Pages off: GitHub, the
  repository, Settings, Pages. (Agents cannot change repository settings.)

## 8. Restore: Time Travel

D1 keeps the database's history for 30 days on Workers Paid (7 on the free plan).

```
npx wrangler d1 time-travel info clinic -c deploy/d1-remote.toml
npx wrangler d1 time-travel restore clinic -c deploy/d1-remote.toml --timestamp=<time, e.g. 2026-12-30T09:00:00Z>
```

`info` shows the current bookmark and the restorable period. `restore` rewinds the whole
database to that moment, so everything written after it is lost; it prints the bookmark from
before the restore, so you can undo it by running `restore` again with `--bookmark=<that value>`
in place of `--timestamp`. Keep `-c deploy/d1-remote.toml` on it, also when a command that
Wrangler prints comes without it.

## 9. Manual export (your own copy)

Time Travel is shorter than the 30 days the clinic's own backup kept. Take a copy now and then
(for example weekly); it holds patient data, so it goes outside the repository folder and
outside the Mac's synced folders (Desktop, Documents, iCloud Drive). The first line makes the
folder, readable by you only:

```
mkdir -p "$HOME/clinic-backups" && chmod 700 "$HOME/clinic-backups"
npx wrangler d1 export clinic --remote -c deploy/d1-remote.toml --output="$HOME/clinic-backups/clinic-$(date +%F).sql"
```

The file is plain SQL. Treat it like the database: encrypt it or keep it on an encrypted disk,
and delete old copies.

## 10. CPU check after a day of use

Dashboard, Workers & Pages, `clinic`, Metrics: look at "CPU time" (P99) and any "Exceeded CPU"
errors. Ordinary pages should stay under 10 ms. Signing in, signing up, changing a password and
issuing a one-time password take about 30 to 100 ms on purpose, to make passwords hard to guess.

## 11. Workers Paid

Dashboard, Workers & Pages, Plans, Workers Paid ($5 a month). Do this yourself before the portal is
deployed: on the free plan a request may use 10 ms of CPU, so sign-in fails with Cloudflare error
1102 ("Worker exceeded resource limits"). Nothing in the project changes. The paid plan also keeps
30 days of database history (step 8) and covers more than 100 000 requests a day.

## 12. If something fails

| Where | What it means |
|---|---|
| "Check that the two Cloudflare secrets are set" fails | Step 3 was not done, or a name is misspelled. |
| A step with `d1` or `deploy` answers 10000 or "Authentication error" | The token lacks a permission of step 2, or its zone/account resources are wrong. Edit the token, then run the workflow again. |
| "Check the live site" fails | Open the page in a browser. Wait a few minutes after the first deploy (certificate), then run the workflow again. |
| A `d1` command on your Mac says the database was not found | `-c deploy/d1-remote.toml` is missing (see the top of this guide), or the deploy of step 4 has not run yet. |
| `staff:sql` refuses and names `--new-key` and section 5 | The key file `backend/worker/.staff-key` is not there. If the site already has `STAFF_PASSWORD_KEY`, copy your key file into place (step 5, item 2); add `--new-key` only for a site that has never had a key (item 4). |
| Sign-in fails with error 1102 | The account is not on Workers Paid (step 11). |
| Nobody can sign in, everything else works | `STAFF_PASSWORD_KEY` is not stored (step 5, item 4) or was replaced, or the login was not created (item 5). |
