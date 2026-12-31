// Bug cr-11-sit4-functional-06: the login a deletion removes stayed in the users table and its
// export as "erased-<hex>" and could be reopened (R103, BA-104; contract Q11 (e)). Through the
// fetch handler on local D1. Test data only.
import type { AdminAuditVM, AdminUsersVM, AdminHomeVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { enableLoginStatement } from '../src/db/index.js'
import { postErase } from './helpers/erase.js'
import { row, rows } from './helpers/forms.js'
import { insertPatient, link, portalAs, vm } from './helpers/portal.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
const NUMBER = '3820001'
const FULL = { asked_by: 'desk', checked: 'yes', patient_no: NUMBER }

/** A patient login that signed in, its record deleted, so the login is removed. */
async function removed() {
  const admin = await portalAs(d1(), 'admin')
  const patient = await insertPatient(admin.db, {
    number: NUMBER,
    first: 'Sample',
    last: 'Removed',
    key: 'sampleremoved',
  })
  const person = await portalAs(d1(), 'patient', admin)
  await link(admin.db, person.loginId, patient)
  const done = await postErase(admin, `/staff/admin/patients/${String(patient)}/erase/`, FULL)
  expect(done.statusCode).toBe(303)
  const token = await row<{ sign_in: string }>(
    admin.db,
    `SELECT sign_in FROM login WHERE id = ${String(person.loginId)}`,
  )
  expect(token?.sign_in).toMatch(/^erased-/)
  return { admin, person, lid: person.loginId, token: token?.sign_in ?? '' }
}

describe('bug cr-11-sit4-functional-06: a removed login (Q11 (e))', () => {
  it('is in no row, count or export of the users table', async () => {
    const { admin, lid, token } = await removed()
    for (const body of [{}, { role: 'patient' }, { status: 'disabled' }, { q: 'erased' }]) {
      expect((await admin.post('/staff/admin/users/', body)).statusCode).toBe(200)
      const table: AdminUsersVM = vm(admin.calls, 'admin.users')
      expect(table.rows.map((r) => r.id)).not.toContain(lid)
      expect(table.total).toBe(table.rows.length)
    }
    const file = await admin.post('/staff/admin/users/export/', {})
    expect(file.statusCode).toBe(200)
    expect(file.body).not.toContain(token)
    await admin.get('/staff/admin/')
    const home: AdminHomeVM = vm(admin.calls, 'admin.home')
    expect(home.counts.patient).toBe(0)
  })

  it('has no address: reopen, close, the profile and acting are 404 and nothing is written', async () => {
    const { admin, lid } = await removed()
    const lines = async () => (await rows(admin.db, 'SELECT id FROM audit')).length
    const before = await lines()
    for (const op of ['enable', 'disable']) {
      const answer = await admin.post(`/staff/admin/users/${String(lid)}/${op}/`)
      expect(answer.statusCode, op).toBe(404)
    }
    expect((await admin.get(`/staff/admin/act/${String(lid)}/`)).statusCode).toBe(404)
    const act = await admin.post(`/staff/admin/act/${String(lid)}/`, { reason: 'Sample reason' })
    expect(act.statusCode).toBe(404)
    expect(await lines()).toBe(before)
    // The write itself refuses it too (Q11 (d)).
    const enabled = await enableLoginStatement(admin.db, lid).run()
    expect(enabled.meta.changes).toBe(0)
  })

  it('is named by no history line, and filtering by its token finds nothing', async () => {
    const { admin, lid, token } = await removed()
    await admin.get('/staff/admin/audit/')
    const log: AdminAuditVM = vm(admin.calls, 'admin.audit')
    const own = log.rows.filter((r) => r.actor?.id === lid)
    expect(own.length).toBeGreaterThan(0)
    expect(JSON.stringify(log.rows)).not.toContain(token)
    await admin.post('/staff/admin/audit/', { login: token })
    expect(vm(admin.calls, 'admin.audit').rows).toEqual([])
  })

  it('a staff login whose email begins with the same word is not one', async () => {
    const admin = await portalAs(d1(), 'admin')
    await admin.db
      .prepare(
        `INSERT INTO login (sign_in, email, password_hash, created_at, role)
         VALUES ('erased-desk@example.com', 'erased-desk@example.com', 'x', 0, 'assistant')`,
      )
      .run()
    await admin.post('/staff/admin/users/', { q: 'erased-desk' })
    expect(vm(admin.calls, 'admin.users').rows).toHaveLength(1)
  })
})
