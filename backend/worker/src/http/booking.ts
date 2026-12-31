// /booking/, the ticket and the calendar file (openapi.yaml booking paths; rule 16; R20, R22,
// R22a, R25, R26, R26a, R13; D4, D5; ported from backend/src/http/booking.ts). Each refusal
// answers the page again with what was sent. (cr-8-T17; openapi "(cr-8) Changes to paths that
// already exist"; R71, R91, R92) The page books doctor 1 (`calendar=main`); `/booking/routine/`
// books the doctor `portal.routing.routine` names. `reason=routine` on the main page is refused
// at step 4 (422 `routine`); with no routine doctor or no free time the routine page shows the
// office number and its POST answers 409 `routine_by_phone`. `patient_no` is a hint only: it is
// stored and never looked up, so no answer differs by whether the number exists.
import {
  ALL_LANGS,
  CORE_LANGS,
  bookingCr8Fields,
  bookingForm,
  paths,
  portalPaths,
  tehranDate,
  trapFilled,
  type BookingCr8Data,
  type BookingData,
  type BookingPageVM,
  type BookingProblem,
  type FieldError,
  type FormBody,
  type FormState,
  type FormValues,
  type Lang,
  type SiteConfig,
  type SlotVM,
  type SwitchesVM,
} from '@clinic/shared/core'
import { instantAt } from '@clinic/backend/pure'
import type { D1Database } from '../bindings.js'
import { sameText } from '../auth/sessions.js'
import { randomBytes, toBase64Url } from '../bytes.js'
import {
  bookingByToken,
  bookingByViewKey,
  bookingMustChange,
  type BookingRecord,
} from '../db/index.js'
import {
  book,
  calendar,
  detailsOf,
  freeSlots,
  isViewKey,
  mainCal,
  routineCalendar,
  ticketOf,
  type Cal,
  type Calendar,
} from '../diary/index.js'
import { limitWindows, takeAttempt } from '../limits.js'
import { addCookie, hostName, readCookie, rememberedNumber, VISIT_SECONDS } from './cookie.js'
import { tell } from './notify.js'
import { servicesForRepeat, servicesOf, type Services } from './online.js'
import { phoneOpens, rememberCountry, renewPrefs } from './preferences.js'
import { withCr8Reasons } from './reasons.js'
import { errorPage, html, seeOther, answer } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'

type CalendarKind = 'main' | 'routine'

interface Refill {
  values?: FormValues
  errors?: FieldError[]
  problem?: BookingProblem | null
  nearest?: SlotVM[]
  earlierViewKey?: string | null
}

/** Rule 12: 128 random bits, base64url. */
export const freshToken = (): string => toBase64Url(randomBytes(16))

export function emptyForm<P extends string>(token: string): FormState<P> {
  return { token, values: {}, errors: [], problem: null }
}

/** The routine calendar and its free times: null when there is no routine doctor with hours, or
 *  none of its times is free in the days-ahead limit (DS-71). */
async function routineTimes(
  db: D1Database,
  config: SiteConfig,
  now: number,
): Promise<{ cal: Cal; times: Calendar } | null> {
  const cal = await routineCalendar(db, config, now)
  if (cal === null) return null
  const times = await calendar(db, config, now, cal)
  return freeSlots(times.weeks.flatMap((w) => w.days)).length > 0 ? { cal, times } : null
}

const NO_TIMES: Calendar = {
  mode: 'request_first',
  requestFirstCause: 'none_free',
  nextFree: null,
  weeks: [],
}

/** The booking page model: the diary now, a fresh token on each form (rule 12). (cr-11, Q20) While
 *  the form is off, or the list cannot be read, the diary is not asked: no times. */
async function bookingPage(
  ctx: Ctx,
  switches: SwitchesVM,
  refill: Refill,
  kind: CalendarKind,
): Promise<BookingPageVM> {
  const open = switches.booking === 'on'
  const [main, routine] = await Promise.all([
    open && kind === 'main' ? calendar(ctx.db, ctx.config, ctx.now) : Promise.resolve(null),
    open ? routineTimes(ctx.db, ctx.config, ctx.now) : Promise.resolve(null),
  ])
  return {
    ...(main ?? routine?.times ?? NO_TIMES),
    switches,
    booking: {
      token: freshToken(),
      values: refill.values ?? {},
      errors: refill.errors ?? [],
      problem: refill.problem ?? null,
      nearest: refill.nearest ?? [],
      earlierViewKey: refill.earlierViewKey ?? null,
    },
    // (cr-11-T13) The page holds no request form: its own page does. The field stays, empty,
    // until the shared type drops it (cr-11-T63).
    request: emptyForm(''),
    calendar: kind,
    routineBookable: routine !== null,
    rememberedNumber: rememberedNumber(ctx.request, ctx.production),
    phoneCountry: phoneOpens(ctx),
  }
}

