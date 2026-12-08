// Holds a write transaction on the database at argv[2] for argv[3] milliseconds, then commits.
// A second process for db.test.ts (architecture section 4, other processes).
import BetterSqlite3 from 'better-sqlite3'

const [path, ms] = process.argv.slice(2)
const db = new BetterSqlite3(path, { timeout: 5000 })
db.exec('BEGIN IMMEDIATE')
process.stdout.write('locked\n')
setTimeout(() => {
  db.exec('COMMIT')
  db.close()
}, Number(ms))
