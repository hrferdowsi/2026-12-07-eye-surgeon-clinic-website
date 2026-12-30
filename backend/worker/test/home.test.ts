// cr-11-T33: the home of cards of each role (openapi.yaml Q9; R98, BA-106). Test data only.
import { seconds } from '@clinic/backend/pure'
import type { AdminHomeVM, PortalHomeVM, Role, StaffHomeVM } from '@clinic/shared/core'
import { FIXED_NOW } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { allows } from '../src/access.js'
import { actionOfCard, cardsFor, HOME_CARDS } from '../src/http/home.js'
import { run } from './helpers/forms.js'
import { insertPatient, link, portalAs } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { insertBooking, tehran } from './helpers/staff.js'
import { useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()
const NOW = seconds(FIXED_NOW)

const last = (t: TestWorker, name: string): unknown => {
  const found = t.calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  return found.vm
}
const keys = (cards: StaffHomeVM['cards']) => cards.map((c) => c.key).sort()
const countOf = (cards: StaffHomeVM['cards'], key: string) =>
  cards.find((c) => c.key === key)?.count

/** Today's diary: three visits still to come (one of them cancelled beside them), one arrived. */
async function today(t: TestWorker) {
  for (const [time, over] of [
    ['16:00', {}],
    ['16:15', {}],
    ['16:30', {}],
    ['16:45', {}],
    ['17:00', {}],
  ] as const) {
    await insertBooking(t.db, bookingRow(tehran(`2026-12-12T${time}`), over))
  }
  await run(t.db, "UPDATE booking SET visit_state = 'arrived', arrived_at = 1 WHERE id = 1")
  await run(t.db, "UPDATE booking SET status = 'cancelled' WHERE id = 5")
  await insertBooking(t.db, bookingRow(tehran('2026-12-14T16:00')))
}

describe('cr-11-T33: the cards (BA-106)', () => {
  it('a card never leads to a page the role may not open (table test over access.ts)', () => {
    for (const role of Object.keys(HOME_CARDS) as Role[]) {
      for (const card of cardsFor(role, {})) {
        expect(allows(role, actionOfCard(role, card.key)), `${role} ${card.key}`).toBe(true)
      }
      expect(cardsFor(role, {})).toHaveLength(HOME_CARDS[role].length)
    }
  })

  it('cards that wait for something come first', () => {
    const cards = cardsFor('assistant', { follow_ups: 2, messages: 0 })
    expect(cards[0]).toEqual({ key: 'follow_ups', count: 2 })
    expect(cards[1]).toEqual({ key: 'visits', count: null })
  })

  it('bug cr-11-sit3-mobile-1 (BA-106): the services card waits while something is off', () => {
    expect(cardsFor('assistant', {}, true)[0]).toEqual({ key: 'services', count: null })
    expect(cardsFor('assistant', {})[0]?.key).toBe('visits')
    expect(
      cardsFor('doctor', { messages: 1 }, true)
        .slice(0, 2)
        .map((c) => c.key),
    ).toEqual(['messages', 'services'])
  })

  it('bug cr-11-sit3-mobile-1: on each staff home it moves up once a service is off', async () => {
    const admin = await portalAs(d1(), 'admin')
    const assistant = await portalAs(d1(), 'assistant', admin)
    const doctor = await portalAs(d1(), 'doctor', admin)
    await run(
      admin.db,
      `INSERT INTO site_switch (feature, place, lang, is_on, changed_at, changed_by)
       VALUES ('booking', 'portal', 'en', 0, 0, ${String(admin.loginId)})
       ON CONFLICT (feature, place, lang) DO UPDATE SET is_on = 0`,
    )
    await admin.get('/staff/admin/')
    await assistant.get('/staff/')
    await doctor.get('/staff/')
    for (const home of [
      last(admin, 'admin.home'),
      last(assistant, 'staffPortal.home'),
      last(doctor, 'staffPortal.home'),
    ] as StaffHomeVM[]) {
      expect(home.cards[0]?.key).toBe('services')
    }
  })

  it('the assistant: R98’s cards, today’s visits and the next three', async () => {
    const assistant = await portalAs(d1(), 'assistant')
    await today(assistant)
    expect((await assistant.get('/staff/')).statusCode).toBe(200)
    const home = last(assistant, 'staffPortal.home') as StaffHomeVM
    expect(keys(home.cards)).toEqual(
      ['follow_ups', 'hours', 'messages', 'patients', 'requests', 'services', 'visits'].sort(),
    )
    expect(countOf(home.cards, 'visits')).toBe(4)
    expect(countOf(home.cards, 'patients')).toBeNull()
    expect(home.nextVisits.map((v) => v.startsAt)).toEqual([
      '2026-12-12T12:45:00Z',
      '2026-12-12T13:00:00Z',
      '2026-12-12T13:15:00Z',
    ])
    expect(home.nextVisits[0]?.doctor.id).toBe(1)
    await assistant.get('/en/staff/')
    expect((last(assistant, 'staffPortal.home') as StaffHomeVM).chrome.lang).toBe('en')
  })

  it('a doctor counts their own calendar only', async () => {
    const doctor = await portalAs(d1(), 'doctor')
    await today(doctor)
    await doctor.get('/staff/')
    let home = last(doctor, 'staffPortal.home') as StaffHomeVM
    expect(keys(home.cards)).toEqual(
      ['follow_ups', 'messages', 'my_days', 'my_requests', 'patients', 'services', 'visits'].sort(),
    )
    expect(countOf(home.cards, 'visits')).toBe(0)
    expect(home.nextVisits).toEqual([])
    await run(doctor.db, `UPDATE doctor SET login_id = ${String(doctor.loginId)} WHERE id = 1`)
    await doctor.get('/staff/')
    home = last(doctor, 'staffPortal.home') as StaffHomeVM
    expect(countOf(home.cards, 'visits')).toBe(4)
  })

  it('the admin: /staff/ leads to the admin home, whose cards count what the sections do', async () => {
    const admin = await portalAs(d1(), 'admin')
    await run(
      admin.db,
      `INSERT INTO request (reference, view_key, kind, cause, name, phone, reach_by, reason,
         preferred_days, lang, created_at)
       VALUES ('40000001', 'home-test-000000000001', 'call', 'chosen', 'Sample', '+989120000001',
         'call', 'eyelids', '', 'fa', ${String(NOW)})`,
    )
    const res = await admin.get('/staff/')
    expect([res.statusCode, res.headers.location]).toEqual([303, '/staff/admin/'])
    await admin.get('/staff/admin/')
    const home = last(admin, 'admin.home') as AdminHomeVM
    expect(home.cards?.map((c) => c.key)).toHaveLength(11)
    expect(home.cards?.[0]).toEqual({ key: 'requests', count: 1 })
  })

  it('(1.27.6) both staff homes carry today and the visits in the office, a doctor’s own only', async () => {
    const assistant = await portalAs(d1(), 'assistant')
    await today(assistant)
    await run(assistant.db, "UPDATE booking SET visit_state = 'in_exam' WHERE id = 2")
    await run(assistant.db, "UPDATE booking SET visit_state = 'seen' WHERE id = 3")
    // Cancelled, and another day: not counted.
    await run(assistant.db, "UPDATE booking SET visit_state = 'arrived' WHERE id IN (5, 6)")
    await assistant.get('/staff/')
    expect(last(assistant, 'staffPortal.home')).toMatchObject({
      inOffice: 2,
      today: '2026-12-12',
      services: { off: [], allOff: false },
    })

    const admin = await portalAs(d1(), 'admin')
    await today(admin)
    await admin.get('/staff/admin/')
    expect(last(admin, 'admin.home')).toMatchObject({
      inOffice: 1,
      today: '2026-12-12',
      services: { off: [], allOff: false },
    })

    const doctor = await portalAs(d1(), 'doctor')
    await today(doctor)
    await doctor.get('/staff/')
    expect(last(doctor, 'staffPortal.home')).toMatchObject({ inOffice: 0 })
    await run(doctor.db, `UPDATE doctor SET login_id = ${String(doctor.loginId)} WHERE id = 1`)
    await doctor.get('/staff/')
    expect(last(doctor, 'staffPortal.home')).toMatchObject({ inOffice: 1 })
  })

  it('a patient: the six cards, and what the online services say', async () => {
    const patient = await portalAs(d1(), 'patient')
    const self = await insertPatient(patient.db, {
      number: '3300011',
      first: 'مریم',
      last: 'نمونه',
      key: 'مریمنمونه',
    })
    await link(patient.db, patient.loginId, self)
    expect((await patient.get('/portal/')).statusCode).toBe(200)
    const home = last(patient, 'portal.home') as PortalHomeVM
    expect(home.cards?.map((c) => c.key).sort()).toEqual(
      ['book', 'details', 'messages', 'my_visits', 'people', 'records'].sort(),
    )
    expect(home.switches).toEqual({ booking: 'on', call: null, abroad: null })
  })
})
