// Booking in the portal (cr-8-T24; R67, R72, R91; BA-59, BA-65; openapi.yaml
// /{plang}/portal/book/, /portal/book/confirm/, /portal/book/done/; P9, P12, P14; DS-66, DS-72).
// Step 1 asks who (the login's linked records), the reason and the operation question, never a
// name or a phone; step 2 shows the routed doctor's free times and, for two or more people, the
// nearest adjacent times of that doctor; the confirm books one visit per person, all or none,
// audited per person; the done page shows them once.
import {
  one,
  portalBookForm,
  portalPaths,
  toInstant,
  type CoreLang,
  type FieldError,
  type FormBody,
  type FormValues,
  type PersonRef,
  type PortalBookProblem,
  type PortalBookVM,
  type Reason,
  type SiteConfig,
  type Whom,
} from '@clinic/shared/core'
import { audit } from '../audit.js'
import type { PortalSession } from '../auth/sessions.js'
import {
  bookingByToken,
  doctors,
  hasBookedVisit,
  latestPortalBookings,
  patientsOfLogin,
  type PatientRow,
} from '../db/index.js'
import {
  adjacentRuns,
  doctorRef,
  portalBook,
  portalDays,
  routedCalendar,
  weeksOf,
  type DoctorCal,
} from '../diary/index.js'
import { limitWindows, takeAttempt } from '../limits.js'
import { freshToken } from './booking.js'
import { errorFields } from './log.js'
import { servicesForRepeat, servicesOf, type Services } from './online.js'
import { portalPage, portalRenderer } from './portal-kit.js'
import { actorOf, LANGS, noticeFor, notFoundIn, sessionOf } from './portal-staff.js'
import { portalBase } from './portal.js'
import { seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'
import { onlyMethods } from './staff-kit.js'

const instant = (s: number) => toInstant(new Date(s * 1000))

/** (cr-11-T46, R20d) The step's form with whom to see. With the optometrist the reason is not asked:
 *  whatever was sent, it is `routine`. A body with no `whom` comes from the page before cr-11-T56,
 *  where the reason `routine` was how the optometrist was chosen.
 *  `routineWithDoctor`: the surgeon was chosen beside the routine reason, which is not booked. */
function readStep(config: SiteConfig, body: FormBody, step: 'who' | 'time') {
  const old = body.whom === undefined && one(body, 'reason') === 'routine'
  const whom: Whom = one(body, 'whom') === 'optometrist' || old ? 'optometrist' : 'doctor'
  const form = portalBookForm(
    config,
    whom === 'optometrist' ? { ...body, reason: 'routine' } : body,
    step,
  )
  const values: FormValues = { ...form.values, whom }
  return { form, values, routineWithDoctor: whom === 'doctor' && one(body, 'reason') === 'routine' }
}

/** (Bug cr-8-sit9-functional-3) A time left at "Choose" is `slot` `required`, not `invalid`:
 *  `invalid` is kept for a value that is not a grid time (and, after the field rules, for two
 *  people at one time). */
export function slotErrors(
  errors: readonly FieldError[],
  slot: string | readonly string[] | undefined,
): FieldError[] {
  const sent = typeof slot === 'string' ? [slot] : (slot ?? [])
  const unchosen = sent.some((s) => s === '')
  return errors.map((e) =>
    e.field === 'slot' && e.code === 'invalid' && unchosen
      ? { field: 'slot', code: 'required' }
      : e,
  )
}

interface StepInput {
  step: PortalBookVM['step']
  values: FormValues
  errors?: FieldError[]
  problem?: PortalBookProblem | null
  cal?: DoctorCal | null
  count?: number
  limited?: PersonRef | null
}

async function bookPage(
  ctx: Ctx,
  session: PortalSession,
  lang: CoreLang,
  status: number,
  s: StepInput,
  services?: Services,
): Promise<Response> {
  const { switches, unknown } = services ?? (await servicesOf(ctx, 'portal', lang))
  const open = switches.booking === 'on'
  // (cr-11, Q20) While off there are no times and no form.
  const cal = open ? (s.cal ?? null) : null
  const [base, callRequests, days, hasBooked] = await Promise.all([
    portalBase(ctx, session, lang),
    // (1.27.12, R20d) Whether a call can be asked for: the portal has no such row of its own.
    servicesOf(ctx, 'public', lang),
    cal === null || s.step === 'who'
      ? Promise.resolve([])
      : portalDays(ctx.db, ctx.config, ctx.now, cal),
    switches.booking === 'on'
      ? Promise.resolve(false)
      : hasBookedVisit(ctx.db, actorOf(session), ctx.now).catch((err: unknown) => {
          // (bug cr-11-sit4-functional-2-05) Said when the visits can be read; the 503 stays.
          if (!unknown) throw err
          ctx.log.error(errorFields(err), 'visits.unreadable')
          return false
        }),
  ])
  const vm: PortalBookVM = {
    ...base,
    whom: s.values.whom === 'optometrist' ? 'optometrist' : 'doctor',
    switches: { ...switches, call: callRequests.switches.call },
    hasBooked,
    step: s.step,
    form: {
      token: freshToken(),
      values: s.values,
      errors: s.errors ?? [],
      problem: s.problem ?? null,
    },
    doctor: cal === null ? null : doctorRef(ctx.config, cal.doctor, lang),
    weeks: weeksOf(days),
    pairs: cal !== null && (s.count ?? 1) >= 2 ? adjacentRuns(days, cal, s.count ?? 2) : [],
    limited: s.limited ?? null,
  }
  return portalPage(unknown ? 503 : status, portalRenderer(ctx).portal.book(vm))
}

/** The people asked for, in the form's order, among the login's linked records; null when any is
 *  not linked or archived (P9: 404). */
async function peopleOf(
  ctx: Ctx,
  session: PortalSession,
  who: readonly number[],
): Promise<PatientRow[] | null> {
  const linked = await patientsOfLogin(ctx.db, actorOf(session))
  const people = who.map((id) => linked.find((p) => p.id === id))
  return people.every((p) => p !== undefined) ? people : null
}

const personRef = (p: PatientRow): PersonRef => ({
  id: p.id,
  number: p.number,
  first: p.first_name,
  last: p.last_name,
})

function register(routes: RouteTable, lang: CoreLang): void {
  const path = portalPaths.portal.book(lang)

  // Step 1: the open record ticked.
  routes.get(
    path,
    async ({ ctx }) => {
      const session = sessionOf(ctx)
      const base = await portalBase(ctx, session, lang)
      const values: FormValues = base.open === null ? {} : { who: [String(base.open.id)] }
      return bookPage(ctx, session, lang, 200, { step: 'who', values })
    },
    'portal.book',
  )

  // Step 1 sent: step 2, the routed doctor's times (R91), pairs for two or more (BA-59).
  routes.post(
    path,
    async ({ ctx, body }) => {
      const session = sessionOf(ctx)
      const { form, values, routineWithDoctor } = readStep(ctx.config, body, 'who')
      // (cr-11, Q20) Off: the page without a form, whatever was sent.
      const services = await servicesOf(ctx, 'portal', lang)
      if (services.switches.booking !== 'on') {
        const off: StepInput = { step: 'who', values }
        return bookPage(ctx, session, lang, 200, off, services)
      }
      if (!form.ok || routineWithDoctor) {
        const errors: FieldError[] = form.ok ? [{ field: 'reason', code: 'invalid' }] : form.errors
        return bookPage(ctx, session, lang, 422, { step: 'who', values, errors })
      }
      const d = form.data
      if ((await peopleOf(ctx, session, d.who)) === null) return notFoundIn(ctx, lang)
      const cal = await routedCalendar(ctx.db, ctx.config, d.reason, ctx.now)
      if (cal === null) {
        return bookPage(ctx, session, lang, 409, {
          step: 'who',
          values,
          problem: 'routine_by_phone',
        })
      }
      const days = await portalDays(ctx.db, ctx.config, ctx.now, cal)
      if (!days.some((day) => day.slots.some((t) => t.state === 'free'))) {
        return bookPage(ctx, session, lang, 409, {
          step: 'who',
          values,
          problem: 'no_times',
        })
      }
      return bookPage(ctx, session, lang, 200, {
        step: 'time',
        values,
        cal,
        count: d.who.length,
      })
    },
    'portal.book',
  )
  onlyMethods(routes, path, true)

  // The confirm (R67): one visit per person, all or none.
  const confirm = portalPaths.portal.bookConfirm(lang)
  routes.get(confirm, () => Promise.resolve(seeOther(path)), 'portal.book')
  routes.post(
    confirm,
    async ({ ctx, body }) => {
      const session = sessionOf(ctx)
      const { form, values, routineWithDoctor } = readStep(ctx.config, body, 'time')
      const count = values.who?.length ?? 1
      const reason = (form.ok ? form.data.reason : values.reason) as Reason | undefined
      // The surgeon beside the routine reason: the page again shows the surgeon's times.
      const routed: Reason | undefined = routineWithDoctor ? 'other' : reason
      const cal =
        routed === undefined ? null : await routedCalendar(ctx.db, ctx.config, routed, ctx.now)
      // (cr-11, Q20) Read first: without the list nothing is booked. A token already accepted is
      // answered as while booking is on.
      const read = await servicesOf(ctx, 'portal', lang)
      const token = form.ok ? form.data.token : null
      const repeat = await servicesForRepeat(ctx, read, 'booking', token, bookingByToken)
      const services = repeat ?? read
      const again = (status: number, s: Omit<StepInput, 'step' | 'values' | 'cal' | 'count'>) =>
        bookPage(
          ctx,
          session,
          lang,
          status,
          {
            step: 'time',
            values,
            cal,
            count,
            ...s,
          },
          repeat ?? undefined,
        )
      if (services.unknown) return again(503, {})
      // (1.14.0, bug cr-8-sit5-pen-01; R72 with R26, rule 14) The per-client limit of /booking/,
      // one attempt per confirm, before the field rules.
      const window = limitWindows(ctx.config).booking
      if (!(await takeAttempt(ctx.db, ctx.now, 'booking', await ctx.client(), window))) {
        return again(429, { problem: 'failed' })
      }
      // (cr-11, Q20) Off, before the field rules.
      if (services.switches.booking === 'off') return again(409, { problem: 'switched_off' })
      const who = form.ok ? form.data.who : []
      const people = form.ok ? await peopleOf(ctx, session, who) : []
      if (people === null) return notFoundIn(ctx, lang)
      if (!form.ok) return again(422, { errors: slotErrors(form.errors, values.slot) })
      const d = form.data
      // Two people at one time.
      if (new Set(d.slots).size !== d.slots.length) {
        return again(422, { errors: [{ field: 'slot', code: 'invalid' }] })
      }
      if (routineWithDoctor) return again(409, { problem: 'routine' })
      if (cal === null) {
        // (R25b) A sent form is known again also when nobody takes this reason any more.
        const sent = d.token !== null && (await bookingByToken(ctx.db, d.token)) !== null
        return again(409, { problem: sent ? 'token_reused' : 'routine_by_phone' })
      }
      const result = await portalBook(ctx.db, ctx.config, ctx.now, {
        login: actorOf(session),
        people,
        slots: d.slots,
        reason: d.reason,
        surgeryHint: d.surgeryHint,
        token: d.token,
        lang,
        cal,
        // P14: one line per person, written with the visits or not at all.
        after: (n) =>
          people.map((p, i) =>
            audit(ctx, 'booking_create', {
              patient: p.id,
              ...(i === 0 ? { afterRows: n } : { afterChange: true }),
            }),
          ),
      })
      switch (result.kind) {
        case 'booked':
          await noticeFor(ctx, 'booked').run()
          return seeOther(portalPaths.portal.bookDone(lang))
        case 'taken':
          return again(409, { problem: 'taken' })
        case 'switched_off':
          return again(409, { problem: 'switched_off' })
        case 'token_reused':
          return again(409, { problem: 'token_reused' })
        // (1.14.0, R26a) The daily web-booking ceiling.
        case 'paused':
          return again(429, { problem: 'failed' })
        case 'phone_limit': {
          const p = people.find((x) => x.id === result.patientId)
          return again(409, {
            problem: 'phone_limit',
            limited: p === undefined ? null : personRef(p),
          })
        }
      }
    },
    'portal.book',
  )
  onlyMethods(routes, confirm, true)

  // The confirmation, once (P12): without the notice, the visits page.
  const done = portalPaths.portal.bookDone(lang)
  routes.get(
    done,
    async ({ ctx }) => {
      const session = sessionOf(ctx)
      const base = await portalBase(ctx, session, lang)
      if (base.chrome.notice !== 'booked') return seeOther(portalPaths.portal.visits(lang))
      const [rows, list] = await Promise.all([
        latestPortalBookings(ctx.db, actorOf(session)),
        doctors(ctx.db),
      ])
      const byId = new Map(list.map((d) => [d.id, d]))
      return portalPage(
        200,
        portalRenderer(ctx).portal.bookDone({
          ...base,
          visits: rows.flatMap((r) => {
            const d = byId.get(r.doctor_id)
            if (d === undefined) return []
            return [
              {
                person: {
                  id: r.patient_id,
                  number: r.number,
                  first: r.first_name,
                  last: r.last_name,
                },
                startsAt: instant(r.starts_at),
                endsAt: instant(r.ends_at),
                doctor: doctorRef(ctx.config, d, lang),
                reference: r.reference,
                mustChange: r.must_change === 1,
              },
            ]
          }),
        }),
      )
    },
    'portal.view',
  )
  onlyMethods(routes, done, false)
}

export function registerPortalBook(routes: RouteTable): void {
  for (const lang of LANGS) register(routes, lang)
}
