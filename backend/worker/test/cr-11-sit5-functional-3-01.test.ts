// Bug cr-11-sit5-functional-3-01 (BA-124, BA-130, contract 1.27.12): the plain searches read
// digits in every way the look-up that suggests does, so Search shows every number the list
// offers. Test data only.
import { describe, expect, it } from 'vitest'
import { run } from './helpers/forms.js'
import { insertPatient, NOW, portalAs } from './helpers/portal.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
type Signed = Awaited<ReturnType<typeof portalAs>>
interface Found {
  number: string
}

/** The parts of the four models that hold patient rows. */
interface Model {
  items: Found[]
  patients: Found[]
  results: Found[]
  patient: { results: Found[] }
}
const drawn = (t: Signed) => t.calls.at(-1)?.vm as Model

async function seed(t: Signed) {
  // Twelve records whose mobile ends 4321 and whose number begins 8000.
  for (let i = 0; i < 12; i += 1) {
    await insertPatient(t.db, {
      number: String(8_000_100 + i),
      first: 'Sample',
      last: 'Digits',
      key: 'sampledigits',
      mobile: `+98912${String(100 + i)}4321`,
    })
  }
  await insertPatient(t.db, {
    number: '5550001',
    first: 'Sample',
    last: 'Other',
    key: 'sampleother',
    mobile: '+989120000011',
    nid: '0012345679',
  })
  const landline = await insertPatient(t.db, {
    number: '5550002',
    first: 'Sample',
    last: 'Line',
    key: 'sampleline',
  })
  await run(t.db, `UPDATE patient SET landline = '+982188880077' WHERE id = ${String(landline)}`)
  await insertPatient(t.db, {
    number: '5550003',
    first: 'Sample',
    last: 'Abroad',
    key: 'sampleabroad',
    mobile: '+447700900123',
  })
}

/** Typed text and the number of records it names. */
const TYPED: readonly (readonly [string, number])[] = [
  ['4321', 12],
  ['8000', 12],
  ['۴۳۲۱', 12],
  ['0011', 1],
  ['0000011', 1],
  ['20000011', 1],
  ['120000011', 1],
  ['9120000011', 1],
  ['09120000011', 1],
  ['0098 912 000 0011', 1],
  // Bug cr-11-sit8-pen-03: a + and four to six digits.
  ['+4477', 1],
  ['+44 770', 1],
  ['+447700', 1],
  ['+4999', 0],
  ['0912 000', 1],
  ['+98912000', 1],
  ['(021) 8888', 1],
  ['021-8888', 1],
  ['0012345679', 1],
  ['5550001', 1],
  ['+447700900123', 1],
  ['+4477009', 1],
]

const suggested = async (t: Signed, q: string): Promise<string[]> => {
  expect((await t.post('/staff/suggest/patients/', { q, place: 'find' })).statusCode, q).toBe(200)
  return drawn(t).items.map((p) => p.number)
}

/** Every plain patient search, by the path of its page. */
async function searches(t: Signed): Promise<[string, (q: string) => Promise<Found[]>][]> {
  await run(
    t.db,
    `INSERT INTO booking (reference, view_key, starts_at, ends_at, name, phone, is_child, reason,
       lang, source, created_at, doctor_id)
     VALUES ('90000001', 'search', ${String(NOW + 3600)}, ${String(NOW + 4500)}, 'Sample',
       '+989120000099', 0, 'other', 'fa', 'web', ${String(NOW)}, 1)`,
  )
  const booked = await t.db
    .prepare("SELECT id FROM booking WHERE reference = '90000001'")
    .first<{ id: number }>()
  const link = `/staff/bookings/${String(booked?.id)}/link/`
  return [
    [
      'the Patients page',
      async (q) => {
        expect((await t.post('/staff/find/', { q })).statusCode, q).toBe(200)
        return drawn(t).patients
      },
    ],
    [
      'check-in',
      async (q) => {
        expect((await t.post(link, { q })).statusCode, q).toBe(200)
        return drawn(t).results
      },
    ],
    [
      'the Search button of a new message',
      async (q) => {
        const res = await t.post('/staff/messages/new/', { find: 'patient', patient_q: q })
        expect(res.statusCode, q).toBe(200)
        return drawn(t).patient.results
      },
    ],
  ]
}

describe('cr-11-sit5-functional-3-01: Search finds what the look-up offers (BA-124)', () => {
  it.each([0, 1, 2])(
    'search %i: every number suggested for digits is in its results, and 12 of 12',
    async (page) => {
      // A login of its own for each page: 30 searches a minute (Q17).
      const t = await portalAs(d1(), 'assistant')
      await seed(t)
      const [name, search] = (await searches(t))[page] ?? []
      if (search === undefined) throw new Error('no such search')
      for (const [q, count] of TYPED) {
        const offered = await suggested(t, q)
        const found = (await search(q)).map((p) => p.number)
        expect(offered.length, `${q}: suggestions`).toBe(Math.min(count, 8))
        expect(found, `${String(name)}, ${q}`).toEqual(expect.arrayContaining(offered))
        expect(found.length, `${String(name)}, ${q}`).toBe(count)
      }
    },
  )
})
