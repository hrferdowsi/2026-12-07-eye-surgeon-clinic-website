// Patient records (cr-8-T10; architecture 3.9 "Patient records, numbers and links"; R59 to R62;
// D38). Numbers are random, 1 000 000 to 9 999 999, and never reused: every number ever issued is
// a row of `issued_number`, whose primary key refuses a second one, so a collision fails the whole
// batch and another number is tried. The similar-patient step and the search use the same
// normalised values (shared nameKey, E.164 phones, lower-case email).
import {
  nameKey,
  type PathwayStage,
  type PatientRowVM,
  type RecordData,
  type RecordDetailsVM,
} from '@clinic/shared/core'
import { instantAt } from '@clinic/backend/pure'
import type { D1Database, D1PreparedStatement } from '../bindings.js'
import { randomInt } from '../bytes.js'
import {
  codeOf,
  newPatientStatements,
  similarPatients,
  uniqueColumn,
  type NewPatientRow,
  type PatientFields,
  type PatientRow,
} from '../db/index.js'

/** D38: 7 digits, never starting with 0. */
export const randomPatientNumber = (): string => String(randomInt(1_000_000, 10_000_000))

/** Tries before a collision is a fault (9 million numbers; a few thousand records). */
const TRIES = 8

/** The stored columns of a record form's data (R60). */
export function fieldsOf(d: RecordData): PatientFields {
  return {
    first_name: d.first,
    last_name: d.last,
    name_key: nameKey(`${d.first}${d.last}`),
    first_name_en: d.firstEn,
    last_name_en: d.lastEn,
    name_key_en: nameKey(`${d.firstEn}${d.lastEn}`),
    father_name: d.father,
    national_code: d.nid === '' ? null : d.nid,
    passport_no: d.passport === '' ? null : d.passport.toUpperCase(),
    nationality: d.nationality,
    birth_date: d.birth,
    sex: d.sex === '' ? null : d.sex,
    mobile: d.tel?.e164 ?? null,
    landline: d.landline?.e164 ?? null,
    email: d.email,
    province: d.province,
    city: d.city,
    address: d.address,
    postal_code: d.postal,
    em_name: d.emName,
    em_first: d.emFirst,
    em_last: d.emLast,
    em_rel: d.emRel,
    em_tel: d.emTel?.e164 ?? null,
    insurer: d.insurer,
    insurance_no: d.insuranceNo,
    supp_insurer: d.supp,
    supp_no: d.suppNo,
    lang: d.lang === '' ? null : d.lang,
    referral_source: d.source,
    referral_name: d.refName,
  }
}

/** The form field each stored column comes from (the names an audit line holds, R88). */
const FIELD_OF: Record<keyof PatientFields, string | null> = {
  first_name: 'first',
  last_name: 'last',
  name_key: null,
  first_name_en: 'first_en',
  last_name_en: 'last_en',
  name_key_en: null,
  father_name: 'father',
  national_code: 'nid',
  passport_no: 'passport',
  nationality: 'nationality',
  birth_date: 'birth',
  sex: 'sex',
  mobile: 'tel',
  landline: 'landline',
  email: 'email',
  province: 'province',
  city: 'city',
  address: 'address',
  postal_code: 'postal',
  em_name: 'em_name',
  em_first: 'em_first',
  em_last: 'em_last',
  em_rel: 'em_rel',
  em_tel: 'em_tel',
  insurer: 'insurer',
  insurance_no: 'insurance_no',
  supp_insurer: 'supp',
  supp_no: 'supp_no',
  lang: 'lang',
  referral_source: 'source',
  referral_name: 'ref_name',
}

/** The form fields whose stored value changes: names only, for the audit line. */
export function changedFields(before: PatientFields, after: PatientFields): string[] {
  return (Object.keys(FIELD_OF) as (keyof PatientFields)[])
    .filter((c) => FIELD_OF[c] !== null && before[c] !== after[c])
    .map((c) => FIELD_OF[c] ?? c)
}

/** Inserts a record with a new number, and `more(number)` in the same batch (a login, a link, the
 *  audit line), trying another number on a collision. Returns the record's id and number. */
export async function createPatient(
  db: D1Database,
  row: NewPatientRow,
  more: (number: string) => D1PreparedStatement[],
  /** Where numbers come from; tests give a fixed sequence to show the retry. */
  next: () => string = randomPatientNumber,
  /** (`mustHold`) Run before the record is made: when one fails, nothing at all is stored and the
   *  error is thrown to the caller (`wasNotHeld`). */
  requires: readonly D1PreparedStatement[] = [],
): Promise<{ id: number; number: string }> {
  for (let i = 0; i < TRIES; i += 1) {
    const number = next()
    try {
      const results = await db.batch([
        ...requires,
        ...newPatientStatements(db, row, number),
        ...more(number),
      ])
      const made = results[requires.length]
      if (made === undefined) throw new Error('createPatient: no result')
      return { id: made.meta.last_row_id, number }
    } catch (err) {
      // The number was issued before (or is a login's sign-in): try another.
      if (uniqueColumn(err, 'issued_number') === 'number') continue
      if (uniqueColumn(err, 'login') === 'sign_in') continue
      throw err
    }
  }
  throw new Error('createPatient: no free number after several tries')
}

