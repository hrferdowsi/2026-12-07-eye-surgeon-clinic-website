// Working days (openapi.yaml /staff/closures/ and below, Q21; cr-11-T108; R33, R33a, R68a; BA-145,
// BA-147). The desk acts on every calendar, a doctor on their own only: the writes say so
// themselves (`doctor.login_id`). Closing never cancels and never moves a booking.
import { addDays, instantAt, windowAt } from '@clinic/backend/pure'
import {
  closureForm,
  many,
  monthsAhead,
  one,
  openingForm,
  parseDay,
  parseId,
  portalPaths,
  tehranDate,
  toSlotValue,
  weekdayOf,
  type CalendarWho,
  type CoreLang,
  type FieldError,
  type FormState,
  type FormValues,
  type NameVM,
  type StaffCloseVM,
  type StaffDaysVM,
  type StaffOpenVM,
  type TehranDate,
} from '@clinic/shared/core'
import { audit } from '../audit.js'
import {
  closureById,
  closuresStartingStatement,
  deleteClosure,
  deleteOpeningStatement,
  insertRunStatement,
  markVisitsStatement,
  openingById,
  passMarksStatement,
  saveNotice,
  upsertOpeningsStatement,
  type DayClosureRow,
  type DayVisitRow,
} from '../db/index.js'
import {
  allCalendars,
  closureRows,
  daySpan,
  doctorRef,
  hoursVM,
  monthChoices,
  monthData,
  monthOf,
  MONTHS_BACK,
  refOfDoctor,
  slotSecondsOf,
  stillClosedOn,
  timeOn,
  workDay,
  type DoctorCal,
  type MonthData,
} from '../diary/index.js'
import { codeOf } from '../db/phone.js'
import { actingAdminOf, actorOf } from './portal-staff.js'
import { seeOther } from './respond.js'
import {
  chrome,
  dateOf,
  forbidden,
  getRedirect,
  idOf,
  inLang,
  notFound,
  onlyMethods,
  page,
  STAFF_LANGS,
  staffGet,
  staffPost,
  type StaffInput,
} from './staff-kit.js'
import type { Ctx, RouteTable } from './routes.js'

type Session = StaffInput['session']

/** A doctor's own login, which every write and control is limited to; null for the desk. */
const ownLogin = (session: Session): number | null =>
  session.role === 'doctor' ? actorOf(session) : null

const ownCalendar = (session: Session, calendars: readonly DoctorCal[]): DoctorCal | null => {
  const login = ownLogin(session)
  return login === null ? null : (calendars.find((c) => c.doctor.login_id === login) ?? null)
}

/** Whether the reader may change this calendar; null: the whole office. */
function mayChange(
  session: Session,
  calendars: readonly DoctorCal[],
  doctorId: number | null,
): boolean {
  return ownLogin(session) === null || ownCalendar(session, calendars)?.doctorId === doctorId
}

const activeRefs = (ctx: Ctx, calendars: readonly DoctorCal[], lang: CoreLang) =>
  calendars.filter((c) => c.doctor.active === 1).map((c) => doctorRef(ctx.config, c.doctor, lang))

const newForm = <P extends string>(
  values: FormValues,
  errors: FieldError[],
  problem: P | null,
): FormState<P> => ({ token: '', values, errors, problem })

interface MonthView {
  date: TehranDate
  who: CalendarWho
  values?: FormValues
  errors?: FieldError[]
  problem?: 'has_visits' | null
}

