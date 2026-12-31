// Bug cr-11-sit6-functional-02 (R103, BA-104, BA-77, BA-88; contract Q11 (h)): a record deleted at
// the patient's request stays in the figures; one deleted as a mistake or duplicate (R64) does not.
// Test data only.
import type { TehranDate } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import type { PortalSession } from '../src/auth/sessions.js'
import { erasePatient } from '../src/records/erase.js'
import { figuresOf } from '../src/reports/figures.js'
import { run } from './helpers/forms.js'
import { insertPatient, NOW, portalAs } from './helpers/portal.js'
import { tehran } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

/** The day of the deletions in Tehran (NOW is 12 December 2026, noon). */
const DAY_OF = '2026-12-12'
const DUE = ['2026-11-20', DAY_OF, '2026-12-13']

describe('cr-11-sit6-functional-02: past figures after a deletion (R103)', () => {
  it('a patient’s deletion keeps the totals; a mistake or duplicate leaves them', async () => {
    const admin = await portalAs(d1(), 'admin')
    const db = admin.db
    const followUps = async (patient: number) => {
      await run(db, `DELETE FROM follow_up WHERE patient_id = ${String(patient)}`)
      for (const due of DUE) {
        await db
          .prepare(
            `INSERT INTO follow_up (patient_id, kind, due_on, created_at, created_by)
             VALUES (?1, 'requested', ?2, ?3, ?4)`,
          )
          .bind(patient, due, NOW, admin.loginId)
          .run()
      }
    }
    const record = async (number: string, operated: boolean) => {
      const id = await insertPatient(db, { number, first: 'Sample', last: number, key: number })
      await run(
        db,
        `UPDATE patient SET created_at = ${String(tehran('2026-11-05T16:00'))},
           referral_source = 'doctor', referral_name = 'Dr Sample' WHERE id = ${String(id)}`,
      )
      if (!operated) return id
      await db
        .prepare(
          `INSERT INTO note (patient_id, kind, text, author, created_at)
           VALUES (?1, 'general', 'Sample', ?2, ?3)`,
        )
        .bind(id, admin.loginId, NOW)
        .run()
      for (const stage of ['recommended', 'surgery_booked']) {
        await db
          .prepare(
            'INSERT INTO pathway_event (patient_id, stage, at, author) VALUES (?1, ?2, ?3, ?4)',
          )
          .bind(id, stage, tehran('2026-11-06T16:00'), admin.loginId)
          .run()
      }
      await followUps(id)
      return id
    }
    const sealed = await record('3960001', true)
    const emptied = await record('3960002', true)
    const mistake = await record('3960003', false)
    await record('3960004', false)

    const of = async (from: string, to: string) => {
      const f = await figuresOf(db, {
        from: from as TehranDate,
        to: to as TehranDate,
        doctor: null,
      })
      return {
        newPatients: f.newPatients,
        recommended: f.reachedRecommended,
        booked: f.reachedBooked,
        bySource: f.bookedBySource.map((r) => `${r.source}:${r.referrer}:${String(r.count)}`),
        due: f.followUpsDue,
      }
    }
    const november = () => of('2026-11-01', '2026-11-30')
    const december = async () => (await of('2026-12-01', '2026-12-31')).due

    const before = {
      newPatients: 4,
      recommended: 2,
      booked: 2,
      bySource: ['doctor:Dr Sample:2'],
      due: 2,
    }
    expect(await november()).toEqual(before)
    expect(await december()).toBe(4)

    const session: PortalSession = {
      id: 1,
      loginId: admin.loginId,
      role: 'admin',
      signIn: 'sample',
      email: null,
      nameFa: '',
      nameEn: '',
      csrf: 'sample',
      mustChange: false,
      createdAt: NOW,
      actingAs: null,
      actingSince: null,
      admin: null,
    }
    const erase = (patient: number, mayDelete: boolean) =>
      erasePatient(
        { db, now: NOW + 60, session },
        {
          patient,
          askedBy: 'desk',
          at: NOW + 60,
          author: admin.loginId,
          mayDelete,
          bookings: [],
          requests: [],
        },
      )

    // The medical part is kept. Its check-ups due after that day no longer count.
    expect(await erase(sealed, false)).toBe('erased')
    await followUps(sealed) // what a sealed record keeps (cr-11-T170)
    expect(await november()).toEqual({
      ...before,
      bySource: ['doctor:Dr Sample:1', 'none::1'],
    })
    expect(await december()).toBe(3)

    // The medical part goes too: the surgery and check-up figures lose the patient.
    expect(await erase(emptied, true)).toBe('erased')
    const after = {
      newPatients: 4,
      recommended: 1,
      booked: 1,
      bySource: ['none::1'],
      due: 1,
    }
    expect(await november()).toEqual(after)
    expect(await december()).toBe(1)

    // A record made by mistake: deleted, and out of the figures.
    const done = await admin.post(`/staff/admin/patients/${String(mistake)}/delete/`, {
      sure: 'yes',
      reason: 'Sample made by mistake',
    })
    expect(done.statusCode).toBe(303)
    expect(await november()).toEqual({ ...after, newPatients: 3 })
    expect(await december()).toBe(1)
  })
})
