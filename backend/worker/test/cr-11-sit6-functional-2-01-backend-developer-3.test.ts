// Bug cr-11-sit6-functional-2-01 (R83, BA-74; contract 1.27.13, admin-requests/filter): the admin
// filters the requests to delete a patient's information apart from the plain deletes. Test data
// only.
import type { StaffAdminRequestsVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { insertPatient, NOW, portalAs } from './helpers/portal.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

describe('cr-11-sit6-functional-2-01: the kind `erase` of the filter', () => {
  it('`erase` shows only those, `delete` only plain deletes, `any` both; the status still counts', async () => {
    const admin = await portalAs(d1(), 'admin')
    const patient = await insertPatient(admin.db, {
      number: '3850001',
      first: 'Sample',
      last: 'Filter',
      key: 'samplefilter',
    })
    const add = async (kind: string, erase: number, status = 'open') => {
      const made = await admin.db
        .prepare(
          `INSERT INTO admin_request (kind, raised_by, patient_id, reason, created_at, erase,
             status)
           VALUES (?1, ?2, ?3, 'Sample reason', ?4, ?5, ?6) RETURNING id`,
        )
        .bind(kind, admin.loginId, patient, NOW, erase, status)
        .first<{ id: number }>()
      return made?.id ?? 0
    }
    const plain = await add('delete', 0)
    const erase = await add('delete', 1)
    const declined = await add('delete', 1, 'declined')
    const archive = await add('archive', 0)

    const shown = async (form: Record<string, string>) => {
      const res = await admin.post('/staff/admin-requests/filter/', form)
      expect(res.statusCode).toBe(200)
      const page = admin.calls.filter((c) => c.name === 'staffPortal.adminRequests').at(-1)
        ?.vm as StaffAdminRequestsVM
      return { kind: page.filter.kind, ids: page.items.map((i) => i.id).sort((a, b) => a - b) }
    }
    expect(await shown({ kind: 'erase' })).toEqual({ kind: 'erase', ids: [erase, declined] })
    expect(await shown({ kind: 'erase', status: 'open' })).toEqual({ kind: 'erase', ids: [erase] })
    expect(await shown({ kind: 'delete' })).toEqual({ kind: 'delete', ids: [plain] })
    expect(await shown({ kind: '' })).toEqual({ kind: '', ids: [plain, erase, declined, archive] })
  })
})