/** The month that holds `date`, for the office or one doctor. */
async function monthPage(
  ctx: Ctx,
  session: Session,
  lang: CoreLang,
  status: number,
  view: MonthView,
): Promise<Response> {
  const today = windowAt(ctx.config, ctx.now).today
  const month = monthOf(lang, view.date)
  const [data, head] = await Promise.all([
    monthData(ctx.db, ctx.config, ctx.now, month.first, month.last),
    chrome(ctx, lang),
  ])
  const { who } = view
  const shown = who === 'office' ? null : data.calendars.find((c) => c.doctorId === who)
  if (shown === undefined) return notFound(ctx, lang)
  const own = ownCalendar(session, data.calendars)
  const may = (doctorId: number | null) => mayChange(session, data.calendars, doctorId)
  const days = []
  for (let d = month.first; d <= month.last; d = addDays(d, 1)) {
    days.push(workDay(data, who, d, today))
  }
  const previous = monthOf(lang, addDays(month.first, -1)).first
  const next = addDays(month.last, 1)
  const still = head.notice === 'day_reopened' ? stillClosedOn(data, who, view.date) : null
  const fromToday = daySpan(today).from
  const vm: StaffDaysVM = {
    chrome: head,
    who,
    doctors: activeRefs(ctx, data.calendars, lang),
    canChange: may(who === 'office' ? null : who),
    chosen: view.date,
    today,
    days,
    months: monthChoices(lang, today, view.date),
    previous: previous >= monthOf(lang, monthsAhead(today, -MONTHS_BACK)).first ? previous : null,
    next: next <= monthsAhead(today, ctx.config.booking.staff_months_ahead) ? next : null,
    closures: closureRows(
      ctx.config,
      data,
      data.closures.filter(
        (c) =>
          c.starts_at >= fromToday &&
          (who === 'office' || c.doctor_id === null || c.doctor_id === who),
      ),
      lang,
      may,
    ),
    openings: data.openings.flatMap((o) => {
      const doctor = refOfDoctor(ctx.config, data, o.doctor_id, lang)
      if (doctor === null || o.date < today || (who !== 'office' && o.doctor_id !== who)) return []
      return [
        {
          id: o.id,
          doctor,
          date: o.date,
          hours: {
            from: instantAt(timeOn(o.date, o.opens)),
            to: instantAt(timeOn(o.date, o.closes)),
          },
          note: o.note,
          canDelete: may(o.doctor_id),
        },
      ]
    }),
    weekly:
      shown === null
        ? null
        : {
            doctor: doctorRef(ctx.config, shown.doctor, lang),
            hours: shown.hours.spans.map((s) => ({
              day: s.day,
              opens: s.opens,
              closes: s.closes,
            })),
            slotMinutes: shown.hours.slotMinutes,
            canEdit: shown.doctorId !== 1 && (ownLogin(session) === null || own === shown),
          },
    stillClosed:
      still === null
        ? null
        : {
            doctor:
              still.doctor_id === null
                ? null
                : refOfDoctor(ctx.config, data, still.doctor_id, lang),
            hours: hoursVM(view.date, still),
          },
    form: newForm(view.values ?? {}, view.errors ?? [], view.problem ?? null),
  }
  return page(status, ctx.renderer.staff.days(vm))
}

const nameOf = (v: DayVisitRow): NameVM =>
  v.first_name === ''
    ? { first: v.name, last: '', firstEn: '', lastEn: '' }
    : {
        first: v.first_name,
        last: v.last_name,
        firstEn: v.first_name_en,
        lastEn: v.last_name_en,
      }

/** The day or days, calendar and hours that a close form holds. */
interface Closing {
  date: TehranDate
  toDate: TehranDate
  doctorId: number | null
  hours: { from: string; to: string } | null
}

const spansOf = (c: Closing) => {
  const spans: { starts_at: number; ends_at: number }[] = []
  for (let d = c.date; d <= c.toDate; d = addDays(d, 1)) {
    const day = daySpan(d)
    spans.push(
      c.hours === null
        ? { starts_at: day.from, ends_at: day.to }
        : { starts_at: timeOn(d, c.hours.from), ends_at: timeOn(d, c.hours.to) },
    )
  }
  return spans
}

/** The booked visits inside what would be closed. */
function visitsInside(data: MonthData, closing: Closing): DayVisitRow[] {
  const spans = spansOf(closing)
  return data.visits.filter(
    (v) =>
      (closing.doctorId === null || v.doctor_id === closing.doctorId) &&
      spans.some((s) => s.starts_at < v.ends_at && s.ends_at > v.starts_at),
  )
}

/** (1.27.8) `visits_shown`: the ids listed when the question was asked, divided by commas. */
const shownIds = (text: string): number[] =>
  text.split(',').flatMap((piece) => parseId(piece) ?? [])

