// A form that takes a chosen person (cr-11-T80; openapi.yaml Q16; R106 c, BA-125): the field sends
// its value, the typed text, and the buttons `find` and `clear`. A search here is a plain search:
// it has that limit (Q17), not the look-up's, and its rows carry no whole phone.
import {
  cleanText,
  normaliseDigits,
  parsePhone,
  patientSearchForm,
  type PatientRowVM,
  type PatientSuggestionVM,
  type PickSent,
  type PickVM,
} from '@clinic/shared/core'
import { searchPatients, type PatientRow } from '../db/index.js'
import { searchAllowed } from './portal-staff.js'
import type { Ctx } from './routes.js'
import { lookupOf } from './staff-day.js'

/** The rows a plain search shows at most (P15). */
const FOUND_MAX = 50

export function suggestionOf(p: PatientRow): PatientSuggestionVM {
  return {
    id: p.id,
    number: p.number,
    first: p.first_name,
    last: p.last_name,
    firstEn: p.first_name_en,
    lastEn: p.last_name_en,
    birthYear: p.birth_date === null ? null : Number(p.birth_date.slice(0, 4)),
    birth: p.birth_date,
    telEnd: (p.mobile ?? p.landline ?? '').slice(-4),
    verified: p.verified === 1,
    possibleDuplicate: p.possible_duplicate === 1,
    archived: p.archived_at !== null,
  }
}

/** The same from a row of the record pages, for a form opened with a record already filled in. */
export function suggestionOfRow(r: PatientRowVM): PatientSuggestionVM {
  return {
    id: r.id,
    number: r.number,
    first: r.first,
    last: r.last,
    birthYear: r.birthYear ?? null,
    birth: r.birth ?? null,
    telEnd: (r.tel ?? '').slice(-4),
    verified: r.verified,
    possibleDuplicate: r.possibleDuplicate,
    archived: r.archived,
  }
}

/** The field as the page shows it again. With `search`, the rows of what was typed (none chosen);
 *  `limited`: the search limit is reached and nothing was read. Archived records are not offered. */
export async function patientPick(
  ctx: Ctx,
  sent: PickSent,
  chosen: PatientRow | null,
  search: boolean,
): Promise<{ pick: PickVM<PatientSuggestionVM>; limited: boolean }> {
  const q = sent.act === 'clear' ? '' : sent.q.slice(0, 80)
  const pick: PickVM<PatientSuggestionVM> = {
    q,
    chosen: chosen === null ? null : suggestionOf(chosen),
    results: null,
    more: false,
  }
  if (!search) return { pick, limited: false }
  const form = patientSearchForm({ q })
  // Too little to search for: no rows, and nothing counted.
  const lookup = form.ok ? lookupOf(form.data.query) : null
  if (lookup === null) return { pick: { ...pick, results: [] }, limited: false }
  if (!(await searchAllowed(ctx))) return { pick, limited: true }
  const found = await searchPatients(ctx.db, lookup, false, FOUND_MAX + 1)
  const results = found.slice(0, FOUND_MAX).map(suggestionOf)
  return { pick: { ...pick, results, more: found.length > FOUND_MAX }, limited: false }
}

const NAME = /^[\p{L}\p{M}\s\u200C'\u2019-]+$/u

/** What a typed look-up text says about a new person (Q16 `clear`, NewPatientForm `start`): a name
 *  split at its last space (one word: the last name), or a phone number; anything else is
 *  dropped. */
export function typedPerson(q: string): { first: string; last: string } | { tel: string } | null {
  const text = cleanText(q).slice(0, 80)
  if (parsePhone(text) !== null) return { tel: normaliseDigits(text) }
  if (!NAME.test(text) || !/\p{L}/u.test(text)) return null
  const words = text.split(/\s+/)
  const last = words.pop() ?? ''
  return { first: words.join(' '), last }
}
