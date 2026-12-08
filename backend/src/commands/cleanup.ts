// `npm run cleanup -w backend` (R37): the clean-up the server also runs daily, once, now, with the
// retention period of the configuration the build wrote to OUT_DIR. Prints counts only.
import { readBuiltConfig } from '@clinic/shared'
import { processClock } from '../clock.js'
import { closeDatabase, openDatabase } from '../db/index.js'
import { readCommandEnv } from '../env.js'
import { cleanup } from '../jobs/index.js'

try {
  const env = readCommandEnv(process.env)
  const config = readBuiltConfig(env.outDir)
  const db = openDatabase(env.databasePath)
  try {
    const n = cleanup(db, config, processClock(env.fakeNow))
    console.log(
      `cleanup: deleted ${String(n.bookings)} bookings, ${String(n.requests)} requests, ${String(n.attempts)} attempts, ${String(n.sessions)} sessions`,
    )
  } finally {
    closeDatabase(db)
  }
} catch (err) {
  const line = err instanceof Error ? err.message : 'failed'
  process.stderr.write(`cleanup: ${line.split('\n')[0] ?? line}\n`)
  process.exitCode = 1
}