/** The form to close: `closing` is null while the form names no day. */
async function closePage(
  ctx: Ctx,
  session: Session,
  lang: CoreLang,
  status: number,
  closing: Closing | null,
  values: FormValues,
  errors: FieldError[],
): Promise<Response> {
  const today = windowAt(ctx.config, ctx.now).today
  const [data, head] = await Promise.all([
    monthData(ctx.db, ctx.config, ctx.now, closing?.date ?? today, closing?.toDate ?? today),
    chrome(ctx, lang),
  ])
  const own = ownCalendar(session, data.calendars)
  const doctorOf = (id: number) => refOfDoctor(ctx.config, data, id, lang)
  const inside = closing === null ? [] : visitsInside(data, closing)
  const vm: StaffCloseVM = {
    chrome: head,
    doctors: ownLogin(session) === null ? activeRefs(ctx, data.calendars, lang) : [],
    own: own === null ? null : doctorRef(ctx.config, own.doctor, lang),
    visits: inside.flatMap((v) => {
      const doctor = doctorOf(v.doctor_id)
      return doctor === null
        ? []
        : [
            {
              id: v.id,
              startsAt: instantAt(v.starts_at),
              name: nameOf(v),
              phone:
                v.phone === '' ? null : { e164: v.phone, cc: v.phone_cc ?? codeOf(v.phone) ?? '' },
              doctor,
            },
          ]
    }),
    closures:
      closing === null
        ? []
        : closureRows(
            ctx.config,
            data,
            data.closures.filter((c) => {
              const date = tehranDate(instantAt(c.starts_at))
              return (
                date >= closing.date &&
                date <= closing.toDate &&
                (closing.doctorId === null ||
                  c.doctor_id === null ||
                  c.doctor_id === closing.doctorId)
              )
            }),
            lang,
            (id) => mayChange(session, data.calendars, id),
          ),
    today,
    form: newForm<never>(values, errors, null),
  }
  return page(status, ctx.renderer.staff.closeDay(vm))
}

/** The form to open a day. */
async function openPage(
  ctx: Ctx,
  session: Session,
  lang: CoreLang,
  status: number,
  values: FormValues,
  errors: FieldError[],
  problem: StaffOpenVM['form']['problem'] = null,
): Promise<Response> {
  const [calendars, head] = await Promise.all([allCalendars(ctx.db, ctx.config), chrome(ctx, lang)])
  const own = ownCalendar(session, calendars)
  const vm: StaffOpenVM = {
    chrome: head,
    doctors: ownLogin(session) === null ? activeRefs(ctx, calendars, lang) : [],
    own: own === null ? null : doctorRef(ctx.config, own.doctor, lang),
    today: windowAt(ctx.config, ctx.now).today,
    form: newForm(values, errors, problem),
  }
  return page(status, ctx.renderer.staff.openDay(vm))
}

const whoOf = (text: string | undefined): CalendarWho | null =>
  text === 'office' ? 'office' : idOf(text)

/** The calendar a reader starts on: a doctor's own, else the office. */
async function firstWho(ctx: Ctx, session: Session): Promise<CalendarWho> {
  if (ownLogin(session) === null) return 'office'
  return ownCalendar(session, await allCalendars(ctx.db, ctx.config))?.doctorId ?? 'office'
}

