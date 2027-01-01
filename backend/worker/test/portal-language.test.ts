// Changing the portal's language (R107, BA-162; cr-11 decision 22). The control is web/'s (T155)
// and leads to the chrome's `otherLangPath`: the same path in the other language. A refused form
// stands at a path that takes a POST, so a GET of every such path, in either language, must answer
// with a page or a redirect that stays in that language. Test data only.
import { describe, expect, it } from 'vitest'
import { isPortalPath, splitLang } from '../src/access.js'
import type { RouteTable } from '../src/http/routes.js'
import { rows } from './helpers/forms.js'
import { insertPatient, portalAs, vm } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { addRequest, insertBooking, STAFF_KEY, tehran } from './helpers/staff.js'
import { testWorker, useLocalD1 } from './helpers/worker.js'
import { FIXED_NOW } from '@clinic/shared/fixtures'

const d1 = useLocalD1()

async function worker() {
  const held: { table: RouteTable | null } = { table: null }
  const t = await testWorker(d1(), {
    env: { STAFF_PASSWORD_KEY: STAFF_KEY },
    extend: (routes) => {
      held.table = routes
    },
  })
  const admin = await portalAs(d1(), 'admin', t)
  const patient = await portalAs(d1(), 'patient', t)
  const table = held.table
  if (table === null) throw new Error('no route table')
  return { t, admin, patient, table }
}

/** A path for the pattern; `:id` names the booking or the request the test made. */
const pathOfPattern = (pattern: string, sealed: number): string =>
  pattern
    // (cr-11-T45) Only a sealed record has a page there.
    .replace('/sealed/:pid/', `/sealed/${String(sealed)}/`)
    .replace(':date', '2026-12-14')
    .replace(':time', '1615')
    .replace(':who', 'office')
    .replace(':op', 'edit')
    .replace(':mark', 'called')
    .replace(':kind', 'bookings')
    // (cr-11-T144) Doctor 1 has no hours page (404): the second calendar.
    .replace(':did', '2')
    .replace(/:\w+/g, '1')

describe('BA-162: a GET of every path that takes a form, in either language', () => {
  it('answers with a page or a redirect in that language, never 404 or 405', async () => {
    const { t, admin, patient, table } = await worker()
    await insertPatient(t.db, { number: '2700001', first: 'Sample', last: 'One', key: 'sampleone' })
    const sealed = await insertPatient(t.db, {
      number: '2700019',
      first: 'Sample',
      last: 'Sealed',
      key: 'samplesealed',
    })
    await t.db
      .prepare('UPDATE patient SET deleted_at = 1, sealed_at = 1, archived_at = 1 WHERE id = ?1')
      .bind(sealed)
      .run()
    await insertBooking(t.db, bookingRow(tehran('2026-12-14T16:00'), {}))
    await addRequest(t.db)
    await t.db
      .prepare(
        "INSERT INTO doctor (title, name_fa, name_en, active, created_at) VALUES ('optometrist', 'نمونه', 'Sample', 1, 0)",
      )
      .run()
    const patterns = table
      .list()
      .filter((r) => r.method === 'POST' && isPortalPath(pathOfPattern(r.pattern, sealed)))
      .map((r) => r.pattern)
    expect(patterns.length).toBeGreaterThan(100)
    const wrong: string[] = []
    for (const pattern of patterns) {
      const { lang, rest } = splitLang(pathOfPattern(pattern, sealed))
      const who = rest.startsWith('/portal/') ? patient : admin
      const before = t.calls.length
      const res = await who.get(pathOfPattern(pattern, sealed))
      // The keep-alive has one path for both languages and is no page.
      if (rest === '/session/keep/') continue
      const to = res.headers.location ?? ''
      const stays =
        res.statusCode === 303
          ? splitLang(to).lang === lang
          : res.statusCode === 200 && t.calls.slice(before).every((c) => c.lang === lang)
      if (!stays) wrong.push(`${pattern}: ${String(res.statusCode)} ${to}`)
    }
    expect(wrong).toEqual([])
  })

  it('an ended session leads to the sign-in page of the language asked', async () => {
    const { t, admin, patient } = await worker()
    t.setNow(Date.parse(FIXED_NOW) + 13 * 3_600_000)
    for (const [who, path] of [
      [admin, '/staff/find/'],
      [patient, '/portal/details/'],
    ] as const) {
      for (const [prefix, signIn] of [
        ['', '/sign-in/'],
        ['/en', '/en/sign-in/'],
      ] as const) {
        const res = await who.get(`${prefix}${path}`)
        expect([res.statusCode, res.headers.location], prefix + path).toEqual([303, signIn])
      }
    }
  })

  it('while acting, a GET in the other language keeps the act and its 30 minutes', async () => {
    const { t, admin } = await worker()
    const assistant = await portalAs(d1(), 'assistant', t)
    await admin.post(`/staff/admin/act/${String(assistant.loginId)}/`, { reason: 'Sample reason' })
    const since = () =>
      rows(t.db, 'SELECT acting_as, acting_since FROM session WHERE acting_as IS NOT NULL')
    const started = await since()
    expect(started).toHaveLength(1)
    t.setNow(Date.parse(FIXED_NOW) + 10 * 60_000)
    for (const path of ['/en/staff/patients/new/', '/staff/patients/new/']) {
      expect((await admin.get(path)).statusCode).toBe(200)
      const { chrome } = vm(t.calls, 'staffPortal.newPatient')
      expect(chrome.acting).toMatchObject({ role: 'assistant', minutesLeft: 20 })
      expect(chrome.otherLangPath).toBe(
        path.startsWith('/en') ? '/staff/patients/new/' : '/en/staff/patients/new/',
      )
    }
    expect(await since()).toEqual(started)
  })
})
