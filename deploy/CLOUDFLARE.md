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

## Releasing cr-11

This applies to the first release whose `main` holds
`backend/worker/migrations/0015_names_phones_email.sql`. The deploy workflow applies `0015` to
`0020` to the live database, in that order, and only then deploys the Worker. They add columns,
tables, indexes and triggers and fill some of the new columns from what is stored. `0016` also
replaces one trigger, and `0016` and `0017` rebuild the table of one-line "saved" notices, which
loses at most a notice not yet shown. The Worker that is live now keeps working while they run,
and after a roll back. There is no new secret, plan, service or
environment. The new privacy notices are part of the same release, so they never go live ahead of
what they describe.

### Before the deploy

1. **Decide whether the site shows the leaves mark.** The guideline's Art. 22 says a private
   office may not show a logo, and the doctor's question to the Medical Council
   (`brand.md`, section 2a) may still be open. The decision is yours; **if you say nothing, the
   mark is on.** To turn it off, this one line of `config/site.yaml` changes, under `identity:`,
   `mark:`, from `value: true` to:

   ```
   value: false
   ```

   It takes the mark out of the header and puts the letter «ف» on the browser tab and the phone
   icon. The change has to be on `main` before you run the workflow, so ask the team for it: they
   also have to write `config/TO-CONFIRM.md` again (`npm run to-confirm`) and run the tests, some
   of which look for the mark, before GitHub's checks can pass.
2. **The photographs that were taken out** (the two of the building and the earlier portrait).
   Check that the release holds the approved photographs only:

   ```
   npm run photo-check
   ```

   Then, **while the old site is still live**, write down the addresses of its three old pictures.
   You need them after the deploy:

   ```
   for page in / /en/ /about/ /en/about/ /office/ /en/office/; do curl -s "https://drferdousi.com$page"; done \
     | grep -oE '/assets/(portrait|slot_3|slot_4)-[A-Za-z0-9._-]+' | sort -u > "$HOME/cr-11-old-photos.txt"
   wc -l < "$HOME/cr-11-old-photos.txt"
   ```

   The number must not be 0 (it was 18 on a local copy of the old site).
3. **Change the rate-limit rule** (step 6). The new expression also works on the old site.
4. **Make a restore point.** Print the time and write it down, then take the export of step 9:

   ```
   date -u +%Y-%m-%dT%H:%M:%SZ
   ```

   The workflow's log prints the time too, just before it applies the migrations. One time, taken
   before the deploy, is the restore point for all of them.

Then run the deploy workflow (step 4).

### After the deploy

1. **The old photographs are gone.** Every line must start with `404`:

   ```
   while read -r a; do curl -s -o /dev/null -w "%{http_code} $a\n" "https://drferdousi.com$a"; done < "$HOME/cr-11-old-photos.txt"
   ```

   Copies that search engines or visitors' browsers already hold are out of our reach.
2. **If you turned the mark off**, look in a private window (browsers keep tab icons for a long
   time): the header of `/` and `/en/` has no mark, the tab icon is «ف», and so is the icon when
   you add the site to a phone's home screen.
3. **Open the site from Iran, with and without a VPN**, on a phone that has never opened it (or a
   private window). Open `https://drferdousi.com/` itself. The order is: the language the visitor
   chose before; then the country (Iran and Afghanistan Persian, Tajikistan Tajik, the Arab
   countries Arabic); then the phone's own languages, where Persian anywhere in the list wins; then
   English. So without a VPN you must get Persian. **With a VPN the site sees the VPN's country**,
   not Iran: a VPN in Europe gives Persian to a phone that has Persian among its languages, and
   English to an English-only one.
4. **Add the optometrist's hours**, or the routine page shows the office's phone number instead of
   times. Sign in as an admin. If "Office hours" lists no optometrist, first make the account:
   Users, "New staff account", role Doctor, title Optometrist, the names in both languages, their
   email, "A new, empty calendar". Write down the one-time password; it is shown once. Then "Office
   hours", "Doctors' hours", "Record working hours" on the optometrist's row, and "Save the hours".
   Doctor 1's hours stay in the configuration.
5. **Try both calendar buttons on an iPhone, an Android phone, a Mac and a Windows computer.** No
   agent can do this, and how those systems open the file has not been proven. Make a test booking,
   on the confirmation press the calendar file button and then "Add to Google Calendar", check the
   date, the time (Tehran time) and the office address in the event, then cancel the booking. If
   the Google link misbehaves, `calendar.google_link` in `config/site.yaml` set to `false` removes
   it at the next release; the file stays.

### What was tried, and what was not

The team tried these on 2026-12-30 on a Mac, with a local database and `wrangler dev`, never on
Cloudflare: `npm run photo-check`; the two commands for the old photographs (against local copies
of the old and the new site); migrations `0015` to `0018`, in order, on a local database holding
the old release's test data; the old release's pages on that migrated database; every path of the
rate-limit rule; the queries of step 8 and the name statement below, on the local database;
`wrangler deploy --dry-run`. Migrations `0019` and `0020` were written later; they were tried on
2026-12-31 with all the others, as follows.

