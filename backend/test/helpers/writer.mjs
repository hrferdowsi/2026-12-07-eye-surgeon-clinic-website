// A second process writing to the database at argv[2] (as a running server would) until its
// standard input closes: an attempt row every few milliseconds. Prints "writing" once started.
import { closeDatabase, insertAttempt, openDatabase } from '../../dist/index.js'

const db = openDatabase(process.argv[2])
let n = 0
const timer = setInterval(() => {
  n += 1
  insertAttempt(db, 'booking', `writer-${String(n)}`, n)
}, 2)
process.stdout.write('writing\n')
process.stdin.on('end', () => {
  clearInterval(timer)
  closeDatabase(db)
  process.stdout.write(`${String(n)}\n`)
})
process.stdin.resume()