async function close({ ctx, body, session }: StaffInput, lang: CoreLang): Promise<Response> {
  const today = windowAt(ctx.config, ctx.now).today
  // Rule 7 digits are read by closureForm itself.
  const form = closureForm(body, today, ctx.config.booking.staff_months_ahead)
  // (cr-8, R68) `doctor`: empty closes the whole office, as before; else one doctor's times.
  const doctorText = one(body, 'doctor')
  const doctorId = doctorText === '' ? null : parseId(doctorText)
  const calendars = await allCalendars(ctx.db, ctx.config)
  if (!mayChange(session, calendars, doctorId)) return forbidden(ctx, lang)
  const bad = doctorText !== '' && !calendars.some((c) => c.doctorId === doctorId)
  if (!form.ok || bad) {
    const errors: FieldError[] = [
      ...(form.ok ? [] : form.errors),
      ...(bad ? [{ field: 'doctor' as const, code: 'invalid' as const }] : []),
    ]
    const date = parseDay(one(body, 'date'))
    const inRange =
      date !== null &&
      date >= today &&
      date <= monthsAhead(today, ctx.config.booking.staff_months_ahead)
    const closing = inRange && !bad ? { date, toDate: date, doctorId, hours: null } : null
    return closePage(
      ctx,
      session,
      lang,
      422,
      closing,
      { ...form.values, doctor: doctorText },
      errors,
    )
  }
  const { date, toDate, hours, stand, note } = form.data
  const spans = spansOf({ date, toDate, doctorId, hours })
  // Not answered: no visit may stand inside, whatever was shown.
  const shown = stand === null ? [] : shownIds(one(body, 'visits_shown'))
  // A visit is at most 120 minutes, so none that reaches into the run starts before `from`.
  const from = (spans[0]?.starts_at ?? 0) - 7200
  const to = spans.at(-1)?.ends_at ?? 0
  const run = { note, created_by: actorOf(session), created_at: ctx.now, doctor_id: doctorId }
  // (cr-8-sit3-pen-01, P14) The audit line is written in the closure's batch: one for a run.
  const [made] = await ctx.db.batch([
    // (Q22) Written only when every booked visit inside was among those asked about.
    insertRunStatement(ctx.db, spans, run, ownLogin(session), { from, to, shown }),
    audit(ctx, 'closure_create', {
      about: [
        ...(date === toDate ? [`day=${date}`] : [`from=${date}`, `to=${toDate}`]),
        ...(hours === null ? [] : [`hours=${hours.from}-${hours.to}`]),
        doctorId === null ? 'office' : `doctor=${String(doctorId)}`,
      ],
      afterRows: spans.length,
    }),
    // After the audit line, which counts the rows of the statement before it.
    ...(stand === false ? [markVisitsStatement(ctx.db, run, from, to)] : []),
  ])
  if (made?.meta.changes !== spans.length) {
    const closing = { date, toDate, doctorId, hours }
    const data = await monthData(ctx.db, ctx.config, ctx.now, date, toDate)
    if (visitsInside(data, closing).every((v) => shown.includes(v.id))) {
      return forbidden(ctx, lang)
    }
    const again = { ...form.values, doctor: doctorText, stand: '' }
    return closePage(ctx, session, lang, 422, closing, again, [{ field: 'stand', code: 'choose' }])
  }
  await saveNotice(ctx.db, session.id, 'day_closed')
  // `back` is an enum, never a path: only `day` changes the answer (no open redirect).
  return seeOther(
    one(body, 'back') === 'day'
      ? inLang(lang, `/staff/day/${date}/`)
      : portalPaths.staff.daysOf(lang, date, doctorId ?? 'office'),
  )
}

const closureAbout = (c: DayClosureRow): string[] => {
  const date = tehranDate(instantAt(c.starts_at))
  const clock = (at: number) => toSlotValue(instantAt(at)).slice(11, 16)
  const day = daySpan(date)
  return [
    `day=${date}`,
    ...(c.starts_at === day.from && c.ends_at === day.to
      ? []
      : [`hours=${clock(c.starts_at)}-${clock(c.ends_at)}`]),
    c.doctor_id === null ? 'office' : `doctor=${String(c.doctor_id)}`,
  ]
}

/** (Q21) That one day is open again; the other days of a run stay closed. */
async function reopenDay(input: StaffInput, lang: CoreLang): Promise<Response> {
  const { ctx, params, session } = input
  const id = idOf(params.id)
  const found = id === null ? null : await closureById(ctx.db, id)
  if (found === null) return notFound(ctx, lang)
  const calendars = await allCalendars(ctx.db, ctx.config)
  if (!mayChange(session, calendars, found.doctor_id)) return forbidden(ctx, lang)
  const line = audit(ctx, 'closure_reopen', { about: closureAbout(found), afterChange: true })
  const pass = passMarksStatement(ctx.db, found.id)
  if (!(await deleteClosure(ctx.db, found.id, [line], [pass]))) return notFound(ctx, lang)
  await saveNotice(ctx.db, session.id, 'day_reopened')
  const date = tehranDate(instantAt(found.starts_at))
  return seeOther(portalPaths.staff.daysOf(lang, date, found.doctor_id ?? 'office'))
}