#### All of cr-11's migrations on a database with old data (2026-12-31)

Local database only, made-up data only. The old schema and test data came from `main` (b4272f3),
the migrations `0015` to `0020` from `develop` (f2eccab):

```
# in a copy of main:  git archive origin/main | tar -x -C <old>
npm ci && npm run build
npx tsc -p backend/worker/tsconfig.json --noEmit false --outDir backend/worker/dist --rootDir backend/worker/src
npx wrangler d1 migrations apply DB --local --persist-to <data>
SEED_PASSWORD=<any> STAFF_PASSWORD_KEY="$(openssl rand -base64 32)" \
  node backend/worker/scripts/seed-portal.mjs --persist-to <data>
# more made-up rows were then added with sqlite3 to the .sqlite file under <data>/v3/d1/, and a copy kept
# in this checkout of develop:
time npx wrangler d1 migrations apply DB --local --persist-to <data>
```

The database held 5 006 patients, 3 008 logins, 20 011 bookings, 3 000 requests, 6 000 staff
messages, 4 000 patient messages, 50 000 history lines and rows in the other tables (16 MB). The
six migrations applied without an error in 8 s, and in 6 s on a second copy (17 MB after). The
live database is not this Mac, so take these as a sign that it is quick, not as its time there.

Compared row by row before and after:

- **Every table kept its rows,** and every column that existed before kept its value, with the
  three exceptions below. The foreign key and integrity checks passed.
- **The one-line "saved" notices are emptied** (50 to 0), as said above.
- **A patient's search key changes** where the name holds آ, أ, إ, ة or ؤ: the letters are folded.
- **A patient without an email gets the one of their own sign-in** (1 286 here).
- **The new columns are filled:** names are split at the last space and marked to be checked
  ("Sara Van Test" becomes "Sara Van" and "Test"), so is the country code of each number (none
  was left empty), how consent was recorded, and the time of the last message of each patient and
  thread. New tables: `opening`, `patient_erasure`, `site_switch`.

The screens of the new release were not opened on that database. A small set of them was opened
later (2026-12-31, the `sit` branch at b33288c, Chromium on this Mac) on another one: made by `main`
b4272f3 with migrations 0001 to 0014, its seed and a few made-up rows, then migrated 0015 to 0020.
It did not hold the thousands of rows above.

- **Opened, with no server error:** sign-in as an admin, a doctor, two assistants and three patient
  logins (one by email; a one-time password led to choosing a new one and was refused the second
  time), a patient seeing no more than the page they landed on. In the English staff pages: a
  record, opened and saved unchanged; the day list, today and a later day; the patient search by
  English and Persian name, phone number, patient number and email; the messages, with a patient
  and a colleague thread and each filter; a booking under a one-word name, with "check the name"
  and "Create a new record" from it; the requests, one's own profile, the list of users, one user
  and the page to act as that user.
- **Found:** a staff account with a one-word name is marked "to be checked" in the database, but no
  page shows the mark or corrects a staff name (bug cr-11-sit9-regression-1).
- **Not opened:** the patient's pages beyond that first one, the Persian staff pages, the public
  pages, deleting a patient's information, and the list of online services. The layout at phone and
  desktop widths was not judged. What changed after b33288c was not opened on such a database.

**Not run:** every command with `--remote` or time travel, the deploy workflow, the dashboard
settings (the rate-limit expression has not been entered into Cloudflare), the roll back, the
visit from Iran, the calendar buttons on real devices, and the optometrist and repeat-deletion
steps on screen. The two addresses in step 8 for deleting a patient's information again are those
of the pages as built.

### While it is live

- **Never add a cache rule that covers `/`** (dashboard: Caching, Cache Rules, and Page Rules),
  and leave `[cache]` out of `wrangler.toml`. `/` answers each visitor in their own language; a
  cached copy would give one country's page to everyone.
- **If Iran is cut off, nobody inside may be able to reach the list of online services** (the page
  that switches booking and the other forms off). Decide beforehand who can do it from outside:
  an admin can make an assistant's account for a trusted person abroad. Assistants and admins can
  change the list; doctors cannot. An assistant also sees patient records, so choose the person
  with that in mind.
- **The number of years in medicine on the about page is worked out when the site is built.** Run
  the deploy workflow once after 1 January 2030, or it stays one short.

## Releasing the portal (sign-in, patient records, staff roles)

This applies to the first release whose `main` holds
`backend/worker/migrations/0003_portal.sql`. Until that file is there, there is no portal to
release. `main` has held it since before the deploy of 2026-12-25, so for drferdousi.com this
section is history; it stays for a new set-up. Do these in this order:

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
3. prints the time (your restore point) and runs `wrangler d1 migrations apply DB --remote`;
4. runs `wrangler deploy`, which attaches `drferdousi.com` and `www.drferdousi.com` as custom
   domains (Cloudflare adds their DNS records and certificates);
