// (cr-11, openapi.yaml Q20, R26b, BA-149, D58) The list of online services: its rows and languages
// (nowhere else), the state code of a built page, and what one save of the list means. Pure: the
// server reads the state now, calls `readSwitches`, and stores or asks.
import type { StateCode, SwitchChangeVM, SwitchRow, SwitchRowKey } from './cr11-types.js'
import { many, one, type FormBody } from './form-fields.js'
import type { Lang } from './types.js'

const row = (feature: SwitchRow['feature'], place: SwitchRow['place'], langs: Lang[]) => ({
  key: `${feature}.${place}` as SwitchRowKey,
  feature,
  place,
  langs,
})

export const SWITCH_ROWS: readonly SwitchRow[] = [
  row('booking', 'public', ['fa', 'en', 'ar', 'tg']),
  row('booking', 'portal', ['fa', 'en']),
  row('call', 'public', ['fa', 'en']),
  row('abroad', 'public', ['fa', 'en', 'ar', 'tg']),
]

/** The languages that are off, row by row. */
export type SwitchesOff = Readonly<Record<SwitchRowKey, readonly Lang[]>>

function perRow<T>(value: (r: SwitchRow) => T): Record<SwitchRowKey, T> {
  return Object.fromEntries(SWITCH_ROWS.map((r) => [r.key, value(r)])) as Record<SwitchRowKey, T>
}

export const NOTHING_OFF: SwitchesOff = perRow(() => [])

// ---------- The state of a built page ----------

const LETTERS: readonly (readonly [string, SwitchRowKey])[] = [
  ['b', 'booking.public'],
  ['c', 'call.public'],
  ['a', 'abroad.public'],
]
const CODES: readonly StateCode[] = ['b', 'c', 'a', 'bc', 'ba', 'ca', 'bca']

/** What is off in the public rows of one language, in the order b, c, a; null: nothing is. */
export function stateCode(off: SwitchesOff, lang: Lang): StateCode | null {
  const code = LETTERS.map(([letter, key]) => (off[key].includes(lang) ? letter : '')).join('')
  return CODES.find((c) => c === code) ?? null
}

/** The states built for a language beside the normal one: seven, or three without call requests. */
export function statesOf(lang: Lang): StateCode[] {
  const has = LETTERS.filter(([, key]) =>
    SWITCH_ROWS.some((r) => r.key === key && r.langs.includes(lang)),
  ).map(([letter]) => letter)
  return CODES.filter((code) => Array.from(code).every((letter) => has.includes(letter)))
}

// ---------- `was` and `change` ----------

const inOrder = (r: SwitchRow, langs: ReadonlySet<string>): Lang[] =>
  r.langs.filter((l) => langs.has(l))

/** The languages of a list, each known to the row and named once; null otherwise. */
function langsOf(r: SwitchRow, names: readonly string[]): Set<Lang> | null {
  const found = new Set(r.langs.filter((l) => names.includes(l)))
  return found.size === names.length ? found : null
}

/** `booking.public:ar,tg;booking.portal:;call.public:;abroad.public:` */
export function writeWas(off: SwitchesOff): string {
  return SWITCH_ROWS.map((r) => `${r.key}:${off[r.key].join(',')}`).join(';')
}

export function readWas(text: string): SwitchesOff | null {
  const parts = text.split(';')
  if (parts.length !== SWITCH_ROWS.length) return null
  const off = perRow((): Lang[] => [])
  for (const [i, r] of SWITCH_ROWS.entries()) {
    const [key, list, ...more] = (parts[i] ?? '').split(':')
    if (key !== r.key || list === undefined || more.length > 0) return null
    const langs = langsOf(r, list === '' ? [] : list.split(','))
    if (langs === null) return null
    off[r.key] = inOrder(r, langs)
  }
  return off
}

/** `booking.public:ar=0,tg=0;abroad.public:ar=0`: the states to have, 1 on and 0 off. */
export function writeChange(asked: readonly SwitchChangeVM[]): string {
  return asked
    .map((c) => {
      const langs = SWITCH_ROWS.find((r) => r.key === c.row)?.langs ?? []
      const states = langs.flatMap((l) =>
        c.off.includes(l) ? [`${l}=0`] : c.on.includes(l) ? [`${l}=1`] : [],
      )
      return `${c.row}:${states.join(',')}`
    })
    .join(';')
}

