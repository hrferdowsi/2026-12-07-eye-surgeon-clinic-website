// Doctors and their weekly hours (cr-8-T17; openapi.yaml /{plang}/staff/doctors/,
// /{plang}/staff/doctors/{did}/hours/; R68, BA-60; D39). Doctor 1's hours are the configured
// office hours (R20a), shown read-only; the path's `did` is 2 or more, so they are never written
// here. Replacing a doctor's hours keeps every booking already made (the day list marks those now
// outside the hours).
import {
  hoursForm,
  portalPaths,
  type CoreLang,
  type FieldError,
  type FormValues,
} from '@clinic/shared/core'
import { audit } from '../audit.js'
import { replaceHoursStatements } from '../db/index.js'
import { allCalendars, calendarOf, doctorRef } from '../diary/index.js'
import { actorOf, forbiddenIn, LANGS, noticeFor, notFoundIn, sessionOf } from './portal-staff.js'
import { portalChrome, portalPage, portalRenderer } from './portal-kit.js'
import { seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'
import { getRedirect, idOf, onlyMethods } from './staff-kit.js'

async function page(
  ctx: Ctx,
  lang: CoreLang,
  status: number,
  form: { values: FormValues; errors: FieldError[] } = { values: {}, errors: [] },
): Promise<Response> {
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
  return portalPage(
    status,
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
      form: { token: '', values: form.values, errors: form.errors, problem: null },
    }),
  )
}

function register(routes: RouteTable, lang: CoreLang): void {
  const list = portalPaths.staff.doctors(lang)
  routes.get(list, ({ ctx }) => page(ctx, lang, 200), 'calendar.view')

  const hours = portalPaths.staff.hours(lang, 2).replace('/2/', '/:did/')
  getRedirect(routes, hours, list)
  routes.post(
    hours,
    async ({ ctx, params, body }) => {
      // `did` is 2 or more (openapi): doctor 1's hours are the configuration's.
      const did = idOf(params.did)
      const cal = did === null || did < 2 ? null : await calendarOf(ctx.db, ctx.config, did)
      if (cal === null) return notFoundIn(ctx, lang)
      const session = sessionOf(ctx)
      if (session.role === 'doctor' && cal.doctor.login_id !== actorOf(session)) {
        return forbiddenIn(ctx, lang)
      }
      const form = hoursForm(body)
      if (!form.ok) {
        // (1.14.0, bug cr-8-sit5-accessibility-1) `doctor` names the form that was sent, so
        // only that doctor's form is opened and refilled.
        const values = { ...form.values, doctor: String(cal.doctorId) }
        return page(ctx, lang, 422, { values, errors: form.errors })
      }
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
      return seeOther(list)
    },
    'calendar.hours',
  )
  onlyMethods(routes, hours, true)
}

export function registerDoctors(routes: RouteTable): void {
  for (const lang of LANGS) register(routes, lang)
}
