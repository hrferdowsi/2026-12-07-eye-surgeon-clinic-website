// `npm run seed -w backend -- <empty|busy|full>` (B13; standards sections 3 and 11 item 7): writes a
// patient scenario into DATABASE_PATH at FAKE_NOW (FIXED_NOW of the fixtures when unset), with the
// configuration the build wrote to OUT_DIR. Refused in production, before anything is opened.
import { readBuiltConfig } from '@clinic/shared'
import { FIXED_NOW } from '@clinic/shared/fixtures'
import { fixedClock } from '../clock.js'
import { closeDatabase, openDatabase } from '../db/index.js'
import { readEnv } from '../env.js'
import { SCENARIOS, isScenario, writeScenario } from './scenarios.js'

function fail(line: string): void {
  process.stderr.write(`seed: ${line}\n`)
  process.exitCode = 1
}

function main(): void {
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
  } finally {
    closeDatabase(db)
  }
}

try {
  main()
} catch (err) {
  fail(err instanceof Error ? (err.message.split('\n')[0] ?? 'failed') : 'failed')
}
