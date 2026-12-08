// `npm run seed -w backend -- <empty|busy|full|staff>` (B13, B14; standards sections 3 and 11
// item 7): writes a scenario into DATABASE_PATH at FAKE_NOW (FIXED_NOW of the fixtures when unset),
// with the configuration the build wrote to OUT_DIR. Refused in production, before anything is
// opened. `staff` also sets up the account STAFF_USER with a password generated now and printed
// once to standard output: never stored in plain text, never in the repository or a log.
import { randomBytes } from 'node:crypto'
import { readBuiltConfig } from '@clinic/shared'
import { FIXED_NOW } from '@clinic/shared/fixtures'
import { hashPassword } from '../auth/index.js'
import { fixedClock, nowSeconds, type Clock } from '../clock.js'
import {
  accountByUsername,
  closeDatabase,
  deleteSessionsOf,
  immediate,
  insertAccount,
  openDatabase,
  setPassword,
  type Db,
} from '../db/index.js'
import { readEnv } from '../env.js'
import { SCENARIOS, isScenario, writeScenario } from './scenarios.js'

function fail(line: string): void {
  process.stderr.write(`seed: ${line}\n`)
  process.exitCode = 1
}

const STAFF_USER = 'office'

/** A new password for STAFF_USER, which is created when absent; its sessions end. */
async function staffAccount(db: Db, clock: Clock): Promise<string> {
  const password = randomBytes(12).toString('base64url')
  const hash = await hashPassword(password)
  immediate(db, () => {
    const account = accountByUsername(db, STAFF_USER)
    if (account === undefined) insertAccount(db, STAFF_USER, hash, nowSeconds(clock))
    else {
      setPassword(db, account.id, hash)
      deleteSessionsOf(db, account.id)
    }
  })
  return password
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    fail('refused when NODE_ENV is production')
    return
  }
  const scenario = process.argv[2] ?? ''
  if (!isScenario(scenario)) {
    fail(`name a scenario: ${SCENARIOS.join(', ')}`)
    return
  }
  const env = readEnv(process.env)
  const config = readBuiltConfig(env.outDir)
  const db = openDatabase(env.databasePath)
  try {
    const clock = fixedClock(env.fakeNow ?? Date.parse(FIXED_NOW))
    const written = writeScenario(db, config, clock, scenario)
    console.log(
      `seed ${scenario}: ${String(written.bookings)} bookings, ${String(written.requests)} requests, ${String(written.closures)} closures`,
    )
    if (scenario === 'staff') {
      console.log(`staff account ${STAFF_USER}, password ${await staffAccount(db, clock)}`)
    }
  } finally {
    closeDatabase(db)
  }
}

main().catch((err: unknown) => {
  fail(err instanceof Error ? (err.message.split('\n')[0] ?? 'failed') : 'failed')
})
