# Running the site on Cloudflare (drferdousi.com)

This is the live target (plan `changes/cr-7/plan.md`, section 3; standards 13f). The site is the
built pages as Workers static assets plus one Worker, `clinic`, on a D1 database, also called
`clinic`. The Node server and the Docker files (`deploy/RUNNING.md`) stay as the self-hosted
target; this guide does not touch them.

**Nothing has been deployed.** No agent runs the deploy workflow or any remote Wrangler command.
Every step below is yours, once. It all fits Cloudflare's free plan, except the one case in
step 11.

Commands starting with `npx wrangler` or `npm run` are run on your Mac in the repository's
`product/` folder after `npm ci`. Wrangler is installed with the project (version 4.176.1); no
global install is needed.

**Your commands on the live database need `-c deploy/d1-remote.toml`** (steps 5, 8 and 9 show
it). `wrangler.toml` holds a placeholder database id, which only the deploy workflow replaces, on
its runner. Without the flag Wrangler looks for that placeholder, which is not your database. The
file named by the flag holds no id, so Wrangler finds `clinic` by its name in your account. There
is no id to copy, and do not write one into `wrangler.toml`.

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
nobody can sign in at `/staff/`. The workflow can be run again at any time to release a new
version of `main`; it leaves the database, the secrets and the staff accounts as they are.

## 5. First staff login

On your Mac, in `product/` (the `staff:sql` command comes with the Worker, task cr-7-T4, and
is not in the repository until that task is merged; this guide is written against its stated
interface):

1. Sign Wrangler in once: `npx wrangler login` (a browser window opens).
2. Create the account:

   ```
   npm run staff:sql -w backend -- <user name>
   ```

   It asks for no password. It generates one and shows it **once** on the terminal (26
   characters in groups, for example `xxxxx-xxxxx-...`; dashes and capitals do not matter when
   signing in). Write it down now: it is not saved anywhere and cannot be shown again. To
   change or reset a password, run the command again for the same name.

3. The first run also creates the key file `backend/worker/.staff-key` (32 random bytes, mode
   0600, ignored by git) and prints, once, the one command that stores it as the Worker secret.
   Run it:

   ```
   npx wrangler secret put STAFF_PASSWORD_KEY < backend/worker/.staff-key
   ```

   Keep `backend/worker/.staff-key` safe, and never commit it. If it is lost, no password made
   with it can be checked: store a new key and run `staff:sql` again for every account.

4. The command also writes a small SQL file in your temporary folder (it holds a hash, never the
   password) and prints a `wrangler d1 execute` line with its path. Do not run the printed line
   as it is: run this one, which has `-c deploy/d1-remote.toml`, with the printed path at the end:

   ```
   npx wrangler d1 execute clinic --remote -c deploy/d1-remote.toml --file <the printed path>
   ```

5. Delete the SQL file. Then open `https://drferdousi.com/staff/` and sign in with the user name
   and the password you wrote down.

`STAFF_PASSWORD_KEY` must be stored (step 3) once before the first sign-in works, and the
database command (step 4) once for each account.

## 6. Dashboard settings for drferdousi.com

- SSL/TLS, Overview: set the mode to "Full (strict)" (harmless: the Worker has no origin server).
- SSL/TLS, Edge Certificates: "Always Use HTTPS" on; "Minimum TLS Version" 1.2.
- Security, WAF, Rate limiting rules, Create rule (the free plan allows one):
  - Name: `forms`.
  - Expression (Edit expression):

    ```
    (http.request.method eq "POST" and (
      starts_with(http.request.uri.path, "/booking/") or
      starts_with(http.request.uri.path, "/request/") or
      starts_with(http.request.uri.path, "/abroad/request/") or
      starts_with(http.request.uri.path, "/check/") or
      starts_with(http.request.uri.path, "/staff/") or
      starts_with(http.request.uri.path, "/en/") or
      starts_with(http.request.uri.path, "/ar/") or
      starts_with(http.request.uri.path, "/tg/")))
    ```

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

D1 keeps the database's history for 7 days on the free plan (30 on Workers Paid).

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
errors. The free plan allows 10 ms of CPU a request. A staff sign-in is one HMAC and should be
well inside it.

## 11. When to switch to Workers Paid

If staff sign-in fails with Cloudflare error 1102 ("Worker exceeded resource limits"), or the
metrics show the P99 over 10 ms: Dashboard, Workers & Pages, Plans, Workers Paid ($5 a month).
Nothing in the project changes. The same applies if requests pass 100 000 a day (every request,
static files included, goes through the Worker; see plan section 1).

## 12. If something fails

| Where | What it means |
|---|---|
| "Check that the two Cloudflare secrets are set" fails | Step 3 was not done, or a name is misspelled. |
| A step with `d1` or `deploy` answers 10000 or "Authentication error" | The token lacks a permission of step 2, or its zone/account resources are wrong. Edit the token, then run the workflow again. |
| "Check the live site" fails | Open the page in a browser. Wait a few minutes after the first deploy (certificate), then run the workflow again. |
| A `d1` command on your Mac says the database was not found | `-c deploy/d1-remote.toml` is missing (see the top of this guide), or the deploy of step 4 has not run yet. |
| Staff cannot sign in, everything else works | `STAFF_PASSWORD_KEY` is not stored (step 5, item 3), or the account was not created (item 4). |
