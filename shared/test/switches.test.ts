// (cr-11-T153) R26b, openapi.yaml Q20: the list of online services (BA-149).
import { describe, expect, it } from 'vitest'
import {
  NOTHING_OFF,
  readChange,
  readSwitches,
  readWas,
  stateCode,
  statesOf,
  SWITCH_ROWS,
  writeChange,
  writeWas,
  type SwitchesAnswer,
  type SwitchesOff,
} from '../src/core.js'

const ALL_ON = 'booking.public:;booking.portal:;call.public:;abroad.public:'
const TICKS = {
  'booking.public': ['fa', 'en', 'ar', 'tg'],
  'booking.portal': ['fa', 'en'],
  'call.public': ['fa', 'en'],
  'abroad.public': ['fa', 'en', 'ar', 'tg'],
}
const off = (rows: Partial<SwitchesOff>): SwitchesOff => ({ ...NOTHING_OFF, ...rows })
const EVERYTHING = off({
  'booking.public': ['fa', 'en', 'ar', 'tg'],
  'booking.portal': ['fa', 'en'],
  'call.public': ['fa', 'en'],
  'abroad.public': ['fa', 'en', 'ar', 'tg'],
})
/** The state after an answer that saves. */
function after(now: SwitchesOff, answer: SwitchesAnswer): SwitchesOff {
  if (answer.kind !== 'save') throw new Error(`not a save: ${answer.kind}`)
  const next = { ...now }
  for (const c of answer.changes) {
    const langs = SWITCH_ROWS.find((r) => r.key === c.row)?.langs ?? []
    const wasOff = new Set([...now[c.row], ...c.off])
    next[c.row] = langs.filter((l) => wasOff.has(l) && !c.on.includes(l))
  }
  return next
}
/** Presses the question's button: sends only `change`. */
const confirm = (now: SwitchesOff, asked: SwitchesAnswer): SwitchesAnswer => {
  if (asked.kind !== 'ask') throw new Error(`not asked: ${asked.kind}`)
  return readSwitches(now, { csrf: 'x', change: asked.change })
}

describe('the rows and the states', () => {
  it('BA-149: exactly the four rows, with 4, 2, 2 and 4 languages', () => {
    expect(SWITCH_ROWS.map((r) => [r.key, r.langs.join(' ')])).toEqual([
      ['booking.public', 'fa en ar tg'],
      ['booking.portal', 'fa en'],
      ['call.public', 'fa en'],
      ['abroad.public', 'fa en ar tg'],
    ])
  })

  it('Q20: eight states for Persian and English, four for Arabic and Tajik, never a c there', () => {
    const seven = ['b', 'c', 'a', 'bc', 'ba', 'ca', 'bca']
    expect(statesOf('fa')).toEqual(seven)
    expect(statesOf('en')).toEqual(seven)
    expect(statesOf('ar')).toEqual(['b', 'a', 'ba'])
    expect(statesOf('tg')).toEqual(['b', 'a', 'ba'])
  })

  it('Q20: the code names what is off for the public in one language, in the order b, c, a', () => {
    expect(stateCode(NOTHING_OFF, 'fa')).toBeNull()
    expect(stateCode(EVERYTHING, 'fa')).toBe('bca')
    expect(stateCode(EVERYTHING, 'ar')).toBe('ba')
    expect(stateCode(off({ 'abroad.public': ['en'], 'call.public': ['en'] }), 'en')).toBe('ca')
    expect(stateCode(off({ 'booking.portal': ['fa'] }), 'fa')).toBeNull()
  })
})

describe('was and change', () => {
  it('write what the contract writes and read it back', () => {
    const state = off({ 'booking.public': ['ar', 'tg'] })
    expect(writeWas(state)).toBe('booking.public:ar,tg;booking.portal:;call.public:;abroad.public:')
    expect(readWas(writeWas(state))).toEqual(state)
    expect(readWas(writeWas(EVERYTHING))).toEqual(EVERYTHING)
    const change = 'booking.public:ar=0,tg=0;abroad.public:ar=0'
    expect(readChange(change)).toEqual([
      { row: 'booking.public', off: ['ar', 'tg'], on: [] },
      { row: 'abroad.public', off: ['ar'], on: [] },
    ])
    expect(writeChange(readChange(change) ?? [])).toBe(change)
  })

  it('BA-149: a row, language or state that does not exist is refused', () => {
    for (const bad of [
      '',
      'booking.public:',
      'booking.public:ar=2',
      'booking.public:de=0',
      'call.public:ar=0',
      'call.portal:fa=0',
      'booking.public:ar=0,ar=1',
      'booking.public:ar=0;booking.public:tg=0',
      'booking.public:ar=0;',
      'booking.public:ar=0:x',
    ])
      expect(readChange(bad), bad).toBeNull()
    for (const bad of [
      '',
      'booking.public:',
      `${ALL_ON};x:`,
      ALL_ON.replace('call.public:', 'call.public:ar'),
    ])
      expect(readWas(bad), bad).toBeNull()
  })
})