/** (cr-11, Q20) An unreadable list makes every answer of the form a 503. */
async function page(
  ctx: Ctx,
  lang: Lang,
  status: number,
  refill: Refill = {},
  kind: CalendarKind = 'main',
  services?: Services,
): Promise<Response> {
  const { switches, unknown } = services ?? (await servicesOf(ctx, 'public', lang))
  const vm = await bookingPage(ctx, switches, refill, kind)
  return html(unknown ? 503 : status, ctx.renderer.booking(vm, lang))
}

/** Q6, BA-100: the details only for the browser holding this booking's `__Host-visit`, and only
 *  within the hour after it was made (the server's clock). Never once cancelled. */
async function mayShowDetails(ctx: Ctx, b: BookingRecord): Promise<boolean> {
  const sent = readCookie(ctx.request, hostName(ctx.production, 'visit'))
  if (sent === null || b.status !== 'booked' || ctx.now - b.created_at >= VISIT_SECONDS)
    return false
  return sameText(sent, await ctx.visit(b.view_key))
}

/** The booking a ticket address names, or null (rule 4). */
async function ticketBooking(ctx: Ctx, key: string | undefined) {
  return key !== undefined && isViewKey(key) ? bookingByViewKey(ctx.db, key) : null
}

type Checked =
  | { ok: true; data: BookingData; cr8: BookingCr8Data; values: FormValues }
  | { ok: false; errors: FieldError[]; values: FormValues; routine: boolean }

/** Step 4 of rule 16: the cr-7 fields, the cr-8 fields (R71, R91, R92) and, on the main page,
 *  the `routine` refusal; on the routine page the reason is `routine` whatever was sent. */
function fieldRules(config: SiteConfig, body: FormBody, kind: CalendarKind): Checked {
  const sent: FormBody = kind === 'routine' ? { ...body, reason: 'routine' } : body
  const base = withCr8Reasons(sent, (b) => bookingForm(config, b))
  const cr8 = bookingCr8Fields(sent)
  const values: FormValues = { ...cr8.values, ...base.values, calendar: kind }
  if (!base.ok || !cr8.ok) {
    const errors = [...(base.ok ? [] : base.errors), ...(cr8.ok ? [] : cr8.errors)]
    return { ok: false, errors, values, routine: false }
  }
  if (kind === 'main' && base.data.reason === 'routine') {
    return { ok: false, errors: [], values, routine: true }
  }
  return { ok: true, data: base.data, cr8: cr8.data, values }
}

