// One side of the criterion 6 race: opens the database at argv[2], prints "ready", waits for a
// line on stdin, then books argv[3] with phone argv[4] and token argv[5] and prints the result.
import { createInterface } from 'node:readline'
import { bookingForm } from '@clinic/shared'
import { BODIES, FIXED_NOW, testConfig } from '@clinic/shared/fixtures'
import { book, closeDatabase, fixedClock, openDatabase } from '../../dist/index.js'

const [path, slot, tel, token] = process.argv.slice(2)
const config = testConfig('sample')
const form = bookingForm(config, { ...BODIES.booking, slot, tel, form_token: token })
if (!form.ok) throw new Error('fixture body refused')
const db = openDatabase(path)
process.stdout.write('ready\n')
createInterface({ input: process.stdin }).once('line', () => {
  const result = book(db, config, fixedClock(Date.parse(FIXED_NOW)), form.data, 'fa')
  process.stdout.write(`${result.kind}\n`)
  closeDatabase(db)
  process.exit(0)
})
