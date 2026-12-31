// The surgical pathway section, the next step and the follow-ups due list (cr-8-T32; R93 to R95;
// BA-84 to BA-86; openapi.yaml /{plang}/staff/patients/{pid}/path/, .../path/next-step/,
// /{plang}/staff/follow-ups/; P9, P13, P14, P15). The guard has checked the session, Origin, CSRF
// and the route's action (`pathway.set`: admin and doctor; the assistant gets 403 and sees the
// section). Every change is one batch with its audit line (`pathway_set`).
import { instantAt, windowAt } from '@clinic/backend/pure'
import {
  cleanText,
  lengthOf,
  normaliseDigits,
  one,
  PATHWAY_STAGES,
  portalPaths,
  readDate,
  type CoreLang,
  type FieldError,
  type FollowUpVM,
  type FormBody,
  type RecordSection,
  type StaffFollowUpsVM,
  type TehranDate,
} from '@clinic/shared/core'
import { allows } from '../access.js'
import { audit } from '../audit.js'
import type { D1PreparedStatement } from '../bindings.js'
import {
  doctors,
  loginsByIds,
  mustHold,
  patientsByIds,
  wasNotHeld,
  type PatientRow,
} from '../db/index.js'
import { doctorRef } from '../diary/index.js'
import {
  followUpsDue,
  intervalOf,
  followUpsOf,
  nextStepStatements,
  pathwayEvents,
  pathwayStatements,
  type FollowUpRow,
  type PathwayWriter,
} from '../diary/pathway.js'
import { rowVM } from '../records/index.js'
import { authorOf } from './admin.js'
import { isLive, recordOf, recordPage } from './patients.js'
import { portalChrome, portalPage, portalRenderer } from './portal-kit.js'
import { actingAdminOf, actorOf, LANGS, noticeFor, notFoundIn, sessionOf } from './portal-staff.js'
import { seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'
import { onlyMethods } from './staff-kit.js'

/** BA-85: the list holds what is due within this many days (and what is overdue). */
const DUE_WITHIN_DAYS = 14
const PROCEDURE_MAX = 120
const NOTE_MAX = 300

/** A Tehran date `days` later (pure date arithmetic, no time zone involved). */
export function addDays(date: TehranDate, days: number): TehranDate {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

const writerOf = (ctx: Ctx): PathwayWriter => {
  const s = sessionOf(ctx)
  return { at: ctx.now, author: actorOf(s), actingAdmin: actingAdminOf(s) }
}

const followUpVM = (f: FollowUpRow): FollowUpVM => ({
  id: f.id,
  kind: f.kind,
  dueOn: f.due_on,
  note: f.note,
  booking:
    f.booking_id === null || f.starts_at === null
      ? null
      : { id: f.booking_id, startsAt: instantAt(f.starts_at) },
  interval: intervalOf(f.operated_on, f.due_on),
  operatedOn: f.operated_on,
})

const DATE_FIELDS = ['year', 'month', 'day'] as const
/** The highest value a box may hold (any calendar): month 12, day 31. */
const BOX_MAX = { year: 9999, month: 12, day: 31 } as const

/** Field errors of the three date fields. (1.18.0, bug cr-8-sit10-accessibility-3) All empty: no
 *  date, no error (the caller decides whether one is needed). Some empty: each empty box is
 *  `required` ("write the whole date"), and a filled box that is not a number in its range is
 *  `invalid`. All filled: `invalid` only for a date that does not exist. */
function dateRead(
  body: FormBody,
  lang: CoreLang,
): { date: TehranDate | null; errors: FieldError[] } {
  const fields = { year: one(body, 'year'), month: one(body, 'month'), day: one(body, 'day') }
  const read = readDate(fields, lang)
  if (read.ok) return { date: read.date, errors: [] }
  if (read.empty) return { date: null, errors: [] }
  const errors: FieldError[] = []
  for (const field of DATE_FIELDS) {
    const v = normaliseDigits(fields[field]).replace(/\s/g, '')
    if (v === '') errors.push({ field, code: 'required' })
    else if (!/^\d{1,4}$/.test(v) || Number(v) < 1 || Number(v) > BOX_MAX[field]) {
      errors.push({ field, code: 'invalid' })
    }
  }
  return { date: null, errors: errors.length > 0 ? errors : [{ field: 'day', code: 'invalid' }] }
}

async function pathBody(
  ctx: Ctx,
  lang: CoreLang,
  p: PatientRow,
  form: { values?: Record<string, string>; errors?: FieldError[] } = {},
): Promise<RecordSection> {
  const [events, followUps] = await Promise.all([
    pathwayEvents(ctx.db, p.id),
    followUpsOf(ctx.db, p.id),
  ])
  const ids = new Set<number>()
  for (const e of events) {
    ids.add(e.author)
    if (e.acting_admin !== null) ids.add(e.acting_admin)
  }
  const people = new Map(
    (ids.size === 0 ? [] : await loginsByIds(ctx.db, [...ids])).map((r) => [r.id, r]),
  )
  return {
    section: 'path',
    events: events.map((e) => ({
      stage: e.stage,
      at: instantAt(e.at),
      by: authorOf(people, lang, e.author, e.acting_admin),
      surgeryDate: e.surgery_date,
      place: e.place_key,
      procedure: e.procedure,
    })),
    followUps: followUps.map(followUpVM),
    hospitals: ctx.config.portal.hospitals.map((h) => h.key),
    canSet: allows(sessionOf(ctx).role, 'pathway.set'),
    form: { token: '', values: form.values ?? {}, errors: form.errors ?? [], problem: null },
  }
}

function registerPath(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.staff.section(lang, 0, 'path').replace('/0/', '/:pid/')
  routes.get(
    path,
    async ({ ctx, params }) => {
      const p = await recordOf(ctx, params.pid)
      if (p === null) return notFoundIn(ctx, lang)
      if (p.merged_into !== null) {
        return seeOther(portalPaths.staff.section(lang, p.merged_into, 'path'))
      }
      return recordPage(ctx, lang, p, await pathBody(ctx, lang, p))
    },
    'patients.open',
  )

  // R93, BA-84: a dated stage change; `surgery_booked` needs a date and a configured place,
  // `operated` a date (R94: then the follow-ups are proposed).
  routes.post(
    path,
    async ({ ctx, params, body }) => {
      const p = await recordOf(ctx, params.pid)
      if (!isLive(p) || p.archived_at !== null) return notFoundIn(ctx, lang)
      const stageText = one(body, 'stage')
      const stage = PATHWAY_STAGES.find((s) => s === stageText)
      const { date, errors } = dateRead(body, lang)
      const placeText = one(body, 'place')
      const places = ctx.config.portal.hospitals.map((h) => h.key)
      const procedure = cleanText(one(body, 'procedure'))
      if (stage === undefined) errors.push({ field: 'stage', code: 'required' })
      const needsDate = stage === 'surgery_booked' || stage === 'operated'
      if (needsDate && date === null && errors.length === 0) {
        errors.push({ field: 'day', code: 'required' })
      }
      // R93: `surgery_booked` needs a place; (1.18.0, bug cr-8-sit10-mobile-1) `operated` keeps
      // the place and operation when they are sent.
      const withPlace = stage === 'surgery_booked' || stage === 'operated'
      let place: string | null = null
      if (withPlace) {
        if (placeText === '') {
          if (stage === 'surgery_booked') errors.push({ field: 'place', code: 'required' })
        } else if (placeText !== 'other' && !places.includes(placeText)) {
          errors.push({ field: 'place', code: 'invalid' })
        } else place = placeText
      }
      if (lengthOf(procedure) > PROCEDURE_MAX) {
        errors.push({ field: 'procedure', code: 'too_long' })
      }
      if (stage === undefined || errors.length > 0) {
        const values = {
          stage: stageText,
          year: one(body, 'year'),
          month: one(body, 'month'),
          day: one(body, 'day'),
          place: placeText,
          procedure,
        }
        return recordPage(ctx, lang, p, await pathBody(ctx, lang, p, { values, errors }), 422)
      }
      return written(ctx, lang, p.id, [
        ...pathwayStatements(
          ctx.db,
          p.id,
          {
            stage,
            date: needsDate ? date : null,
            place,
            procedure: withPlace ? procedure : '',
          },
          writerOf(ctx),
          ctx.config.portal.follow_up_days,
        ),
        audit(ctx, 'pathway_set', { patient: p.id, fields: ['stage'] }),
        noticeFor(ctx, 'saved'),
      ])
    },
    'pathway.set',
  )
  onlyMethods(routes, path, true)

  // R95: the doctor's next check-up date with an optional line, or clearing it.
  const next = portalPaths.staff.nextStep(lang, 0).replace('/0/', '/:pid/')
  routes.get(
    next,
    async ({ ctx, params }) => {
      const p = await recordOf(ctx, params.pid)
      return p === null
        ? notFoundIn(ctx, lang)
        : seeOther(portalPaths.staff.section(lang, p.merged_into ?? p.id, 'path'))
    },
    'patients.open',
  )
  routes.post(
    next,
    async ({ ctx, params, body }) => {
      const p = await recordOf(ctx, params.pid)
      if (!isLive(p) || p.archived_at !== null) return notFoundIn(ctx, lang)
      const op = one(body, 'op')
      const note = cleanText(one(body, 'note'))
      let set: { dueOn: TehranDate; note: string } | null = null
      if (op === 'set') {
        const { date, errors } = dateRead(body, lang)
        if (date === null && errors.length === 0) errors.push({ field: 'day', code: 'required' })
        if (lengthOf(note) > NOTE_MAX) errors.push({ field: 'note', code: 'too_long' })
        if (date === null || errors.length > 0) {
          const values = {
            op,
            year: one(body, 'year'),
            month: one(body, 'month'),
            day: one(body, 'day'),
            note,
          }
          return recordPage(ctx, lang, p, await pathBody(ctx, lang, p, { values, errors }), 422)
        }
        set = { dueOn: date, note }
      } else if (op !== 'clear') {
        const body422 = await pathBody(ctx, lang, p, {
          errors: [{ field: 'op', code: 'required' }],
        })
        return recordPage(ctx, lang, p, body422, 422)
      }
      return written(ctx, lang, p.id, [
        ...nextStepStatements(ctx.db, p.id, set, writerOf(ctx)),
        audit(ctx, 'pathway_set', { patient: p.id, fields: ['next_step'] }),
        noticeFor(ctx, 'saved'),
      ])
    },
    'pathway.set',
  )
  onlyMethods(routes, next, true)
}

/** (Q11 d, bug cr-11-arch-1) The writes of a record's pathway and their answer. The record is
 *  tested inside the batch: one deleted, merged or archived meanwhile keeps nothing of it, no
 *  history line and no notice either, and is 404. */
async function written(
  ctx: Ctx,
  lang: CoreLang,
  patient: number,
  statements: D1PreparedStatement[],
): Promise<Response> {
  const live = mustHold(
    ctx.db,
    `EXISTS (SELECT 1 FROM patient WHERE id = ?1 AND merged_into IS NULL AND deleted_at IS NULL
       AND archived_at IS NULL)`,
    patient,
  )
  try {
    await ctx.db.batch([live, ...statements])
  } catch (err) {
    if (wasNotHeld(err)) return notFoundIn(ctx, lang)
    throw err
  }
  return seeOther(portalPaths.staff.section(lang, patient, 'path'))
}

/** R94, BA-85: follow-ups due in the next 14 days and overdue, with the phone and the booking. */
function registerFollowUps(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.staff.followUps(lang)
  routes.get(
    path,
    async ({ ctx }) => {
      const today = windowAt(ctx.config, ctx.now).today
      const rows = await followUpsDue(ctx.db, today, addDays(today, DUE_WITHIN_DAYS))
      const [chrome, patients, cals] = await Promise.all([
        portalChrome(ctx, sessionOf(ctx), lang),
        patientsByIds(ctx.db, [...new Set(rows.map((r) => r.patient_id))]),
        doctors(ctx.db),
      ])
      const patientOf = new Map(patients.map((p) => [p.id, rowVM(p)]))
      const doctorOf = new Map(cals.map((d) => [d.id, doctorRef(ctx.config, d, lang)]))
      const surgeon = doctorOf.get(1)
      const items: StaffFollowUpsVM['items'] = rows.flatMap((f) => {
        const patient = patientOf.get(f.patient_id)
        // The booking's doctor; before a booking, the surgeon's calendar (doctor 1).
        const doctor = doctorOf.get(f.doctor_id ?? 1) ?? surgeon
        return patient === undefined || doctor === undefined
          ? []
          : [{ ...followUpVM(f), patient, doctor }]
      })
      return portalPage(200, portalRenderer(ctx).staffPortal.followUps({ chrome, today, items }))
    },
    'calendar.view',
  )
  onlyMethods(routes, path, false)
}

export function registerPathway(routes: RouteTable): void {
  for (const lang of LANGS) {
    registerPath(routes, lang)
    registerFollowUps(routes, lang)
  }
}
