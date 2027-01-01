// The patient portal's visits and details (cr-8-T23; openapi.yaml /{plang}/portal/visits/,
// /{plang}/portal/visits/cancel/, /{plang}/portal/details/, /{plang}/portal/details/change/; P9,
// P12, P15; R72, R82, R86; BA-47, BA-65, BA-75, BA-78; DS-78, DS-87). One record at a time: the
// open one of portalBase. A booking or record id in a body that is not linked to the session's
// login (the acted-as one while acting) answers 404 (P9). No answer here holds a payment, a note
// or a staff message: the view models have no place for them and no query reads them.
import { instantAt } from '@clinic/backend/pure'
import {
  CHANGEABLE_FIELDS,
  CHANGEABLE_NAME_FIELDS,
  changeRequestForm,
  jalaliOf,
  one,
  parseId,
  portalPaths,
  toInstant,
  type ChangeRowVM,
  type CoreLang,
  type FieldError,
  type FormBody,
  type FormValues,
  type PortalChangeVM,
  type PortalFieldName,
  type PortalVisitRowVM,
  tehranDate,
} from '@clinic/shared/core'
import { audit } from '../audit.js'
import {
  changeRequestsOf,
  changeRequestStatement,
  freeFollowUpStatement,
  isLiveRecord,
  linkedBooking,
  patientById,
  portalCancelStatement,
  visitsOf,
  type PatientRow,
  type PortalVisitRow,
} from '../db/index.js'
import { eraseStateOf } from '../db/sealed.js'
import { losesLastContact, raiseStatements } from '../office/requests.js'
import { detailsVM, fieldsOf } from '../records/index.js'
import { namesAnotherRecord, portalBase } from './portal.js'
import { portalPage, portalRenderer } from './portal-kit.js'
import {
  actingAdminOf,
  actorOf,
  forbiddenIn,
  noticeFor,
  notFoundIn,
  sessionOf,
} from './portal-staff.js'
import { servicesOf } from './online.js'
import { seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'
import { getRedirect, onlyMethods } from './staff-kit.js'

/** R72: a visit can be cancelled until 2 hours before it starts. */
export const CANCEL_BEFORE = 2 * 3600
/** P15: at most this many upcoming and this many past visits. */
const VISITS_MAX = 50

const instant = (seconds: number) => toInstant(new Date(seconds * 1000))

/** A booking as the portal shows it (PortalVisitRowVM). */
export function visitRowVM(ctx: Ctx, lang: CoreLang, v: PortalVisitRow): PortalVisitRowVM {
  return {
    bookingId: v.id,
    startsAt: instant(v.starts_at),
    endsAt: instant(v.ends_at),
    doctor: {
      id: v.doctor_id,
      // Doctor 1's name is the configured one (R5); other calendars carry their own.
      name:
        (lang === 'fa' ? v.name_fa : v.name_en) ||
        (v.doctor_id === 1 ? ctx.config.doctor.name[lang] : ''),
      role: 'doctor',
      title: v.title,
    },
    reason: v.reason,
    mustChange: v.must_change === 1,
    status: v.status === 'cancelled' ? 'cancelled' : (v.visit_state ?? 'booked'),
    cancellable:
      v.status === 'booked' && v.visit_state === null && v.starts_at - ctx.now >= CANCEL_BEFORE,
  }
}

function registerVisits(routes: RouteTable, lang: CoreLang): void {
  routes.get(
    portalPaths.portal.visits(lang),
    async ({ ctx }) => {
      const base = await portalBase(ctx, sessionOf(ctx), lang)
      const [visits, services] = await Promise.all([
        base.open === null
          ? { upcoming: [], past: [] }
          : visitsOf(ctx.db, base.open.id, ctx.now, VISITS_MAX),
        servicesOf(ctx, 'portal', lang),
      ])
      return portalPage(
        200,
        portalRenderer(ctx).portal.visits({
          ...base,
          upcoming: visits.upcoming.map((v) => visitRowVM(ctx, lang, v)),
          past: visits.past.map((v) => visitRowVM(ctx, lang, v)),
          switches: services.switches,
        }),
      )
    },
    'portal.view',
  )
}

/** R72, BA-65: "cancel this visit?" without `confirm=yes`; then the guarded cancel, or `too_late`
 *  within 2 hours of the start (the page says to phone the office). */
function registerCancel(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.portal.cancel(lang)
  routes.get(path, () => Promise.resolve(seeOther(portalPaths.portal.visits(lang))), 'portal.book')
  routes.post(
    path,
    async ({ ctx, body }) => {
      const session = sessionOf(ctx)
      const login = actorOf(session)
      const id = parseId(one(body, 'booking'))
      const v = id === null ? null : await linkedBooking(ctx.db, login, id)
      if (v === null) return notFoundIn(ctx, lang)
      const page = async (status: number, problem: 'too_late' | null) =>
        portalPage(
          status,
          portalRenderer(ctx).portal.cancel({
            ...(await portalBase(ctx, session, lang)),
            visit: visitRowVM(ctx, lang, v),
            problem,
          }),
        )
      const latest = ctx.now + CANCEL_BEFORE
      if (v.starts_at < latest) return page(409, 'too_late')
      if (one(body, 'confirm') !== 'yes') return page(200, null)
      const [changed] = await ctx.db.batch([
        portalCancelStatement(ctx.db, login, v.id, ctx.now, latest),
        audit(ctx, 'booking_cancel', { patient: { booking: v.id }, afterChange: true }),
        freeFollowUpStatement(ctx.db, v.id),
      ])
      if (changed?.meta.changes !== 1) {
        // Cancelled or checked in meanwhile: no longer a booked booking (P9).
        return notFoundIn(ctx, lang)
      }
      await noticeFor(ctx, 'cancelled').run()
      return seeOther(portalPaths.portal.visits(lang))
    },
    'portal.book',
  )
  onlyMethods(routes, path, true)
}

/** A detail change's rows (R82), as written: `[{field, old, new}]`. */
function rowsOf(proposed: string): ChangeRowVM[] {
  try {
    const parsed: unknown = JSON.parse(proposed)
    return Array.isArray(parsed) ? (parsed as ChangeRowVM[]) : []
  } catch {
    return []
  }
}

/** (cr-11, Q1) Every field a change request holds; cr-11-T63 makes one list of the two. */
export const ALL_CHANGEABLE = [...CHANGEABLE_FIELDS, ...CHANGEABLE_NAME_FIELDS] as const
type ChangeableField = (typeof ALL_CHANGEABLE)[number]

/** The stored column of each field a patient may ask to change (BA-75: never the patient number,
 *  notes, language or referral). */
export const COLUMN_OF: Record<
  ChangeableField,
  keyof ReturnType<typeof fieldsOf> & keyof PatientRow
> = {
  first: 'first_name',
  last: 'last_name',
  first_en: 'first_name_en',
  last_en: 'last_name_en',
  em_first: 'em_first',
  em_last: 'em_last',
  father: 'father_name',
  nid: 'national_code',
  passport: 'passport_no',
  nationality: 'nationality',
  birth: 'birth_date',
  sex: 'sex',
  tel: 'mobile',
  landline: 'landline',
  email: 'email',
  province: 'province',
  city: 'city',
  address: 'address',
  postal: 'postal_code',
  em_name: 'em_name',
  em_rel: 'em_rel',
  em_tel: 'em_tel',
  insurer: 'insurer',
  insurance_no: 'insurance_no',
  supp: 'supp_insurer',
  supp_no: 'supp_no',
}

/** The record as the change form's fields, in the page's calendar (P16), so a form that sends only
 *  the fields it changes is read against the rest as they are. */
function formValuesOf(p: PatientRow, lang: CoreLang): Record<string, string> {
  const birth = p.birth_date
  const parts =
    birth === null
      ? null
      : lang === 'fa'
        ? jalaliOf(birth)
        : {
            year: Number(birth.slice(0, 4)),
            month: Number(birth.slice(5, 7)),
            day: Number(birth.slice(8, 10)),
          }
  return {
    first: p.first_name,
    last: p.last_name,
    first_en: p.first_name_en,
    last_en: p.last_name_en,
    // The pair only when the record has both; otherwise its one name, checked by the old rule.
    ...(p.em_first !== '' && p.em_last !== '' ? { em_first: p.em_first, em_last: p.em_last } : {}),
    father: p.father_name,
    nid: p.national_code ?? '',
    passport: p.passport_no ?? '',
    nationality: p.nationality,
    birth_year: parts === null ? '' : String(parts.year),
    birth_month: parts === null ? '' : String(parts.month),
    birth_day: parts === null ? '' : String(parts.day),
    sex: p.sex ?? '',
    tel: p.mobile ?? '',
    landline: p.landline ?? '',
    email: p.email ?? '',
    province: p.province,
    city: p.city,
    address: p.address,
    postal: p.postal_code,
    em_name: p.em_name,
    em_rel: p.em_rel,
    em_tel: p.em_tel ?? '',
    insurer: p.insurer,
    insurance_no: p.insurance_no,
    supp: p.supp_insurer,
    supp_no: p.supp_no,
  }
}

const SENT_NAMES = new Set<string>([
  ...ALL_CHANGEABLE.filter((f) => f !== 'birth'),
  // (cr-11, Q2) The parts beside each number.
  ...['tel', 'landline', 'em_tel'].flatMap((f) => [`${f}_country`, `${f}_cc`, `${f}_was`]),
  'birth_year',
  'birth_month',
  'birth_day',
])

/** The ChangeRequestForm fields sent, over the record's own values; anything else is ignored. */
function mergedBody(p: PatientRow, lang: CoreLang, body: FormBody): FormBody {
  const sent = Object.fromEntries(Object.entries(body).filter(([name]) => SENT_NAMES.has(name)))
  const record = formValuesOf(p, lang)
  // (cr-11) One of the two ways of naming the emergency contact stands: the one sent.
  if ('em_first' in sent || 'em_last' in sent) delete record.em_name
  else if ('em_name' in sent) {
    delete record.em_first
    delete record.em_last
  }
  return { ...record, ...sent }
}

const shown = (v: string | null): string => v ?? ''

/** The open record of the session, read whole, or null (no linked record). */
async function openRecord(ctx: Ctx, lang: CoreLang) {
  const base = await portalBase(ctx, sessionOf(ctx), lang)
  const p = base.open === null ? null : await patientById(ctx.db, base.open.id)
  return { base, p }
}

/** PortalDetailsVM of the open record. */
async function detailsPage(
  ctx: Ctx,
  status: number,
  base: Awaited<ReturnType<typeof portalBase>>,
  p: PatientRow,
  problem: 'other_record' | null = null,
): Promise<Response> {
  const [requests, erasure] = await Promise.all([
    changeRequestsOf(ctx.db, p.id),
    eraseStateOf(ctx.db, p.id),
  ])
  return portalPage(
    status,
    portalRenderer(ctx).portal.details({
      ...base,
      details: detailsVM(p),
      waiting:
        requests.open === null
          ? null
          : { at: instant(requests.open.created_at), rows: rowsOf(requests.open.proposed) },
      declined:
        requests.declined === null
          ? null
          : {
              at: instant(requests.declined.decided_at ?? requests.declined.created_at),
              reply: requests.declined.reply,
            },
      eraseWaiting: erasure.waiting,
      eraseDeclined:
        erasure.declined === null
          ? null
          : { at: instant(erasure.declined.at), reply: erasure.declined.reply },
      ...(problem === null ? {} : { problem }),
    }),
  )
}

/** (cr-11-T45, R103) A patient asks the office to delete the open record's information: one
 *  request to the admin, nothing deleted. Refused while acting (Q10); one open per record. */
function registerEraseRequest(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.portal.erase(lang)
  const details = portalPaths.portal.details(lang)
  getRedirect(routes, path, details)
  routes.post(
    path,
    async ({ ctx, body }) => {
      const session = sessionOf(ctx)
      if (session.actingAs !== null) return forbiddenIn(ctx, lang)
      const { base, p } = await openRecord(ctx, lang)
      // (Q11 d, bug cr-11-sit7-pen-02) The open record is gone: nothing was sent.
      if (p === null) return notFoundIn(ctx, lang)
      // Nothing is asked from a page drawn for another record than the open one (contract 1.27.10),
      // nor without the page's button, which is the confirmation.
      if (namesAnotherRecord(body, p.id)) return detailsPage(ctx, 409, base, p, 'other_record')
      if (one(body, 'sure') !== 'yes') return detailsPage(ctx, 422, base, p)
      const [made] = await ctx.db.batch([
        ...raiseStatements(
          ctx.db,
          {
            kind: 'delete',
            patient: p.id,
            otherPatient: null,
            reason: '',
            erase: true,
            onlyOne: true,
          },
          { author: actorOf(session), actingAdmin: null, at: ctx.now },
        ),
        audit(ctx, 'admin_request_raise', {
          patient: p.id,
          fields: ['delete', 'erase'],
          afterChange: true,
        }),
      ])
      if (made?.meta.changes !== 1) {
        // Deleted meanwhile (Q11 d): 404; else a like request is waiting.
        if (!(await isLiveRecord(ctx.db, p.id))) return notFoundIn(ctx, lang)
        return detailsPage(ctx, 409, base, p)
      }
      await noticeFor(ctx, 'erase_asked').run()
      return seeOther(details)
    },
    'portal.erase_request',
  )
  onlyMethods(routes, path, true)
}

function registerDetails(routes: RouteTable, lang: CoreLang): void {
  routes.get(
    portalPaths.portal.details(lang),
    async ({ ctx }) => {
      const { base, p } = await openRecord(ctx, lang)
      if (p === null) return seeOther(portalPaths.portal.home(lang))
      return detailsPage(ctx, 200, base, p)
    },
    'portal.view',
  )

  const path = portalPaths.portal.change(lang)
  const page = (
    ctx: Ctx,
    status: number,
    open: Awaited<ReturnType<typeof openRecord>>,
    form: { values: FormValues; errors: FieldError[]; problem: PortalChangeVM['form']['problem'] },
  ): Response => {
    if (open.p === null) return seeOther(portalPaths.portal.home(lang))
    return portalPage(
      status,
      portalRenderer(ctx).portal.change({
        ...open.base,
        details: detailsVM(open.p),
        form: { token: '', ...form },
      }),
    )
  }
  routes.get(
    path,
    async ({ ctx }) =>
      page(ctx, 200, await openRecord(ctx, lang), { values: {}, errors: [], problem: null }),
    'portal.change_request',
  )
  // R82, BA-75: one request holding only the fields whose value differs.
  routes.post(
    path,
    async ({ ctx, body }) => {
      const session = sessionOf(ctx)
      const open = await openRecord(ctx, lang)
      const p = open.p
      // (Q11 d, bug cr-11-sit7-pen-02) The open record is gone: nothing was sent.
      if (p === null) return notFoundIn(ctx, lang)
      // Before anything is read from the body: what was typed belongs to the other person.
      if (namesAnotherRecord(body, p.id)) {
        return page(ctx, 409, open, { values: {}, errors: [], problem: 'other_record' })
      }
      const merged = mergedBody(p, lang, body)
      const form = changeRequestForm(ctx.config, merged, lang, tehranDate(instantAt(ctx.now)))
      if (!form.ok) {
        return page(ctx, 422, open, { values: form.values, errors: form.errors, problem: null })
      }
      // The record's language and referral are not the patient's to change (BA-75).
      const asked = fieldsOf({ ...form.data, lang: '', source: null, refName: '' })
      // The emergency contact's name is compared as it was sent: the pair, or the one name.
      const paired = 'em_first' in merged || 'em_last' in merged
      const skipped = (field: ChangeableField): boolean =>
        paired ? field === 'em_name' : field === 'em_first' || field === 'em_last'
      const rows: ChangeRowVM[] = ALL_CHANGEABLE.flatMap((field) => {
        if (skipped(field)) return []
        const column = COLUMN_OF[field]
        const old = shown(p[column])
        const wanted = shown(asked[column])
        return old === wanted ? [] : [{ field: field as PortalFieldName, old, new: wanted }]
      })
      const values = form.values
      // (R60; contract 1.16.0, bug cr-8-sit8-functional-2) A record with a mobile number or an
      // email keeps at least one; `tel` is the mobile number's field.
      if (losesLastContact(p, { mobile: shown(asked.mobile), email: shown(asked.email) })) {
        return page(ctx, 422, open, {
          values,
          errors: [{ field: 'tel', code: 'required' }],
          problem: null,
        })
      }
      if ((await changeRequestsOf(ctx.db, p.id)).open !== null) {
        return page(ctx, 409, open, { values, errors: [], problem: 'already_waiting' })
      }
      if (rows.length === 0) {
        return page(ctx, 409, open, { values, errors: [], problem: 'nothing_changed' })
      }
      const [made] = await ctx.db.batch([
        changeRequestStatement(ctx.db, {
          login: actorOf(session),
          actingAdmin: actingAdminOf(session),
          patient: p.id,
          proposed: JSON.stringify(rows),
          at: ctx.now,
        }),
        audit(ctx, 'change_request', {
          patient: p.id,
          fields: rows.map((r) => r.field),
          afterChange: true,
        }),
      ])
      if (made?.meta.changes !== 1) {
        if (!(await isLiveRecord(ctx.db, p.id))) return notFoundIn(ctx, lang)
        return page(ctx, 409, open, { values, errors: [], problem: 'already_waiting' })
      }
      await noticeFor(ctx, 'change_sent').run()
      return seeOther(portalPaths.portal.details(lang))
    },
    'portal.change_request',
  )
  onlyMethods(routes, path, true)
}

export function registerPortalPages(routes: RouteTable, lang: CoreLang): void {
  registerVisits(routes, lang)
  registerCancel(routes, lang)
  registerDetails(routes, lang)
  registerEraseRequest(routes, lang)
}
