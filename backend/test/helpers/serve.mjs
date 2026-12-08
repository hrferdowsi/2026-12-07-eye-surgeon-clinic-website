// A test entry: the compiled server over a fixture OUT_DIR with a stub renderer and one slow
// route that writes to the database after a pause, so a request can be in flight at SIGTERM.
// Usage: node serve.mjs <outDir> <databasePath>. Prints the port, then "done" from the route.
import { FIXED_NOW, testConfig } from '@clinic/shared/fixtures'
import {
  createApp,
  fixedClock,
  insertAttempt,
  openDatabase,
  readManifest,
  start,
} from '../../dist/index.js'

const [outDir, databasePath] = process.argv.slice(2)
const doc = (name) => `<!doctype html><html><body>${name}</body></html>`
const record = (name) => () => doc(name)
const renderer = {
  booking: record('booking'),
  ticket: record('ticket'),
  visitIcs: record('visitIcs'),
  requestForm: record('requestForm'),
  requestDone: record('requestDone'),
  check: record('check'),
  error: (vm) => doc(String(vm.status)),
  staff: Object.fromEntries(
    ['signIn', 'day', 'find', 'requests', 'bookingForm', 'confirm', 'edit', 'closures', 'week'].map(
      (n) => [n, record(n)],
    ),
  ),
}

const db = openDatabase(databasePath)
const app = await createApp({
  config: testConfig('sample'),
  clock: fixedClock(Date.parse(FIXED_NOW)),
  db,
  renderer,
  manifest: readManifest(outDir),
  logLevel: 'warn',
})
app.get('/slow/', async () => {
  process.stdout.write('started\n')
  await new Promise((resolve) => setTimeout(resolve, 800))
  insertAttempt(db, 'booking', 'in-flight', Date.parse(FIXED_NOW) / 1000)
  return 'done'
})
const { port } = await start(app, { host: '127.0.0.1', port: 0, db })
process.stdout.write(`${String(port)}\n`)