describe('one save (BA-149)', () => {
  it('ticks: only what differs from `was` is this person’s change; turning off asks', () => {
    const arOff = { ...TICKS, 'booking.public': ['fa', 'en', 'tg'] }
    expect(readSwitches(NOTHING_OFF, { was: ALL_ON, ...arOff })).toEqual({
      kind: 'ask',
      change: 'booking.public:ar=0',
      changes: [{ row: 'booking.public', off: ['ar'], on: [] }],
      all: false,
      after: { ...TICKS, 'booking.public': ['fa', 'en', 'tg'] },
    })
  })

  it('ticks: a row with no tick is off in all its languages, and only turning on asks nothing', () => {
    const ticks: Record<string, string[]> = { ...TICKS }
    delete ticks['call.public']
    expect(readSwitches(NOTHING_OFF, { was: ALL_ON, ...ticks })).toMatchObject({
      kind: 'ask',
      change: 'call.public:fa=0,en=0',
    })
    const now = off({ 'call.public': ['fa', 'en'] })
    expect(readSwitches(now, { was: writeWas(now), ...TICKS })).toEqual({
      kind: 'save',
      changes: [{ row: 'call.public', off: [], on: ['fa', 'en'] }],
    })
  })

  it('one row, and everything, mean all their languages; what is already so is left out', () => {
    const now = off({ 'booking.public': ['ar'] })
    expect(readSwitches(now, { row: 'booking.public', set: 'off' })).toMatchObject({
      kind: 'ask',
      change: 'booking.public:fa=0,en=0,ar=0,tg=0',
      changes: [{ row: 'booking.public', off: ['fa', 'en', 'tg'], on: [] }],
      all: false,
    })
    expect(readSwitches(now, { all: 'off' })).toMatchObject({ kind: 'ask', all: true })
    // With Arabic booking off, everything off and on again turns Arabic on too.
    const none = after(now, confirm(now, readSwitches(now, { all: 'off' })))
    expect(none).toEqual(EVERYTHING)
    expect(after(none, readSwitches(none, { all: 'on' }))).toEqual(NOTHING_OFF)
  })

  it('`change` is read before anything else in the form', () => {
    const body = { change: 'call.public:fa=0', all: 'off', row: 'booking.public', set: 'on' }
    expect(readSwitches(NOTHING_OFF, body)).toEqual({
      kind: 'save',
      changes: [{ row: 'call.public', off: ['fa'], on: [] }],
    })
  })

  it('nothing left to change is `unchanged`', () => {
    expect(readSwitches(NOTHING_OFF, { was: ALL_ON, ...TICKS })).toEqual({ kind: 'unchanged' })
    expect(readSwitches(EVERYTHING, { all: 'off' })).toEqual({ kind: 'unchanged' })
    expect(readSwitches(EVERYTHING, { change: 'call.public:fa=0' })).toEqual({ kind: 'unchanged' })
  })

  it('refused: ticks without `was`, none of the four, a wrong row, state, tick or change', () => {
    for (const body of [
      {},
      TICKS,
      { was: 'x', ...TICKS },
      { was: ALL_ON, ...TICKS, 'call.public': ['ar'] },
      { was: ALL_ON, ...TICKS, 'call.portal': ['fa'] },
      { row: 'call.portal', set: 'off' },
      { row: 'call.public', set: 'maybe' },
      { row: 'call.public' },
      { all: 'x' },
      { change: '' },
    ])
      expect(readSwitches(NOTHING_OFF, body), JSON.stringify(body)).toEqual({ kind: 'refused' })
  })
})

describe('two people at once (BA-149)', () => {
  it('the first turns row 3 off, the second, on an older page, Arabic in row 1: both are off', () => {
    const first = confirm(
      NOTHING_OFF,
      readSwitches(NOTHING_OFF, { row: 'call.public', set: 'off' }),
    )
    const now = after(NOTHING_OFF, first)
    const asked = readSwitches(now, {
      was: ALL_ON,
      ...TICKS,
      'booking.public': ['fa', 'en', 'tg'],
    })
    expect(asked).toMatchObject({ changes: [{ row: 'booking.public', off: ['ar'], on: [] }] })
    expect(after(now, confirm(now, asked))).toEqual(
      off({ 'booking.public': ['ar'], 'call.public': ['fa', 'en'] }),
    )
  })

  it('everything off leaves nothing on, also what a colleague turns on during the question', () => {
    const now = off({ 'abroad.public': ['tg'], 'booking.public': ['ar'] })
    const asked = readSwitches(now, { all: 'off' })
    const meanwhile = off({ 'booking.public': ['ar'] })
    expect(after(meanwhile, confirm(meanwhile, asked))).toEqual(EVERYTHING)
  })
})