async function post(ctx: Ctx, body: FormBody, lang: Lang, kind: CalendarKind): Promise<Response> {
  const form = fieldRules(ctx.config, body, kind)
  const values = form.values
  // (cr-11, Q20) Read first: without the list nothing is taken, and the limit is not counted.
  // A token already accepted is answered as while the service is on.
  const read = await servicesOf(ctx, 'public', lang)
  const token = form.ok ? form.data.token : null
  const repeat = await servicesForRepeat(ctx, read, 'booking', token, bookingByToken)
  const services = repeat ?? read
  const again = (status: number, refill: Refill) =>
    page(ctx, lang, status, refill, kind, repeat ?? undefined)
  if (services.unknown) return page(ctx, lang, 503, { values }, kind, services)
  // Rule 16: (2) per-client limit, (3) trap, (4) field rules, then the diary.
  const window = limitWindows(ctx.config).booking
  if (!(await takeAttempt(ctx.db, ctx.now, 'booking', await ctx.client(), window))) {
    return again(429, { values, problem: 'failed' })
  }
  if (trapFilled(body)) return again(422, { values, problem: 'failed' })
  // (cr-11, Q20) Off: nothing but a token already accepted goes on.
  if (services.switches.booking === 'off') {
    return page(ctx, lang, 409, { values, problem: 'switched_off' }, kind, services)
  }
  if (!form.ok) {
    return form.routine
      ? again(422, { values, problem: 'routine' })
      : again(422, { values, errors: form.errors })
  }
  let cal: Cal = mainCal(ctx.config)
  if (kind === 'routine') {
    const routine = await routineTimes(ctx.db, ctx.config, ctx.now)
    // (R25b) A sent form is known again also when the optometrist has no time left: book()
    // answers a repeat before it reads the calendar.
    const sent = form.data.token !== null && (await bookingByToken(ctx.db, form.data.token))
    if (routine === null && !sent) return again(409, { values, problem: 'routine_by_phone' })
    cal = routine?.cal ?? cal
  }
  const result = await book(ctx.db, ctx.config, ctx.now, form.data, lang, { cal, cr8: form.cr8 })
  switch (result.kind) {
    case 'booked': {
      if (!result.repeat) {
        const made = await bookingByViewKey(ctx.db, result.viewKey)
        if (made) {
          const t = ticketOf(ctx.config, made)
          tell(ctx.log, () => {
            ctx.notify.bookingCreated({
              bookingId: made.id,
              reference: t.reference,
              startsAt: t.startsAt,
            })
          })
        }
      }
      const booked = addCookie(
        seeOther(paths.bookingDone(lang, result.viewKey)),
        ctx.production,
        'visit',
        await ctx.visit(result.viewKey),
        VISIT_SECONDS,
      )
      return rememberCountry(ctx, body, booked)
    }
    case 'token_reused':
      return again(409, { values, problem: 'token_reused', earlierViewKey: result.earlierViewKey })
    case 'under_age':
      return again(422, { values, problem: 'under_age' })
    // R26a: the page leads with the request form (mode `request_first`, cause `paused`). The
    // problem says that a send was refused, which a page only opened never does (BA-168).
    case 'paused':
      return again(429, { values, problem: 'paused' })
    case 'phone_limit':
      return again(422, { values, problem: 'phone_limit' })
    case 'taken':
      return again(409, { values, problem: 'taken', nearest: result.nearest })
    case 'switched_off':
      return again(409, { values, problem: 'switched_off' })
  }
}

export function registerBooking(routes: RouteTable): void {
  // (cr-8) The routine page exists in Persian and English only; /ar/ and /tg/ answer 404 (rule 4).
  for (const lang of CORE_LANGS) {
    routes.get(portalPaths.bookingRoutine(lang), async ({ ctx }) => {
      // BA-148, DS-190: kept values make the page a refused send. A visitor has sent nothing, so
      // while booking is not on the page gets none and is the closed one.
      const services = await servicesOf(ctx, 'public', lang)
      const refill: Refill =
        services.switches.booking === 'on' ? { values: { reason: 'routine' } } : {}
      return renewPrefs(ctx, await page(ctx, lang, 200, refill, 'routine', services))
    })
    routes.post(portalPaths.bookingRoutine(lang), ({ ctx, body }) =>
      post(ctx, body, lang, 'routine'),
    )
  }

  for (const lang of ALL_LANGS) {
    routes.get(paths.booking(lang), ({ ctx }) =>
      page(ctx, lang, 200).then((r) => renewPrefs(ctx, r)),
    )
    routes.post(paths.booking(lang), ({ ctx, body }) => post(ctx, body, lang, 'main'))

    routes.get(paths.bookingDone(lang, ':viewKey'), async ({ ctx, params }) => {
      const b = await ticketBooking(ctx, params.viewKey)
      if (b === null) return errorPage(ctx.renderer, lang, 404, { 'x-robots-tag': 'noindex' })
      const ticket = ticketOf(ctx.config, b)
      // (cr-11-T112, Q22) Said at the public address too, with or without the details.
      ticket.mustChange = await bookingMustChange(ctx.db, b.id)
      if (await mayShowDetails(ctx, b)) ticket.details = detailsOf(b, false)
      return html(200, ctx.renderer.ticket(ticket, lang), true)
    })

    routes.get(paths.visitIcs(lang, ':viewKey'), async ({ ctx, params }) => {
      const b = await ticketBooking(ctx, params.viewKey)
      if (b === null || b.status === 'cancelled') {
        return errorPage(ctx.renderer, lang, 404, { 'x-robots-tag': 'noindex' })
      }
      // The Tehran date, in Latin digits. No patient data is in the file.
      const day = tehranDate(instantAt(b.starts_at))
      return answer(200, ctx.renderer.visitIcs(ticketOf(ctx.config, b), lang), {
        'content-type': 'text/calendar; charset=utf-8',
        'content-disposition': `inline; filename="visit-${day}.ics"`,
        'x-robots-tag': 'noindex',
      })
    })
  }
}
