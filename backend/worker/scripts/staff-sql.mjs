// `npm run staff:sql -w backend -- [--new-key] <user> [--key <file>]` (cr-7-T4; standards 13f; the manager's
// decision on staff passwords in changes/cr-7/request.md; deploy/CLOUDFLARE.md section 5).
// Creates a staff account on the live site, or gives an existing one a new password, without any
// agent or script touching the remote database: it writes a SQL file that the user applies with
// `wrangler d1 execute`.
//
// - It asks for no password. (cr-8-T12) It generates a one-time password (R51: 10 characters,
//   password.ts generateOneTimePassword), valid 7 days from when the SQL is applied, and prints it
//   once. The login must change it at its first sign-in (P7). The password is never written to a
//   file.
// - The password is stored as `pbkdf2-sha256$...` (D34) keyed by STAFF_PASSWORD_KEY, read from the key
//   file (default backend/worker/.staff-key, git-ignored). (cr-8-T12, cycle 4) A new key is made
//   only with --new-key, and never over an existing file: 32 random bytes, base64, mode 0600, and
//   the command that stores it as the Worker secret through stdin is printed once. Without the key
//   file and without --new-key the script refuses and writes nothing: the live site already has
//   STAFF_PASSWORD_KEY, and a new key stored there would make every password fail (standards 13g;
//   deploy/CLOUDFLARE.md section 5 says to copy the existing key file instead).
// - The SQL (upsert of an admin login with the hash, must_change and the expiry, pause lifted, the
//   login's sessions deleted) goes to a mode-0600
//   file in a new directory under the OS temporary directory. The hash is never printed.
//
// The script is run by `npm run staff:sql`, which first compiles the Worker to backend/worker/dist,
// so the password is hashed by exactly the code that checks it on the Worker.
import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  LIMITS,
  PASSWORD_MIN,
  cleanText,
  lengthOf,
  normaliseOneTimePassword,
} from '@clinic/shared/core'
import { secretBytes } from '../dist/bytes.js'
import { generateOneTimePassword, hashPassword } from '../dist/password.js'

const USAGE = 'usage: npm run staff:sql -w backend -- [--new-key] <user> [--key <file>]'
const DEFAULT_KEY = fileURLToPath(new URL('../.staff-key', import.meta.url))
/** How the default key file is named to the user, from product/ (deploy/CLOUDFLARE.md). */
const DEFAULT_KEY_SHOWN = 'backend/worker/.staff-key'

class Refused extends Error {}

/** `<user>`, an optional `--key <file>` and an optional `--new-key`, in any order; nothing else
 *  (a password is never an argument). */
function parseArgs(argv) {
  const rest = [...argv]
  const flag = rest.indexOf('--new-key')
  const newKey = flag !== -1
  if (newKey) rest.splice(flag, 1)
  let key = null
  const at = rest.indexOf('--key')
  if (at !== -1) {
    key = rest[at + 1] ?? ''
    rest.splice(at, 2)
    if (key === '' || key.startsWith('--')) throw new Refused(USAGE)
  }
  if (rest.length !== 1 || rest[0].startsWith('--')) throw new Refused(USAGE)
  const user = cleanText(rest[0])
  if (user === '' || lengthOf(user) > LIMITS.userMax || /\s/u.test(user)) {
    throw new Refused(
      `refused: a user name is 1 to ${String(LIMITS.userMax)} characters without spaces`,
    )
  }
  return { user, key, newKey }
}

/** The key read from `path`; made there only with --new-key and only when no file is there. */
function readOrCreateKey(path, shown, newKey) {
  const exists = existsSync(path)
  if (newKey) {
    if (exists) {
      throw new Refused(
        `refused: ${shown} already exists and is never overwritten; run again without --new-key to use it`,
      )
    }
    writeFileSync(path, randomBytes(32).toString('base64'), { mode: 0o600, flag: 'wx' })
    return { key: readFileSync(path, 'utf8'), created: true }
  }
  if (!exists) {
    throw new Refused(
      `refused: no key file at ${shown}. The live site already has STAFF_PASSWORD_KEY: copy the existing key file here (deploy/CLOUDFLARE.md section 5). Only for a site without that secret, run again with --new-key.`,
    )
  }
  if ((statSync(path).mode & 0o077) !== 0) {
    throw new Refused(`refused: ${path} must be readable by you only (chmod 600 ${path})`)
  }
  const key = readFileSync(path, 'utf8')
  if (secretBytes(key) === null) {
    throw new Refused(`refused: ${path} does not hold base64 of at least 32 bytes`)
  }
  return { key, created: false }
}