async function openDays(input: StaffInput, lang: CoreLang): Promise<Response> {
  const { ctx, body, session } = input
  const today = windowAt(ctx.config, ctx.now).today
  const form = openingForm(body, today, ctx.config.booking.staff_months_ahead)
  const calendars = await allCalendars(ctx.db, ctx.config)
  // A doctor sends their own calendar and no other.
  const sent = many(body, 'doctors').map((v) => parseId(v))
  if (!sent.every((id) => mayChange(session, calendars, id))) return forbidden(ctx, lang)
  if (!form.ok) return openPage(ctx, session, lang, 422, form.values, form.errors)
  const { date, doctors, hours, note } = form.data
  const chosen = calendars.filter((c) => c.doctor.active === 1 && doctors.includes(c.doctorId))
  const values: FormValues = {
    date,
    doctors: doctors.map(String),
    from: hours.from,
    to: hours.to,
    note,
  }
  const span = { from: timeOn(date, hours.from), to: timeOn(date, hours.to) }
  const day = daySpan(date)
  // (1.27.10, bug cr-11-sit3-functional-2) A closed office is judged first: on such a day no
  // doctor "already works". The insert below refuses it too.
  const { results: closedThen } = await closuresStartingStatement(ctx.db, day.from, day.to).all<{
    doctor_id: number | null
  }>()
  if (closedThen.some((c) => c.doctor_id === null)) {
    return openPage(ctx, session, lang, 409, values, [], 'office_closed')
  }
  const errors: FieldError[] = []
  if (chosen.length !== doctors.length) errors.push({ field: 'doctors', code: 'invalid' })
  if (chosen.some((c) => c.hours.spans.some((s) => s.day === weekdayOf(date)))) {
    errors.push({ field: 'date', code: 'works_that_day' })
  }
  if (chosen.some((c) => span.to - span.from < slotSecondsOf(c.hours))) {
    errors.push({ field: 'to', code: 'invalid' })
  }
  if (errors.length > 0) return openPage(ctx, session, lang, 422, values, errors)
  const [made] = await ctx.db.batch([
    upsertOpeningsStatement(ctx.db, {
      doctors,
      date,
      opens: hours.from,
      closes: hours.to,
      note,
      by: actorOf(session),
      actingAdmin: actingAdminOf(session),
      at: ctx.now,
      day,
      hours: span,
    }),
    audit(ctx, 'opening_create', {
      about: [
        `day=${date}`,
        `hours=${hours.from}-${hours.to}`,
        ...doctors.map((d) => `doctor=${String(d)}`),
      ],
      afterRows: doctors.length,
    }),
  ])
  if (made?.meta.changes !== doctors.length) {
    // Nothing was stored for anyone: say why.
    const data = await monthData(ctx.db, ctx.config, ctx.now, date, date)
    const closed = data.closures.filter(
      (c) =>
        c.starts_at >= day.from &&
        c.starts_at < day.to &&
        (c.doctor_id === null || doctors.includes(c.doctor_id)),
    )
    const problem = closed.some((c) => c.doctor_id === null)
      ? 'office_closed'
      : closed.length > 0
        ? 'closed'
        : 'has_visits'
    return openPage(ctx, session, lang, 409, values, [], problem)
  }
  await saveNotice(ctx.db, session.id, 'day_opened')
  const who = doctors.length === 1 ? (doctors[0] ?? 'office') : 'office'
  return seeOther(portalPaths.staff.daysOf(lang, date, who))
}

async function removeOpening(input: StaffInput, lang: CoreLang): Promise<Response> {
  const { ctx, params, session } = input
  const id = idOf(params.id)
  const found = id === null ? null : await openingById(ctx.db, id)
  if (found === null) return notFound(ctx, lang)
  const calendars = await allCalendars(ctx.db, ctx.config)
  if (!mayChange(session, calendars, found.doctor_id)) return forbidden(ctx, lang)
  const [gone] = await ctx.db.batch([
    deleteOpeningStatement(ctx.db, found.id, daySpan(found.date)),
    audit(ctx, 'opening_delete', {
      about: [
        `day=${found.date}`,
        `hours=${found.opens}-${found.closes}`,
        `doctor=${String(found.doctor_id)}`,
      ],
      afterChange: true,
    }),
  ])
  if (gone?.meta.changes !== 1) {
    return monthPage(ctx, session, lang, 409, {
      date: found.date,
      who: found.doctor_id,
      problem: 'has_visits',
    })
  }
  await saveNotice(ctx.db, session.id, 'opening_removed')
  return seeOther(portalPaths.staff.daysOf(lang, found.date, found.doctor_id))
}