export function readChange(text: string): SwitchChangeVM[] | null {
  const asked: SwitchChangeVM[] = []
  let after = -1
  for (const part of text.split(';')) {
    const [key, list = '', ...more] = part.split(':')
    const at = SWITCH_ROWS.findIndex((r) => r.key === key)
    const r = SWITCH_ROWS[at]
    // Each row once, in the order of the list.
    if (r === undefined || at <= after || more.length > 0) return null
    after = at
    const states = list.split(',').map((s) => /^([a-z]{2})=([01])$/.exec(s))
    if (states.some((m) => m === null)) return null
    if (
      langsOf(
        r,
        states.map((m) => m?.[1] ?? ''),
      ) === null
    )
      return null
    const named = (state: string) =>
      inOrder(r, new Set(states.filter((m) => m?.[2] === state).map((m) => m?.[1] ?? '')))
    asked.push({ row: r.key, off: named('0'), on: named('1') })
  }
  return asked
}

// ---------- One save ----------

export type SwitchesAnswer =
  /** Something would go off: show the question; nothing is saved. */
  | {
      kind: 'ask'
      /** The hidden `change`: everything meant, also what is off already. */
      change: string
      /** What would really change, for the question. */
      changes: SwitchChangeVM[]
      /** "Everything off" was pressed. */
      all: boolean
      /** The languages on after the save. */
      after: Record<SwitchRowKey, Lang[]>
    }
  | { kind: 'save'; changes: SwitchChangeVM[] }
  | { kind: 'unchanged' }
  /** 422, problem `not_saved`. */
  | { kind: 'refused' }

/** What of `asked` is not so already. */
function real(now: SwitchesOff, asked: readonly SwitchChangeVM[]): SwitchChangeVM[] {
  return asked
    .map((c) => ({
      row: c.row,
      off: c.off.filter((l) => !now[c.row].includes(l)),
      on: c.on.filter((l) => now[c.row].includes(l)),
    }))
    .filter((c) => c.off.length + c.on.length > 0)
}

const whole = (r: SwitchRow, on: boolean): SwitchChangeVM => ({
  row: r.key,
  off: on ? [] : [...r.langs],
  on: on ? [...r.langs] : [],
})

/** The ticks against the state the page was opened with: only this person's own changes. */
function ticked(body: FormBody): SwitchChangeVM[] | null {
  const was = readWas(one(body, 'was'))
  if (was === null) return null
  // A tick of a row that does not exist: a tick's name is the only one with a dot in it.
  const names = Object.keys(body).filter((k) => k.includes('.'))
  if (names.some((k) => !SWITCH_ROWS.some((r) => r.key === k))) return null
  const asked: SwitchChangeVM[] = []
  for (const r of SWITCH_ROWS) {
    const on = langsOf(r, many(body, r.key))
    if (on === null) return null
    const wasOff = was[r.key]
    asked.push({
      row: r.key,
      off: r.langs.filter((l) => !on.has(l) && !wasOff.includes(l)),
      on: r.langs.filter((l) => on.has(l) && wasOff.includes(l)),
    })
  }
  return asked.filter((c) => c.off.length + c.on.length > 0)
}

/** SwitchesForm: the first that is there of `change`, `all`, `row` with `set`, or the ticks. */
export function readSwitches(now: SwitchesOff, body: FormBody): SwitchesAnswer {
  const has = (field: string) => body[field] !== undefined
  if (has('change')) {
    const asked = readChange(one(body, 'change'))
    if (asked === null) return { kind: 'refused' }
    const changes = real(now, asked)
    return changes.length === 0 ? { kind: 'unchanged' } : { kind: 'save', changes }
  }
  const all = has('all')
  let asked: SwitchChangeVM[] | null
  if (all || has('row')) {
    const set = one(body, all ? 'all' : 'set')
    const rows = all ? SWITCH_ROWS : SWITCH_ROWS.filter((r) => r.key === one(body, 'row'))
    if ((set !== 'on' && set !== 'off') || rows.length === 0) return { kind: 'refused' }
    asked = rows.map((r) => whole(r, set === 'on'))
  } else asked = ticked(body)
  if (asked === null) return { kind: 'refused' }
  const changes = real(now, asked)
  if (changes.length === 0) return { kind: 'unchanged' }
  if (changes.every((c) => c.off.length === 0)) return { kind: 'save', changes }
  const after = perRow((r) => {
    const c = changes.find((x) => x.row === r.key)
    return r.langs.filter((l) =>
      now[r.key].includes(l) ? (c?.on.includes(l) ?? false) : !(c?.off.includes(l) ?? false),
    )
  })
  return { kind: 'ask', change: writeChange(asked), changes, all, after }
}
