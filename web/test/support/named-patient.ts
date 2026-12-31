import type { WebRenderer } from '../../src/renderer-core.js'

export interface NamedPatient {
  first: string
  last: string
  firstEn: string
  lastEn: string
}
/** Patient A of BA-167: typed in Persian, with a whole English spelling. */
export const ARMAN: NamedPatient = {
  first: 'آرمان',
  last: 'تستی',
  firstEn: 'Arman',
  lastEn: 'Testi',
}

/** The view model with patient `who` wherever a person or a row with a person's name stands. */
export function named(x: unknown, who: NamedPatient): unknown {
  if (Array.isArray(x)) return x.map((y) => named(y, who))
  if (typeof x !== 'object' || x === null) return x
  const o: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(x)) o[k] = named(v, who)
  // The last two: a form's own fields, on the page that asks about similar records.
  if (typeof o.first === 'string' && typeof o.last === 'string')
    Object.assign(o, who, { first_en: who.firstEn, last_en: who.lastEn })
  if ('nameEn' in o) o.nameEn = { first: who.firstEn, last: who.lastEn }
  if (typeof o.name === 'string' && 'reference' in o)
    Object.assign(o, { name: `${who.first} ${who.last}`, person: { ...who } })
  return o
}

/** A renderer that draws every gallery state with this one patient in it. */
export function withPatient(renderer: WebRenderer, who: NamedPatient): WebRenderer {
  const wrap = (part: object): object =>
    new Proxy(part, {
      get(target, key) {
        const value: unknown = Reflect.get(target, key)
        if (typeof value === 'function')
          return (vm: unknown, ...rest: unknown[]) =>
            (value as (...x: unknown[]) => unknown).call(target, named(vm, who), ...rest)
        return typeof value === 'object' && value !== null ? wrap(value) : value
      },
    })
  return wrap(renderer) as WebRenderer
}
