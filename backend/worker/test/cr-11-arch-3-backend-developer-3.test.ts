// cr-11-arch-3 (contract Q11 d): a sign-in writes its time, its session and its history line only
// while the login is kept. The login is removed between the password check and the write. Test
// data only.
import { describe, expect, it } from 'vitest'
import type { D1Database, D1PreparedStatement } from '../src/bindings.js'
import { encode, row, rows } from './helpers/forms.js'
import { PORTAL_HASH, PORTAL_PASS } from './helpers/portal.js'
import { FORM, insertAccount, SAME, staffWorker } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

const NUMBER = '3860001'

/** The test database; the login is removed just before the batch that holds the new session. */
function removedBeforeTheSession() {
  const real = d1()
  let login: number | null = null
  let armed = false
  const db = {
    prepare: (sql: string) => {
      if (sql.includes('INSERT INTO session')) armed = true
      return real.db.prepare(sql)
    },
    batch: async (statements: D1PreparedStatement[]) => {
      if (armed && login !== null) {
        await real.db
          .prepare("UPDATE login SET sign_in = 'erased-sample', status = 'disabled' WHERE id = ?1")
          .bind(login)
          .run()
        login = null
      }
      return real.db.batch(statements)
    },
  } as unknown as D1Database
  return {
    d1: { ...real, db },
    remove: (id: number) => {
      login = id
    },
  }
}

describe('cr-11-arch-3: a sign-in of a login removed meanwhile', () => {
  it.each([
    ['kept', false, 303, 1],
    ['removed meanwhile', true, 401, 0],
  ])('%s: %s', async (_, removed, status, written) => {
    const beside = removedBeforeTheSession()
    const t = await staffWorker(beside.d1)
    const login = await insertAccount(t.db, NUMBER, PORTAL_HASH, { role: 'patient' })
    if (removed) beside.remove(login)
    const res = await t.app.inject({
      method: 'POST',
      url: '/sign-in/',
      headers: { 'content-type': FORM, ...SAME },
      payload: encode({ user: NUMBER, pass: PORTAL_PASS }),
    })
    expect(res.statusCode).toBe(status)
    expect(await rows(t.db, 'SELECT id FROM session')).toHaveLength(written)
    expect(await rows(t.db, "SELECT id FROM audit WHERE action = 'sign_in'")).toHaveLength(written)
    expect(
      await row(
        t.db,
        `SELECT last_sign_in_at IS NOT NULL AS n FROM login WHERE id = ${String(login)}`,
      ),
    ).toEqual({ n: written })
    expect(res.headers['set-cookie'] === undefined).toBe(removed)
  })
})