/** A SQL string literal. The values are a checked user name and a hash of base64url and `$`. */
const literal = (text) => `'${text.replaceAll("'", "''")}'`

/** R51: a one-time password lasts 7 days, counted from when the SQL is applied. */
const OTP_SECONDS = 7 * 86400

/** The upsert: an admin login holding the one-time password (must_change, its expiry), the pause
 *  lifted, every session of the login ended (R30, R51, R56). */
function upsertSql(user, hash) {
  const u = literal(user)
  const expires = `unixepoch() + ${String(OTP_SECONDS)}`
  return [
    '-- staff:sql (cr-7-T4; cr-8-T12): one admin login and its one-time password hash; no password.',
    `INSERT INTO login (sign_in, password_hash, created_at, role, name_fa, name_en, first_fa, first_en, name_check, must_change, otp_expires_at) VALUES (${u}, ${literal(hash)}, unixepoch(), 'admin', ${u}, ${u}, ${u}, ${u}, 1, 1, ${expires})`,
    `  ON CONFLICT (sign_in) DO UPDATE SET password_hash = excluded.password_hash, must_change = 1, otp_expires_at = ${expires}, paused_until = NULL;`,
    // (bug cr-11-sit1-pen-01, BA-111) An act that ends with these sessions gets its end line.
    `INSERT INTO audit (at, actor, acting_admin, action, patient_id, target_login, fields) SELECT unixepoch(), account_id, NULL, 'act_end', NULL, acting_as, '' FROM session WHERE acting_as IS NOT NULL AND account_id = (SELECT id FROM login WHERE sign_in = ${u});`,
    `DELETE FROM session WHERE account_id = (SELECT id FROM login WHERE sign_in = ${u});`,
    '',
  ].join('\n')
}

async function main() {
  const { user, key: keyArg, newKey } = parseArgs(process.argv.slice(2))
  // npm runs the script in backend/; a --key path is the user's, from where they typed it.
  const keyPath =
    keyArg === null ? DEFAULT_KEY : resolve(process.env.INIT_CWD ?? process.cwd(), keyArg)
  const keyShown = keyArg ?? DEFAULT_KEY_SHOWN
  const { key, created } = readOrCreateKey(keyPath, keyShown, newKey)

  const password = generateOneTimePassword()
  const shown = (password.match(/.{1,5}/g) ?? []).join(' ')
  const hash = await hashPassword(normaliseOneTimePassword(password), key)
  const dir = mkdtempSync(join(tmpdir(), 'clinic-staff-'))
  const file = join(dir, 'staff.sql')
  writeFileSync(file, upsertSql(user, hash), { mode: 0o600, flag: 'wx' })

  const out = []
  if (created) {
    out.push(
      `Created the key file ${keyShown}. Keep it safe and never commit it.`,
      'Store it as the Worker secret, once:',
      `  npx wrangler secret put STAFF_PASSWORD_KEY < ${keyShown}`,
      '',
    )
  }
  out.push(
    `One-time password for ${user}, shown only now, valid 7 days (spaces and capitals do not matter);`,
    `sign in at /sign-in/ and choose a new password of at least ${String(PASSWORD_MIN)} characters:`,
    `  ${shown}`,
    '',
    'Apply the account to the live database (from product/):',
    `  npx wrangler d1 execute clinic --remote -c deploy/d1-remote.toml --file ${file}`,
    `Then delete ${file}.`,
    '',
  )
  process.stdout.write(out.join('\n'))
}

main().catch((err) => {
  const line =
    err instanceof Refused
      ? err.message
      : `failed: ${err instanceof Error ? err.message : 'unknown'}`
  process.stderr.write(`staff:sql: ${line.split('\n')[0] ?? line}\n`)
  process.exitCode = 1
})