/** GET of one day's form, to close it or to open it. */
async function dayForm(input: StaffInput, lang: CoreLang): Promise<Response> {
  const { ctx, params, session } = input
  const today = windowAt(ctx.config, ctx.now).today
  const date = dateOf(params.date)
  const who = whoOf(params.who)
  const op = params.op
  if (
    date === null ||
    who === null ||
    (op !== 'close' && op !== 'open') ||
    date < today ||
    date > monthsAhead(today, ctx.config.booking.staff_months_ahead)
  ) {
    return notFound(ctx, lang)
  }
  const calendars = await allCalendars(ctx.db, ctx.config)
  const cal = who === 'office' ? null : calendars.find((c) => c.doctorId === who)
  if (cal === undefined) return notFound(ctx, lang)
  if (!mayChange(session, calendars, cal?.doctorId ?? null)) return forbidden(ctx, lang)
  const doctor = cal === null ? '' : String(cal.doctorId)
  if (op === 'close') {
    return closePage(
      ctx,
      session,
      lang,
      200,
      { date, toDate: date, doctorId: cal?.doctorId ?? null, hours: null },
      { date, doctor, span: 'day' },
      [],
    )
  }
  // The usual hours filled in: the doctor's first weekly span, else doctor 1's.
  const usual =
    cal?.hours.spans[0] ?? calendars.find((c) => c.doctorId === 1)?.hours.spans[0] ?? null
  const values: FormValues = {
    date,
    doctors: cal === null ? [] : [doctor],
    ...(usual === null ? {} : { from: usual.opens, to: usual.closes }),
  }
  return openPage(ctx, session, lang, 200, values, [])
}

function register(routes: RouteTable, lang: CoreLang): void {
  const list = portalPaths.staff.days(lang)
  staffGet(routes, list, 'calendar.view', async ({ ctx, session }) =>
    monthPage(ctx, session, lang, 200, {
      date: windowAt(ctx.config, ctx.now).today,
      who: await firstWho(ctx, session),
    }),
  )
  staffPost(routes, list, 'calendar.days', (input) => close(input, lang))

  const go = portalPaths.staff.daysGo(lang)
  getRedirect(routes, go, list)
  staffPost(routes, go, 'calendar.view', async ({ ctx, body, session }) => {
    const today = windowAt(ctx.config, ctx.now).today
    const typed = one(body, 'date').trim()
    const date = typed === '' ? today : parseDay(typed)
    const who = one(body, 'who') === '' ? await firstWho(ctx, session) : whoOf(one(body, 'who'))
    if (who === null) return notFound(ctx, lang)
    if (date === null || !viewable(ctx, date)) {
      return monthPage(ctx, session, lang, 422, {
        date: today,
        who,
        values: { date: typed, who: String(who) },
        errors: [{ field: 'date', code: 'invalid' }],
      })
    }
    return seeOther(portalPaths.staff.daysOf(lang, date, who))
  })

  const openings = portalPaths.staff.openings(lang)
  getRedirect(routes, openings, list)
  staffPost(routes, openings, 'calendar.days', (input) => openDays(input, lang))

  const remove = portalPaths.staff.deleteOpening(lang, 1).replace('/1/', '/:id/')
  getRedirect(routes, remove, list)
  staffPost(routes, remove, 'calendar.days', (input) => removeOpening(input, lang))
  onlyMethods(routes, remove, true)

  const reopenPath = portalPaths.staff.reopenDay(lang, 1).replace('/1/', '/:id/')
  getRedirect(routes, reopenPath, list)
  staffPost(routes, reopenPath, 'calendar.days', (input) => reopenDay(input, lang))
  onlyMethods(routes, reopenPath, true)

  const month = `${list}:date/:who/`
  staffGet(routes, month, 'calendar.view', async ({ ctx, params, session }) => {
    const date = dateOf(params.date)
    const who = whoOf(params.who)
    if (date === null || who === null || !viewable(ctx, date)) return notFound(ctx, lang)
    return monthPage(ctx, session, lang, 200, { date, who })
  })
  onlyMethods(routes, month, false)

  const form = `${list}:date/:who/:op/`
  staffGet(routes, form, 'calendar.days', (input) => dayForm(input, lang))
  onlyMethods(routes, form, false)
}

/** Up to 12 months ahead and 24 back. */
function viewable(ctx: Ctx, date: TehranDate): boolean {
  const today = windowAt(ctx.config, ctx.now).today
  return (
    date >= monthsAhead(today, -MONTHS_BACK) &&
    date <= monthsAhead(today, ctx.config.booking.staff_months_ahead)
  )
}

export function registerStaffClosures(routes: RouteTable): void {
  for (const lang of STAFF_LANGS) register(routes, lang)
}
