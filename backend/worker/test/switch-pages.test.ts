// cr-11-T111: the list of online services in the staff's pages, its save and the homes' reminder
// (openapi.yaml Q20, SwitchesForm; R26b, BA-149, BA-106, MK-88, D58). Test data only.
import {
  NOTHING_OFF,
  writeWas,
  type AdminHomeVM,
  type Role,
  type StaffHomeVM,
  type StaffSwitchConfirmVM,
  type StaffSwitchesVM,
  type SwitchRowKey,
} from '@clinic/shared/core'
import { FIXED_NOW } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { rows } from './helpers/forms.js'
import { portalAs } from './helpers/portal.js'
import { useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()
const NOW = Date.parse(FIXED_NOW)
const PATH = '/staff/switches/'
const EVERY = ['fa', 'en', 'ar', 'tg']
/** The ticks of the whole list, all on. */
const TICKS = {
  'booking.public': EVERY,
  'booking.portal': ['fa', 'en'],
  'call.public': ['fa', 'en'],
  'abroad.public': EVERY,
}
const WAS_ON = writeWas(NOTHING_OFF)

const last = (t: TestWorker, name: string): unknown => {
  const found = t.calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  return found.vm
}
const listed = (t: TestWorker) => last(t, 'staffPortal.switches') as StaffSwitchesVM
const asked = (t: TestWorker) => last(t, 'staffPortal.switchConfirm') as StaffSwitchConfirmVM
const langsOff = (vm: StaffSwitchesVM, key: SwitchRowKey) =>
  vm.rows.find((r) => r.row === key)?.langs.flatMap((l) => (l.on ? [] : [l.lang]))
const off = (t: TestWorker) =>
  rows<{ row: string; lang: string }>(
    t.db,
    "SELECT feature || '.' || place AS row, lang FROM site_switch WHERE is_on = 0 ORDER BY 1, 2",
  )
const lines = (t: TestWorker) =>
  rows<{ actor: number; acting_admin: number | null; fields: string }>(
    t.db,
    "SELECT actor, acting_admin, fields FROM audit WHERE action = 'switches' ORDER BY id",
  )

describe('cr-11-T111: the list (BA-149)', () => {
  it('shows the four rows with every language on; a doctor sees it without a control', async () => {
    for (const role of ['admin', 'assistant', 'doctor'] as const) {
      const t = await portalAs(d1(), role)
      expect((await t.get(PATH)).statusCode).toBe(200)
      const vm = listed(t)
      expect(vm.rows.map((r) => [r.row, r.langs.map((l) => l.lang), r.last])).toEqual([
        ['booking.public', EVERY, null],
        ['booking.portal', ['fa', 'en'], null],
        ['call.public', ['fa', 'en'], null],
        ['abroad.public', EVERY, null],
      ])
      expect(vm).toMatchObject({ was: WAS_ON, saved: null, history: [], problem: null })
      expect(vm.canChange, role).toBe(role !== 'doctor')
    }
  })

  it('a direct POST by a doctor or a patient is 403 and saves nothing', async () => {
    for (const role of ['doctor', 'patient'] as const) {
      const t = await portalAs(d1(), role)
      for (const url of [PATH, `/en${PATH}`]) {
        const res = await t.post(url, { change: 'booking.public:ar=0' })
        expect(res.statusCode, `${role} ${url}`).toBe(403)
      }
      expect(await off(t)).toEqual([])
      expect(await lines(t)).toEqual([])
    }
  })

  it('a row or language that does not exist is 422 not_saved and nothing is saved', async () => {
    const t = await portalAs(d1(), 'assistant')
    const BAD: Record<string, string | string[]>[] = [
      { row: 'booking.shop', set: 'off' },
      { row: 'booking.public', set: 'gone' },
      { all: 'maybe' },
      { change: 'call.public:ar=0' },
      { change: 'booking.public:de=0' },
      { change: '' },
      { was: 'nonsense', ...TICKS },
      { was: WAS_ON, ...TICKS, 'booking.shop': 'fa' },
      { was: WAS_ON, ...TICKS, 'call.public': ['fa', 'tg'] },
      {},
    ]
    for (const body of BAD) {
      const res = await t.post(PATH, body)
      expect(res.statusCode, JSON.stringify(body)).toBe(422)
      expect(listed(t).problem).toBe('not_saved')
    }
    expect(await off(t)).toEqual([])
    expect(await lines(t)).toEqual([])
  })

  it('turning something off is asked first; the answer saves one line a row and `saved` names them', async () => {
    const t = await portalAs(d1(), 'assistant')
    const ticks = { ...TICKS, 'booking.public': ['fa', 'en'], 'call.public': ['en'], was: WAS_ON }
    expect((await t.post(PATH, ticks)).statusCode).toBe(200)
    const question = asked(t)
    expect(question.all).toBe(false)
    expect(question.changes).toEqual([
      { row: 'booking.public', off: ['ar', 'tg'], on: [] },
      { row: 'call.public', off: ['fa'], on: [] },
    ])
    expect(await off(t)).toEqual([])
    expect(await lines(t)).toEqual([])

    const res = await t.post(PATH, { change: question.change })
    expect([res.statusCode, res.headers.location]).toEqual([303, PATH])
    expect(await lines(t)).toEqual([
      { actor: t.loginId, acting_admin: null, fields: 'booking.public:ar=0,tg=0' },
      { actor: t.loginId, acting_admin: null, fields: 'call.public:fa=0' },
    ])
    await t.get(PATH)
    const vm = listed(t)
    expect(vm.saved).toEqual(question.changes)
    expect(vm.chrome.notice).toBe('switches_saved')
    expect(vm.was).toBe('booking.public:ar,tg;booking.portal:;call.public:fa;abroad.public:')
    expect(langsOff(vm, 'booking.public')).toEqual(['ar', 'tg'])
    expect(vm.rows[0]?.last).toMatchObject({
      at: '2026-12-12T08:30:00Z',
      by: { login: { id: t.loginId, role: 'assistant' }, actingAdmin: null },
    })
    expect(vm.rows[1]?.last).toBeNull()
    expect(vm.history).toHaveLength(2)
    // The notice is shown once.
    await t.get(PATH)
    expect(listed(t).saved).toBeNull()

    // Turning on is saved at once, and names only that.
    t.setNow(NOW + 60_000)
    const on = await t.post(PATH, { row: 'booking.public', set: 'on' })
    expect(on.statusCode).toBe(303)
    await t.get(PATH)
    expect(listed(t).saved).toEqual([{ row: 'booking.public', off: [], on: ['ar', 'tg'] }])
    expect(listed(t).history).toHaveLength(3)
    expect(listed(t).history[0]).toMatchObject({ row: 'booking.public', on: ['ar', 'tg'] })
    expect(listed(t).rows[0]?.last).toBeNull()
  })

  it('two pages open at once: each save changes only its own part; what is as asked is passed over', async () => {
    const t = await portalAs(d1(), 'admin')
    // Another page turns Arabic booking off after this one was opened with everything on.
    await t.post(PATH, { change: 'booking.public:ar=0' })
    t.setNow(NOW + 60_000)
    await t.post(PATH, { was: WAS_ON, ...TICKS, 'call.public': ['fa'] })
    expect(asked(t).changes).toEqual([{ row: 'call.public', off: ['en'], on: [] }])
    await t.post(PATH, { change: asked(t).change })
    expect(await off(t)).toEqual([
      { row: 'booking.public', lang: 'ar' },
      { row: 'call.public', lang: 'en' },
    ])
    // Nothing left to change.
    for (const body of [
      { change: 'call.public:en=0' },
      { was: WAS_ON, ...TICKS },
      { row: 'booking.portal', set: 'on' },
    ]) {
      const res = await t.post(PATH, body)
      expect(res.statusCode, JSON.stringify(body)).toBe(200)
      expect(listed(t).problem).toBe('unchanged')
    }
    expect(await lines(t)).toHaveLength(2)
  })

  it('"everything off" is one question and leaves nothing on, also what a colleague turned on meanwhile; "everything on" turns on what was off before', async () => {
    const t = await portalAs(d1(), 'admin')
    await t.post(PATH, { change: 'booking.public:ar=0' })
    t.setNow(NOW + 60_000)
    expect((await t.post(PATH, { all: 'off' })).statusCode).toBe(200)
    const question = asked(t)
    expect(question.all).toBe(true)
    expect(question.after).toEqual({
      'booking.public': [],
      'booking.portal': [],
      'call.public': [],
      'abroad.public': [],
    })
    // A colleague turns Arabic booking on while the question is open.
    await t.post(PATH, { row: 'booking.public', set: 'on' })
    t.setNow(NOW + 120_000)
    expect((await t.post(PATH, { change: question.change })).statusCode).toBe(303)
    expect(await off(t)).toHaveLength(12)
    await t.get(PATH)
    expect(listed(t).saved?.map((c) => c.row)).toEqual([
      'booking.public',
      'booking.portal',
      'call.public',
      'abroad.public',
    ])

    t.setNow(NOW + 180_000)
    expect((await t.post(PATH, { all: 'on' })).statusCode).toBe(303)
    expect(await off(t)).toEqual([])
  })

  it('an admin acting as an assistant is named in the line; acting as a doctor saves nothing', async () => {
    const admin = await portalAs(d1(), 'admin')
    const acting = async (role: Extract<Role, 'assistant' | 'doctor'>) => {
      const other = await portalAs(d1(), role, admin)
      const res = await admin.post(`/staff/admin/act/${String(other.loginId)}/`, {
        reason: 'Checking the services list',
      })
      expect(res.statusCode).toBe(303)
      return other.loginId
    }
    const assistant = await acting('assistant')
    expect((await admin.post(PATH, { change: 'call.public:fa=0' })).statusCode).toBe(303)
    expect(await lines(admin)).toEqual([
      { actor: assistant, acting_admin: admin.loginId, fields: 'call.public:fa=0' },
    ])
    await admin.get(PATH)
    expect(listed(admin).history[0]?.by).toMatchObject({
      login: { id: assistant },
      actingAdmin: { id: admin.loginId },
    })
    await admin.post('/session/act/stop/')
    await acting('doctor')
    expect((await admin.post(PATH, { all: 'off' })).statusCode).toBe(403)
    expect((await admin.get(PATH)).statusCode).toBe(200)
    expect(listed(admin).canChange).toBe(false)
  })
})

describe('cr-11-T111: the card and the reminder on the staff homes (BA-106, MK-88)', () => {
  it('every staff home has the card and what is off by row with its last change; nothing once all is on', async () => {
    const homes = [
      ['admin', '/staff/admin/', 'admin.home'],
      ['assistant', '/staff/', 'staffPortal.home'],
      ['doctor', '/staff/', 'staffPortal.home'],
    ] as const
    for (const [role, url, name] of homes) {
      const t = await portalAs(d1(), role)
      const by = (await portalAs(d1(), 'assistant', t)).loginId
      const set = (isOn: number) =>
        t.db
          .prepare(
            `INSERT OR REPLACE INTO site_switch VALUES ('booking', 'public', 'ar', ?1, ?2, ?3, NULL)`,
          )
          .bind(isOn, NOW / 1000, by)
          .run()
      const home = async () => {
        await t.get(url)
        return last(t, name) as StaffHomeVM | AdminHomeVM
      }
      await set(0)
      const some = await home()
      expect(some.cards?.find((c) => c.key === 'services')).toEqual({
        key: 'services',
        count: null,
      })
      expect(some.services?.allOff).toBe(false)
      expect(some.services?.off).toMatchObject([
        {
          row: 'booking.public',
          last: { at: '2026-12-12T08:30:00Z', by: { login: { id: by } } },
        },
      ])
      await set(1)
      expect((await home()).services).toEqual({ off: [], allOff: false })
    }
  })

  it('everything off says so', async () => {
    const t = await portalAs(d1(), 'admin')
    await t.post(PATH, { all: 'off' })
    await t.post(PATH, { change: asked(t).change })
    await t.get('/staff/admin/')
    const services = (last(t, 'admin.home') as AdminHomeVM).services
    expect(services?.allOff).toBe(true)
    expect(services?.off).toHaveLength(4)
  })
})