5. creates the Worker secret `CLIENT_HASH_KEY` only when it does not exist, without printing it
   (after the deploy, because the Worker then certainly exists);
6. requests `https://drferdousi.com/healthz`, `/`, `/fa/` and `/booking/` and requires status 200 and a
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
   makes you choose your own password (at least 8 characters) the first time you sign in, and a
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
    (http.request.uri.path in {
      "/sign-in/" "/en/sign-in/"
      "/sign-up/" "/en/sign-up/"
      "/password/" "/en/password/"
      "/booking/" "/en/booking/" "/ar/booking/" "/tg/booking/"
      "/booking/routine/" "/en/booking/routine/"
      "/request/" "/en/request/"
      "/abroad/request/" "/en/abroad/request/"
      "/check/" "/en/check/" "/ar/check/" "/tg/check/"
      "/check/cancel/" "/en/check/cancel/" "/ar/check/cancel/" "/tg/check/cancel/"
    })
    ```

  - Same characteristics: IP. Requests: 20. Period: 10 seconds. Action: Block. Duration: 10
    seconds.

  The rule names exact paths and no method, because on the free zone plan a rate-limiting rule can
  test only the path (Cloudflare's table of plans, read 2026-12-30; Workers Paid does not change
  the zone's plan). So opening one of these pages counts as well as sending it, which one person
  does not do 20 times in 10 seconds. It no longer names whole sections such as `/en/` or
  `/staff/`: that would count ordinary reading, and `/staff/suggest/`, which the portal calls about
  five times for one look-up, must not be counted. Signed-in staff pages are protected by the
  sign-in itself.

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

**A restore also undoes the migrations and the deploys' data changes made after that time.** After
restoring to a time before a release's migrations, also roll the Worker back (Workers & Pages,
`clinic`, Deployments), or run the deploy workflow again, which applies them anew.

### Deletions made after the restore point come back

A restore brings back everything that was deleted after that moment, and forgets that it was
deleted. So, **before you restore**, save what was deleted since then. Put your restore time in
the first line:

```
T=2026-12-30T09:00:00Z
mkdir -p "$HOME/clinic-backups" && chmod 700 "$HOME/clinic-backups"
npx wrangler d1 execute clinic --remote -c deploy/d1-remote.toml --command "SELECT datetime(a.at, 'unixepoch') AS utc, a.action, a.patient_id, e.scope, e.asked_by FROM audit a LEFT JOIN patient_erasure e ON e.patient_id = a.patient_id WHERE a.action IN ('patient_erase', 'patient_delete') AND a.at >= unixepoch('$T') ORDER BY a.at" > "$HOME/clinic-backups/deleted-patients.txt"
for t in booking request; do
  npx wrangler d1 execute clinic --remote -c deploy/d1-remote.toml --json --command "SELECT reference FROM $t" | grep -oE '[0-9]{8}' | sort > "$HOME/clinic-backups/$t-before.txt"
done
```

Then restore, and straight after it, before anyone uses the portal:

```
for t in booking request; do
  echo "$t deleted since the restore point:"
  npx wrangler d1 execute clinic --remote -c deploy/d1-remote.toml --json --command "SELECT reference FROM $t" | grep -oE '[0-9]{8}' | sort | comm -23 - "$HOME/clinic-backups/$t-before.txt"
done
```

Repeat every deletion, signed in as an admin:

- For each `patient_erase` line of `deleted-patients.txt`: open
  `https://drferdousi.com/staff/admin/patients/<patient_id>/erase/` and delete the information
  again, with the same "asked by". Where `scope` is `all` and that page answers "not found" (the
  record is already sealed), open `https://drferdousi.com/staff/admin/sealed/<patient_id>/` and
  delete the medical part there.
- For each `patient_delete` line: open `https://drferdousi.com/staff/patients/<patient_id>/` and
  delete the record again.
- For each booking or request number printed: find it in the portal and delete it again. (A number
  can also be one the daily clean-up removed; that one needs nothing.)

Delete the three files when you are done.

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

## Rolling the Worker back, and forward again

Dashboard, Workers & Pages, `clinic`, Deployments, roll back to the previous version. From cr-11
back to the release before it, **leave the database as it is**: that Worker runs on the new
tables, and nothing is lost. While it is live:

- every online service is on again, whatever the list of services said, and opened days are not
  offered;
- the names of records it writes are stored without cr-11's folding of letters (أ, إ, آ, ة, ؤ), so
  a search of the new Worker would miss some of them.

So **after going forward again** (roll forward in the same place, or run the deploy workflow), run
the statement of migration 0015 that folds the names. Running it twice does no harm:

```
npx wrangler d1 execute clinic --remote -c deploy/d1-remote.toml --command "UPDATE patient SET name_key = replace(replace(replace(replace(replace(replace(name_key, char(1570), char(1575)), char(1571), char(1575)), char(1573), char(1575)), char(1577), char(1607)), char(1572), char(1608)), char(1648), '')"
```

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
