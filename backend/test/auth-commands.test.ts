import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { verifyPassword } from '../src/auth/index.js'
import { closeDatabase, insertSession, openDatabase, type Db } from '../src/db/index.js'
import { runCommand } from './helpers/children.js'
import { tempDbPath } from './helpers/tmp.js'

const STAFF = '../../dist/commands/staff.js'
// Test values made per run (standards 11 item 7).
const pass = () => randomBytes(12).toString('base64url')

function accounts(path: string): { username: string; password_hash: string }[] {
  const db = openDatabase(path)
  try {
    return db
      .prepare<[], { username: string; password_hash: string }>(
        'SELECT username, password_hash FROM staff_account',
      )
      .all()
  } finally {
    closeDatabase(db)
  }
}

const run = (path: string, args: string[], input: string) =>
  runCommand(STAFF, args, { DATABASE_PATH: path, NODE_ENV: 'production' }, input)

function withDb<T>(path: string, work: (db: Db) => T): T {
  const db = openDatabase(path)
  try {
    return work(db)
  } finally {
    closeDatabase(db)
  }
}

describe('staff commands (R30)', () => {
  it('R30: staff:add creates an account from a password typed twice; nothing shows the password', async () => {
    const path = tempDbPath()
    const secret = pass()
    const ran = await run(path, ['add', 'maryam'], `${secret}\n${secret}\n`)
    expect(ran.code, ran.err).toBe(0)
    expect(ran.out).toBe('account maryam added\n')
    const [row] = accounts(path)
    expect(row?.username).toBe('maryam')
    expect(row?.password_hash).toMatch(/^scrypt\$32768\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/)
    expect(row?.password_hash).not.toContain(secret)
    expect(await verifyPassword(secret, row?.password_hash ?? '')).toBe(true)
    expect(`${ran.out}${ran.err}`).not.toContain(secret)
    expect(`${ran.out}${ran.err}`).not.toContain(row?.password_hash ?? 'none')

    const twice = await run(path, ['add', 'maryam'], `${secret}\n${secret}\n`)
    expect(twice.code).toBe(1)
    expect(twice.err).toContain('exists')
  })

  it('R30: a password of 11 characters is refused, and so are two that differ', async () => {
    const path = tempDbPath()
    const short = await run(path, ['add', 'maryam'], 'a'.repeat(11) + '\n' + 'a'.repeat(11) + '\n')
    expect(short.code).toBe(1)
    expect(short.err).toContain('at least 12 characters')
    const differ = await run(path, ['add', 'maryam'], `${pass()}\n${pass()}\n`)
    expect(differ.code).toBe(1)
    expect(differ.err).toContain('differ')
    expect(accounts(path)).toEqual([])
    const twelve = await run(path, ['add', 'maryam'], 'a'.repeat(12) + '\n' + 'a'.repeat(12) + '\n')
    expect(twelve.code).toBe(0)
  })

  it('R30: a password is never an argument: a third argument is refused', async () => {
    const path = tempDbPath()
    const secret = pass()
    const ran = await run(path, ['add', 'maryam', secret], `${secret}\n${secret}\n`)
    expect(ran.code).toBe(1)
    expect(ran.err).toContain('usage')
    expect(ran.err).not.toContain(secret)
  })

  it("R30: staff:password changes the password and ends the account's sessions", async () => {
    const path = tempDbPath()
    const first = pass()
    const second = pass()
    expect((await run(path, ['add', 'maryam'], `${first}\n${first}\n`)).code).toBe(0)
    withDb(path, (db) => {
      insertSession(db, { hash: 'h'.repeat(64), account: 1, csrf: 'c', at: 0 })
    })
    const ran = await run(path, ['password', 'maryam'], `${second}\n${second}\n`)
    expect(ran.code, ran.err).toBe(0)
    const hash = accounts(path)[0]?.password_hash ?? ''
    expect(await verifyPassword(second, hash)).toBe(true)
    expect(await verifyPassword(first, hash)).toBe(false)
    expect(
      withDb(
        path,
        (db) => db.prepare<[], { n: number }>('SELECT count(*) AS n FROM session').get()?.n,
      ),
    ).toBe(0)
    const missing = await run(path, ['password', 'nobody'], `${second}\n${second}\n`)
    expect(missing.code).toBe(1)
  })
})
