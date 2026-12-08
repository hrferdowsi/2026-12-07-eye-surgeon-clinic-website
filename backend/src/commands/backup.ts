// `npm run backup -w backend` (R37a): an online backup of DATABASE_PATH into a dated file in
// BACKUP_DIR (mode 0600), then deletion of copies older than 30 days. Run daily by the host's
// scheduler (architecture section 9); safe while the server runs and writes.
import { basename } from 'node:path'
import { processClock } from '../clock.js'
import { closeDatabase, openDatabase } from '../db/index.js'
import { readCommandEnv } from '../env.js'
import { backup } from '../jobs/index.js'

async function main(): Promise<void> {
  const env = readCommandEnv(process.env)
  const db = openDatabase(env.databasePath)
  try {
    const made = await backup(db, env.backupDir, processClock(env.fakeNow))
    console.log(`backup: wrote ${basename(made.file)}, deleted ${String(made.pruned)} older copies`)
  } finally {
    closeDatabase(db)
  }
}

main().catch((err: unknown) => {
  const line = err instanceof Error ? err.message : 'failed'
  process.stderr.write(`backup: ${line.split('\n')[0] ?? line}\n`)
  process.exitCode = 1
})
