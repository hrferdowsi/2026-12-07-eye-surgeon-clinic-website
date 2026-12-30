// Doctors and their weekly hours (cr-8-T17; openapi.yaml /{plang}/staff/doctors/,
// /{plang}/staff/doctors/{did}/hours/; R68, BA-60; D39). Doctor 1's hours are the configured
// office hours (R20a), shown read-only; the path's `did` is 2 or more, so they are never written
// here. Replacing a doctor's hours keeps every booking already made (the day list marks those now
// outside the hours). (cr-11-T144; Q21, BA-157) The hours have their own page, and a refused form
// comes back on it.
import {
  hoursForm,
  portalPaths,
  type CoreLang,
  type FieldError,
  type FormValues,
} from '@clinic/shared/core'
import { audit } from '../audit.js'
import { replaceHoursStatements } from '../db/index.js'
import { allCalendars, calendarOf, doctorRef, type DoctorCal } from '../diary/index.js'
import { actorOf, forbiddenIn, LANGS, noticeFor, notFoundIn, sessionOf } from './portal-staff.js'
import { portalChrome, portalPage, portalRenderer } from './portal-kit.js'
import { seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'
import { idOf, onlyMethods } from './staff-kit.js'

async function page(ctx: Ctx, lang: CoreLang): Promise<Response> {
  const [chrome, cals] = await Promise.all([
    portalChrome(ctx, sessionOf(ctx), lang),
    allCalendars(ctx.db, ctx.config),
  ])
  const session = sessionOf(ctx)
  // (cr-11-T108, R68a) The row a doctor may edit: their own, never doctor 1.
  const own =
    session.role === 'doctor'
      ? cals.find((c) => c.doctorId !== 1 && c.doctor.login_id === actorOf(session))
      : undefined
  // (1.27.11) With the notice of a saving: whose hours.
  const saved =
    chrome.notice === 'hours_saved' ? await savedCalendar(ctx, actorOf(session), cals) : undefined
  return portalPage(
    200,
    portalRenderer(ctx).staffPortal.doctors({
      chrome,
      doctors: cals.map((c) => ({
        doctor: doctorRef(ctx.config, c.doctor, lang),
        active: c.doctor.active === 1,
        // (cr-8-T29-regression-1, BA-60) Every doctor with weekly hours, not only doctor 1.
        configured: c.doctorId === 1 || c.hours.spans.length > 0,
        hours: c.hours.spans.map((s) => ({ day: s.day, opens: s.opens, closes: s.closes })),
        slotMinutes: c.hours.slotMinutes,
      })),
      ownId: own?.doctorId ?? null,
      saved: saved === undefined ? null : doctorRef(ctx.config, saved.doctor, lang),
      form: { token: '', values: {}, errors: [], problem: null },
    }),
  )
}

/** (1.27.11, change request c10-frontend-developer-3-hours-saved) The calendar whose weekly hours
 *  this login saved last: the notice holds no doctor, the history line written with it does
 *  (index audit_actor, newest first). */
async function savedCalendar(
  ctx: Ctx,
  actor: number,
  cals: readonly DoctorCal[],
): Promise<DoctorCal | undefined> {
  const line = await ctx.db
    .prepare(
      `SELECT fields FROM audit WHERE actor = ?1 AND action = 'hours_set'
       ORDER BY at DESC, id DESC LIMIT 1`,
    )
    .bind(actor)
    .first<{ fields: string }>()
  const id = /(?:^|,)doctor=(\d+)(?:,|$)/.exec(line?.fields ?? '')?.[1]
  return cals.find((c) => String(c.doctorId) === id)
}

/** The calendar whose hours the session may edit, or the answer: 404 for doctor 1 (its hours are
 *  the configuration's) and for an unknown doctor, 403 for a doctor and another's. */
async function editable(
  ctx: Ctx,
  lang: CoreLang,
  text: string | undefined,
): Promise<DoctorCal | Response> {
  const did = idOf(text)
  const cal = did === null || did < 2 ? null : await calendarOf(ctx.db, ctx.config, did)
  if (cal === null) return notFoundIn(ctx, lang)
  const session = sessionOf(ctx)
  if (session.role === 'doctor' && cal.doctor.login_id !== actorOf(session)) {
    return forbiddenIn(ctx, lang)
  }
  return cal
}

/** (cr-11-T144) StaffHoursVM: the stored hours exactly as stored, and what a refused form sent. */
async function hoursPage(
  ctx: Ctx,
  lang: CoreLang,
  status: number,
  cal: DoctorCal,
  values: FormValues = {},
  errors: FieldError[] = [],
): Promise<Response> {
  const session = sessionOf(ctx)
  return portalPage(
    status,
    ctx.renderer.staff.hours({
      chrome: await portalChrome(ctx, session, lang),
      doctor: doctorRef(ctx.config, cal.doctor, lang),
      own: session.role === 'doctor',
      hours: cal.hours.spans.map((s) => ({ day: s.day, opens: s.opens, closes: s.closes })),
      slotMinutes: cal.hours.slotMinutes,
      form: { token: '', values, errors, problem: null },
    }),
  )
}

function register(routes: RouteTable, lang: CoreLang): void {
  const list = portalPaths.staff.doctors(lang)
  routes.get(list, ({ ctx }) => page(ctx, lang), 'calendar.view')

  const hours = portalPaths.staff.hours(lang, 2).replace('/2/', '/:did/')
  routes.get(
    hours,
    async ({ ctx, params }) => {
      const cal = await editable(ctx, lang, params.did)
      return cal instanceof Response ? cal : hoursPage(ctx, lang, 200, cal)
    },
    'calendar.hours',
  )
  routes.post(
    hours,
    async ({ ctx, params, body }) => {
      const cal = await editable(ctx, lang, params.did)
      if (cal instanceof Response) return cal
      const form = hoursForm(body)
      if (!form.ok) return hoursPage(ctx, lang, 422, cal, form.values, form.errors)
      await ctx.db.batch([
        ...replaceHoursStatements(ctx.db, cal.doctorId, form.data.hours, form.data.slotMinutes),
        noticeFor(ctx, 'hours_saved'),
        // (cr-8-sit3-pen-01, P14) Field names only.
        audit(ctx, 'hours_set', {
          fields: ['hours', 'slot_minutes'],
          about: [
            `doctor=${String(cal.doctorId)}`,
            ...form.data.hours.map((h) => `${h.day}=${h.opens}-${h.closes}`),
            `slot_minutes=${String(form.data.slotMinutes)}`,
          ],
        }),
      ])
      // (1.26.0) A doctor goes back to their working days, the desk to the doctors.
      return seeOther(sessionOf(ctx).role === 'doctor' ? portalPaths.staff.days(lang) : list)
    },
    'calendar.hours',
  )
  onlyMethods(routes, hours, true)
}

export function registerDoctors(routes: RouteTable): void {
  for (const lang of LANGS) register(routes, lang)
}
