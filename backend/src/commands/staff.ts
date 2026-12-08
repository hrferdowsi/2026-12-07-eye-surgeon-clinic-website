// `npm run staff:add -w backend -- <user>` and `npm run staff:password -w backend -- <user>`
// (R30; architecture section 7): the password is typed twice at a prompt, refused under 12
// characters, stored as a salted scrypt hash. A new password ends the account's sessions and lifts
// a pause. Neither the password nor its hash is ever printed.
import { LIMITS, lengthOf } from '@clinic/shared'
import { hashPassword, passwordProblem, cleanUser } from '../auth/index.js'
import { systemClock, nowSeconds } from '../clock.js'
import {
  accountByUsername,
  closeDatabase,
  deleteSessionsOf,
  insertAccount,
  openDatabase,
  setPassword,
} from '../db/index.js'
import { databasePathOf } from '../env.js'
import { hiddenPrompt } from './prompt.js'

const USAGE = 'usage: staff.js add|password <user>'

class Refused extends Error {}

async function readPassword(): Promise<string> {
  const prompt = hiddenPrompt()
  try {
    const first = await prompt.ask('Password: ')
    if (first === null) throw new Refused('no password was typed')
    const problem = passwordProblem(first)
    if (problem === 'too_short')
      throw new Refused('refused: a password needs at least 12 characters')
    if (problem === 'too_long')
      throw new Refused(`refused: at most ${String(LIMITS.passMax)} characters`)
    const again = await prompt.ask('Again: ')
    if (again !== first) throw new Refused('refused: the two passwords differ')
    return first
  } finally {
    prompt.close()
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2)
  const [action, raw = ''] = args
  const user = cleanUser(raw)
  // Exactly two arguments: a password is never one of them.
  if (args.length !== 2 || (action !== 'add' && action !== 'password') || user === '') {
    throw new Refused(USAGE)
  }
  if (lengthOf(user) > LIMITS.userMax || /\s/u.test(user)) {
    throw new Refused(
      `refused: a user name is 1 to ${String(LIMITS.userMax)} characters without spaces`,
    )
  }
  const db = openDatabase(databasePathOf(process.env))
  try {
    const account = accountByUsername(db, user)
    if (action === 'add' && account) throw new Refused(`refused: ${user} exists`)
    if (action === 'password' && !account) throw new Refused(`refused: no account ${user}`)
    const hash = await hashPassword(await readPassword())
    if (account) {
      setPassword(db, account.id, hash)
      deleteSessionsOf(db, account.id)
      console.log(`password changed for ${user}; their sessions are ended`)
    } else {
      insertAccount(db, user, hash, nowSeconds(systemClock))
      console.log(`account ${user} added`)
    }
  } finally {
    closeDatabase(db)
  }
}

main().catch((err: unknown) => {
  const line =
    err instanceof Refused
      ? err.message
      : `failed: ${err instanceof Error ? err.message : 'unknown'}`
  process.stderr.write(`staff: ${line.split('\n')[0] ?? line}\n`)
  process.exitCode = 1
})
