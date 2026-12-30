// Deleting a patient's information (cr-11-T45; R103, BA-104; architecture 3.10, D51;
// openapi.yaml /{plang}/staff/admin/patients/{pid}/erase/). The sealed records are
// http/sealed.ts. Admin only (`admin.erase`; the area rule refuses an acting admin, whose role is
// the acted-as one). The guard has checked the session, Origin, CSRF and the action. The batch is
// records/erase.ts; the server requires all three conditions here (how it was asked, the identity
// tick, the record's own number).
import { instantAt } from '@clinic/backend/pure'
import {
  many,
  normalisePatientNumber,
  one,
  parseId,
  portalPaths,
  toInstant,
  type AdminEraseVM,
  type CoreLang,
  type FieldError,
  type FormBody,
  type FormValues,
  type PatientRowVM,
  type PortalFieldName,
  type StaffRef,
} from '@clinic/shared/core'
import { unlinkedRows, type UnlinkedRow } from '../db/erase.js'
import { doctors, patientById, type PatientRow } from '../db/index.js'
import {
  eraseCounts,
  erasedNumber,
  loginsOfErased,
  openEraseRequest,
  upcomingOfErased,
} from '../db/sealed.js'
import { doctorRef } from '../diary/doctors.js'
import { isEraseRequest, requestById } from '../office/requests.js'
import { erasePatient } from '../records/erase.js'
import { rowVM } from '../records/index.js'
import { requestVMs } from './admin.js'
import { registerSealed } from './sealed.js'
import { isLive } from './patients.js'
import { ALL_CHANGEABLE, COLUMN_OF } from './portal-pages.js'
import { portalChrome, portalPage, portalRenderer } from './portal-kit.js'
import { actorOf, LANGS, noticeFor, notFoundIn, sessionOf } from './portal-staff.js'
import { seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'
import { idOf, onlyMethods } from './staff-kit.js'

const instant = (seconds: number) => toInstant(new Date(seconds * 1000))

const ASKED_BY = ['phone', 'desk', 'portal'] as const

/** Who the person is: kept by a sealed record, so listed as going only when all of it goes. */
const IDENTITY_FIELDS: ReadonlySet<string> = new Set([
  'first',
  'last',
  'first_en',
  'last_en',
  'father',
  'birth',
  'sex',
])

/** The record's filled details that the deletion clears. */
function goingFields(p: PatientRow, scope: 'sealed' | 'all'): PortalFieldName[] {
  const filled = (v: unknown) => v !== null && v !== ''
  const changeable = ALL_CHANGEABLE.filter(
    (f) => filled(p[COLUMN_OF[f]]) && (scope === 'all' || !IDENTITY_FIELDS.has(f)),
  )
  return [
    ...changeable,
    ...(filled(p.lang) ? ['lang'] : []),
    ...(filled(p.referral_name) ? ['ref_name'] : []),
  ] as PortalFieldName[]
}

const unlinkedValue = (r: UnlinkedRow) => `${r.kind}:${String(r.id)}`

interface EraseForm {
  values: FormValues
  errors: FieldError[]
  problem: 'already' | null
}

const NO_FORM: EraseForm = { values: {}, errors: [], problem: null }

/** AdminEraseVM of a live record: what goes and what stays. */
async function eraseView(
  ctx: Ctx,
  lang: CoreLang,
  p: PatientRow,
): Promise<Omit<AdminEraseVM, 'chrome' | 'form'>> {
  const [counts, upcoming, logins, also, requestId, calendars] = await Promise.all([
    eraseCounts(ctx.db, p.id, ctx.now),
    upcomingOfErased(ctx.db, p.id, ctx.now),
    loginsOfErased(ctx.db, p.id),
    unlinkedRows(ctx.db, p.id),
    openEraseRequest(ctx.db, p.id),
    doctors(ctx.db),
  ])
  const row = requestId === null ? null : await requestById(ctx.db, requestId)
  const [request = null] = await requestVMs(ctx, lang, row === null ? [] : [row], () => true)
  const scope =
    counts.medical === 1 && !ctx.config.portal.medical_records_may_be_deleted ? 'sealed' : 'all'
  const kept = scope === 'sealed'
  const doctorOf = new Map<number, StaffRef>(
    calendars.map((d) => [d.id, doctorRef(ctx.config, d, lang)]),
  )
  const nameOf = (r: {
    name: string
    first_name: string
    last_name: string
    first_name_en: string
    last_name_en: string
  }) => ({
    // A row written before cr-11 has one name only.
    first: r.first_name || r.name,
    last: r.last_name,
    firstEn: r.first_name_en,
    lastEn: r.last_name_en,
  })
  return {
    patient: rowVM(p),
    scope,
    goes: {
      fields: goingFields(p, scope),
      upcoming: upcoming.flatMap((b) => {
        const doctor = doctorOf.get(b.doctor_id)
        return doctor === undefined
          ? []
          : [{ bookingId: b.id, startsAt: instantAt(b.starts_at), name: nameOf(b), doctor }]
      }),
      requests: counts.requests,
      logins: logins.map((l) => ({ signIn: l.sign_in, deleted: l.other === 0 })),
    },
    stays: {
      visits: kept ? counts.visits : 0,
      notes: kept ? counts.notes : 0,
      messages: kept ? counts.messages : 0,
      payments: kept ? counts.payments : 0,
      pathway: kept ? counts.pathway : 0,
    },
    also: also.map((r) => ({
      value: unlinkedValue(r),
      name: nameOf(r),
      at: instant(r.at),
      kind: r.kind,
    })),
    request,
  }
}

/** The row of a record that was erased meanwhile: its number, and no detail. */
const erasedRow = (id: number, number: string): PatientRowVM => ({
  id,
  number,
  first: '',
  last: '',
  verified: false,
  possibleDuplicate: false,
  archived: true,
  stage: 'none',
  allergy: false,
  birthYear: null,
  birth: null,
  tel: null,
  matched: [],
})

async function erasePage(
  ctx: Ctx,
  lang: CoreLang,
  status: number,
  view: Omit<AdminEraseVM, 'chrome' | 'form'>,
  form: EraseForm = NO_FORM,
): Promise<Response> {
  return portalPage(
    status,
    portalRenderer(ctx).admin.erase({
      chrome: await portalChrome(ctx, sessionOf(ctx), lang),
      ...view,
      form: { token: '', ...form },
    }),
  )
}

/** 409 `already`: erased meanwhile, so there is nothing left to show or to do; else 404. */
async function alreadyOrNotFound(ctx: Ctx, lang: CoreLang, id: number | null): Promise<Response> {
  const number = id === null ? null : await erasedNumber(ctx.db, id)
  if (id === null || number === null) return notFoundIn(ctx, lang)
  return erasePage(
    ctx,
    lang,
    409,
    {
      patient: erasedRow(id, number),
      scope: 'all',
      goes: { fields: [], upcoming: [], requests: 0, logins: [] },
      stays: { visits: 0, notes: 0, messages: 0, payments: 0, pathway: 0 },
      also: [],
      request: null,
    },
    { values: {}, errors: [], problem: 'already' },
  )
}

/** The typed number must be the record's own (rule 7: digits of any script). */
export function numberError(body: FormBody, number: string): FieldError[] {
  const typed = one(body, 'patient_no').trim()
  if (typed === '') return [{ field: 'patient_no', code: 'required' }]
  return normalisePatientNumber(typed) === number ? [] : [{ field: 'patient_no', code: 'invalid' }]
}

/** `also` as the ids of each kind, or null when a value is not one the page listed (404). */
function ticked(
  sent: readonly string[],
  listed: readonly UnlinkedRow[],
): { bookings: number[]; requests: number[] } | null {
  const rows = new Map(listed.map((r) => [unlinkedValue(r), r]))
  const out = { bookings: [] as number[], requests: [] as number[] }
  for (const value of sent) {
    const row = rows.get(value)
    if (row === undefined) return null
    out[row.kind === 'booking' ? 'bookings' : 'requests'].push(row.id)
  }
  return out
}

function registerErasePage(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.admin.erase(lang, 2).replace('/2/', '/:pid/')
  routes.get(
    path,
    async ({ ctx, params }) => {
      const id = idOf(params.pid)
      const p = id === null ? null : await patientById(ctx.db, id)
      return isLive(p)
        ? erasePage(ctx, lang, 200, await eraseView(ctx, lang, p))
        : notFoundIn(ctx, lang)
    },
    'admin.erase',
  )
  routes.post(
    path,
    async ({ ctx, params, body }) => {
      const id = idOf(params.pid)
      const p = id === null ? null : await patientById(ctx.db, id)
      if (!isLive(p)) return alreadyOrNotFound(ctx, lang, id)
      const also = many(body, 'also')
      const rows = ticked(also, also.length === 0 ? [] : await unlinkedRows(ctx.db, p.id))
      if (rows === null) return notFoundIn(ctx, lang)

      const askedBy = ASKED_BY.find((a) => a === one(body, 'asked_by'))
      const checked = one(body, 'checked') === 'yes'
      const sentRequest = one(body, 'request').trim()
      const cited = sentRequest === '' ? null : parseId(sentRequest)
      const request = cited === null ? null : await requestById(ctx.db, cited)
      const errors: FieldError[] = []
      if (askedBy === undefined) errors.push({ field: 'asked_by', code: 'required' })
      if (!checked) errors.push({ field: 'checked', code: 'required' })
      errors.push(...numberError(body, p.number))
      // As the other record actions: a request cited must be one this answers, which is any open
      // request to erase this record (all of them are done by it).
      const answers =
        request?.status === 'open' && isEraseRequest(request) && request.patient_id === p.id
      if (sentRequest !== '' && !answers) {
        errors.push({ field: 'request', code: 'invalid' })
      }
      if (askedBy === undefined || errors.length > 0) {
        return erasePage(ctx, lang, 422, await eraseView(ctx, lang, p), {
          values: {
            asked_by: one(body, 'asked_by'),
            checked: one(body, 'checked'),
            patient_no: one(body, 'patient_no'),
            also,
          },
          errors,
          problem: null,
        })
      }

      const done = await erasePatient(ctx, {
        patient: p.id,
        askedBy,
        at: ctx.now,
        author: actorOf(sessionOf(ctx)),
        mayDelete: ctx.config.portal.medical_records_may_be_deleted,
        ...rows,
      })
      if (done === 'already') return alreadyOrNotFound(ctx, lang, p.id)
      await noticeFor(ctx, 'erased').run()
      return seeOther(portalPaths.admin.home(lang))
    },
    'admin.erase',
  )
  onlyMethods(routes, path, true)
}

export function registerErase(routes: RouteTable): void {
  for (const lang of LANGS) {
    registerErasePage(routes, lang)
    registerSealed(routes, lang)
  }
}