type Matched = PatientRowVM['matched'][number]

/** The head of a record and its rows in lists (PatientRowVM, PatientMarksVM). */
export function rowVM(p: PatientRow, matched: Matched[] = []): PatientRowVM {
  return {
    id: p.id,
    number: p.number,
    first: p.first_name,
    last: p.last_name,
    verified: p.verified === 1,
    possibleDuplicate: p.possible_duplicate === 1,
    archived: p.archived_at !== null,
    stage: p.pathway_stage as PathwayStage,
    allergy: p.allergy === 1,
    birthYear: p.birth_date === null ? null : Number(p.birth_date.slice(0, 4)),
    // cr-8-sit3-functional-1 (1.10.0, P16): the date itself, so a Persian page shows the Jalali year.
    birth: p.birth_date,
    tel: p.mobile ?? p.landline,
    matched,
  }
}

/** (cr-11-T69, R105) A row of the similar-patient and link pages: the record's email too, `''`
 *  for none. For those two staff pages only; no other row carries it. */
export const withEmail = (row: PatientRowVM, p: PatientRow): PatientRowVM => ({
  ...row,
  email: p.email ?? '',
})

/** (cr-11-T78, Q17) A row found by a plain search: the last four digits of the phone only; the
 *  whole number is read on the record, where opening is recorded. */
export function searchRowVM(p: PatientRow): PatientRowVM {
  const row = rowVM(p)
  return { ...row, tel: null, ...(row.tel === null ? {} : { telEnd: row.tel.slice(-4) }) }
}

/** Whole years from a Gregorian birth date to the Tehran day `today`. */
export function ageOn(birth: string | null, today: string): number | null {
  if (birth === null) return null
  const [by = 0, bm = 0, bd = 0] = birth.split('-').map(Number)
  const [ty = 0, tm = 0, td = 0] = today.split('-').map(Number)
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0)
}

/** The emergency contact's two names; a row written before them is split at the last space, one
 *  word being the first name, as migration 0015 does. */
export function emergencyNames(p: { em_name: string; em_first: string; em_last: string }): {
  first: string
  last: string
} {
  if (p.em_first !== '') return { first: p.em_first, last: p.em_last }
  const name = p.em_name.trim()
  const at = name.lastIndexOf(' ')
  return at === -1
    ? { first: name, last: '' }
    : { first: name.slice(0, at), last: name.slice(at + 1) }
}

export function detailsVM(p: PatientRow): RecordDetailsVM {
  const em = emergencyNames(p)
  // (cr-11, Q2) A number stored without its code takes it from splitPhone.
  const telCc = p.mobile_cc ?? codeOf(p.mobile)
  const landlineCc = p.landline_cc ?? codeOf(p.landline)
  const emTelCc = p.em_tel_cc ?? codeOf(p.em_tel)
  return {
    firstEn: p.first_name_en,
    lastEn: p.last_name_en,
    agreement:
      p.consent_at === null
        ? null
        : { at: instantAt(p.consent_at), source: p.consent_source ?? 'staff_form' },
    nameCheck: p.name_check === 1,
    emFirst: em.first,
    emLast: em.last,
    ...(telCc === null ? {} : { telCc }),
    ...(landlineCc === null ? {} : { landlineCc }),
    ...(emTelCc === null ? {} : { emTelCc }),
    first: p.first_name,
    last: p.last_name,
    father: p.father_name,
    nid: p.national_code ?? '',
    passport: p.passport_no ?? '',
    nationality: p.nationality,
    birth: p.birth_date,
    sex: p.sex ?? '',
    tel: p.mobile,
    landline: p.landline,
    email: p.email ?? '',
    province: p.province,
    city: p.city,
    address: p.address,
    postal: p.postal_code,
    emName: p.em_name,
    emRel: p.em_rel,
    emTel: p.em_tel,
    insurer: p.insurer,
    insuranceNo: p.insurance_no,
    supp: p.supp_insurer,
    suppNo: p.supp_no,
    lang: p.lang ?? '',
    source: (p.referral_source ?? null) as RecordDetailsVM['source'],
    refName: p.referral_name,
  }
}

/** R61: the records like these fields, each with what matched; archived ones are marked by
 *  rowVM. Empty values match nothing. `emails` adds each record's, for the staff's page only: the
 *  public sign-up asks the same question. */
export async function similarTo(
  db: D1Database,
  f: PatientFields,
  emails = false,
): Promise<PatientRowVM[]> {
  const rows = await similarPatients(db, {
    mobile: f.mobile,
    landline: f.landline,
    email: f.email,
    nationalCode: f.national_code,
    passport: f.passport_no,
    nameKey: f.name_key,
    nameKeyEn: f.name_key_en,
  })
  return rows.map((r) => {
    const matched: Matched[] = []
    if (r.m_tel === 1) matched.push('tel')
    if (r.m_landline === 1) matched.push('landline')
    if (r.m_email === 1) matched.push('email')
    if (r.m_nid === 1) matched.push('nid')
    if (r.m_passport === 1) matched.push('passport')
    if (r.m_name === 1) matched.push('name')
    const row = rowVM(r, matched)
    return emails ? withEmail(row, r) : row
  })
}
