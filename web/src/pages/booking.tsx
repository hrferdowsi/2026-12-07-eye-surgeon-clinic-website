// The booking page (design-spec S8, S9, S11, F4; states 03, 04, 06, 07, 10; openapi.yaml
// /booking/): one POST form holding every week of times and the details, usable as one long form
// without script; forms.js shows it as two steps and one week at a time. The request form follows
// on the same page, or leads when nothing can be booked (state 03).
// (cr-8-T20; R71, R91, R92; F4's cr-8 note; DS-70, DS-71, DS-84) Step 1: the sign-in offer above
// the next free time and the new-patient line under it. Step 2: the optional patient number, the
// routine and check-up reasons, the optional operation question, "another doctor or optometrist
// sent me" with an optional name. The routine reason on the main page: state 17, a notice in
// place of the button (with script as soon as it is chosen, without script as the server's 422).
// /booking/routine/ books the optometrist, or gives the office number when nobody has hours.
import {
  paths,
  portalPaths,
  type BookingPageVM,
  type DayVM,
  type Lang,
  type SlotVM,
  type WeekVM,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Branch } from '../components/drawings.js'
import {
  ChoiceGroup,
  Consent,
  DangerNotice,
  ErrorLine,
  ErrorSummary,
  FieldError,
  NoteField,
  TextField,
  Token,
  Trap,
  errorOf,
  fieldId,
  value,
  type FormCtx,
} from '../components/form-parts.js'
import { LanguagesLine, Phone } from '../components/footer.js'
import { Icon } from '../components/icons.js'
import { AgeLine } from '../components/reading.js'
import { digits, formatPhone, telHref } from '../format.js'
import { dayLabel, slotLabel, timeLabel, weekRange } from '../format-time.js'
import { coreDict, dict } from '../i18n/index.js'
import { isCoreLang } from '../i18n/langs.js'
import type { DynamicContext } from './dynamic-context.js'
import { CallLine, FormNotices, reasonChoices, RequestSection } from './request.js'

const slotId = (value: string) => `s-${value.replace(/[^0-9]/g, '')}`

function Slot({ slot, lang, chosen }: { slot: SlotVM; lang: Lang; chosen: string }): ReactElement {
  const time = timeLabel(slot.startsAt, lang)
  if (slot.state === 'taken')
    return (
      <span className="slot slot--taken">
        <s>{time}</s>
        <span className="vh">{dict(lang).forms.booking.taken}</span>
      </span>
    )
  return (
    <label className="slot">
      <input
        type="radio"
        name="slot"
        id={slotId(slot.value)}
        value={slot.value}
        defaultChecked={slot.value === chosen}
        data-say={slotLabel(slot.startsAt, lang)}
      />
      <span>{time}</span>
    </label>
  )
}

function Day({ day, lang, chosen }: { day: DayVM; lang: Lang; chosen: string }): ReactElement {
  const t = dict(lang).forms.booking
  const first = day.slots[0]
  // The day's label comes from its first time, or from the day itself when it holds none.
  const label = dayLabel(first?.startsAt ?? `${day.date}T12:00:00Z`, lang)
  const free = day.slots.filter((s) => s.state === 'free').length
  const note =
    day.state === 'closed'
      ? t.closed
      : free === 0
        ? t.noneFree
        : t.freeCount(digits(String(free), lang))
  return (
    <fieldset className={day.state === 'closed' ? 'day day--closed' : 'day'}>
      <legend>
        {label} <small>{note}</small>
      </legend>
      {day.state === 'closed' ? (
        <p>{t.closedLine}</p>
      ) : (
        <div className="slots">
          {day.slots.map((s) => (
            <Slot key={s.value} slot={s} lang={lang} chosen={chosen} />
          ))}
        </div>
      )}
    </fieldset>
  )
}

function Week({
  week,
  index,
  count,
  lang,
  chosen,
}: {
  week: WeekVM
  index: number
  count: number
  lang: Lang
  chosen: string
}): ReactElement {
  const t = dict(lang).forms.booking
  const id = `week-${String(index + 1)}`
  return (
    <div className="week-block" id={id} data-week={index}>
      <div className="week-head">
        <h2 id={`${id}-h`}>
          <small>{t.orAnother}</small>
          {t.week(weekRange(week.days, lang))}
        </h2>
        <div className="pager">
          {index > 0 ? (
            <a className="btn btn--line btn--s" href={`#week-${String(index)}`} data-pager="prev">
              {t.earlier}
            </a>
          ) : null}
          {index < count - 1 ? (
            <a
              className="btn btn--line btn--s"
              href={`#week-${String(index + 2)}`}
              data-pager="next"
            >
              {t.later}
            </a>
          ) : null}
        </div>
      </div>
      <div className="days">
        {week.days.map((d) => (
          <Day key={d.date} day={d} lang={lang} chosen={chosen} />
        ))}
      </div>
    </div>
  )
}

/** The next free time carries the "Tehran time" label on pages whose dates are Gregorian (R3);
 *  the Persian page's legend says it once. */
const NEXT_FREE_LABEL: Record<Lang, boolean> = { fa: false, en: true, ar: true, tg: true }

function NextFree({ ctx, slot }: { ctx: DynamicContext; slot: SlotVM }): ReactElement {
  const t = dict(ctx.lang).forms.booking
  const when = slotLabel(slot.startsAt, ctx.lang)
  return (
    <div className="next-free on-dark">
      {ctx.config.identity.sprig ? <Branch /> : null}
      <p>
        {t.nextFree}
        <b>{NEXT_FREE_LABEL[ctx.lang] ? `${when} ${dict(ctx.lang).tehranTime}` : when}</b>
      </p>
      <a className="btn" href={`#${slotId(slot.value)}`} data-choose={slot.value}>
        {t.chooseThis}
        <Icon name="chev" />
      </a>
    </div>
  )
}

/** State 17 (DS-71): the optometrist does these examinations; with optometrist hours, a button
 *  to their times; without, the office phone and "ask to be called". */
function RoutineNotice({
  ctx,
  bookable,
  focus,
  here = false,
}: {
  ctx: DynamicContext
  bookable: boolean
  focus?: boolean
  /** On /booking/routine/ itself: the sentence alone, no button to the same page. */
  here?: boolean
}): ReactElement | null {
  const { lang, config } = ctx
  const w = dict(lang).forms.cr8
  if (w === undefined || !isCoreLang(lang)) return null
  return bookable ? (
    <div
      className="notice routine"
      tabIndex={focus === true ? -1 : undefined}
      data-focus={focus === true ? 'problem' : undefined}
    >
      <Icon name="info" />
      <div className="stack-s">
        <p>{w.routineNote}</p>
        {here ? null : (
          <div className="btn-row">
            <a className="btn btn--s" href={portalPaths.bookingRoutine(lang)} data-carry="">
              {w.routineTimes}
            </a>
          </div>
        )}
      </div>
    </div>
  ) : (
    <div
      className="notice notice--key routine"
      tabIndex={focus === true ? -1 : undefined}
      data-focus={focus === true ? 'problem' : undefined}
    >
      <Icon name="phone" />
      <div className="stack-s">
        <p>
          {w.routineNote} {w.routinePhone}{' '}
          <a href={telHref(config.office.phone)}>
            <bdi>{formatPhone(config.office.phone, lang)}</bdi>
          </a>
        </p>
        <div className="btn-row">
          <a className="btn btn--line btn--s" href="#request">
            {coreDict(lang).reading.request}
          </a>
        </div>
      </div>
    </div>
  )
}

/** Problems the server named (openapi.yaml /booking/ POST): taken (04), phone limit (07),
 *  token reused (D5), failed. `under_age` is shown at the age field (state 10). */
function Problem({
  ctx,
  vm,
  f,
}: {
  ctx: DynamicContext
  vm: BookingPageVM
  f: FormCtx
}): ReactElement | null {
  const { lang, config } = ctx
  const t = dict(lang).forms
  const b = vm.booking
  switch (b.problem) {
    case 'taken':
      return (
        <div className="stack" id="taken">
          <DangerNotice focus="taken">
            <p>
              <b>{t.booking.takenLead}</b> {t.booking.takenRest}
            </p>
          </DangerNotice>
          {b.nearest.length === 0 ? null : (
            <ChoiceGroup
              f={{ ...f, errors: [] }}
              field="slot"
              legend={t.booking.nearest}
              choices={b.nearest.map((s) => ({
                value: s.value,
                label: slotLabel(s.startsAt, lang),
              }))}
            />
          )}
          <div className="btn-row">
            <button className="btn" type="submit">
              {t.booking.send}
            </button>
            <a className="btn btn--quiet" href="#time">
              {t.booking.allTimes}
            </a>
          </div>
        </div>
      )
    case 'phone_limit':
      return (
        <DangerNotice focus="problem">
          <p>
            <b>{t.booking.phoneLimit}</b> {t.notice.failed}{' '}
            <a href={telHref(config.office.phone)}>
              <bdi>{formatPhone(config.office.phone, lang)}</bdi>
            </a>
          </p>
        </DangerNotice>
      )
    case 'token_reused':
      return (
        <DangerNotice focus="problem">
          <p>
            <b>{t.booking.tokenReused}</b>{' '}
            {b.earlierViewKey === null ? null : (
              <a href={paths.bookingDone(lang, b.earlierViewKey)}>{t.booking.tokenReusedLink}</a>
            )}
          </p>
        </DangerNotice>
      )
    // (cr-8) the routine page with nobody's hours: the office number (DS-71)
    case 'routine_by_phone':
      return <RoutineNotice ctx={ctx} bookable={false} focus />
    case 'failed':
      return (
        <DangerNotice focus="problem">
          <p>
            {t.notice.failed}{' '}
            <a href={telHref(config.office.phone)}>
              <bdi>{formatPhone(config.office.phone, lang)}</bdi>
            </a>
          </p>
        </DangerNotice>
      )
    default:
      return null
  }
}

/** The child's age; state 10: under the minimum age, the configured line beside the field, with
 *  the request form and the number, and the booking is not made. */
function AgeField({
  ctx,
  f,
  underAge,
}: {
  ctx: DynamicContext
  f: FormCtx
  underAge: boolean
}): ReactElement {
  const { lang, config } = ctx
  const t = dict(lang).forms.booking
  const line = config.booking.age_line
  const id = fieldId(f, 'age')
  const fieldErr = errorOf(f, 'age')
  const refused = underAge && fieldErr === undefined && line !== null
  return (
    <div className="field" data-age="">
      <label className="label" htmlFor={id}>
        {t.age}
      </label>
      <input
        className="input input--short"
        id={id}
        name="age"
        inputMode="numeric"
        defaultValue={value(f, 'age')}
        aria-invalid={fieldErr !== undefined || refused ? true : undefined}
        aria-describedby={fieldErr !== undefined || refused ? `${id}-h ${id}-e` : `${id}-h`}
      />
      <p className="hint" id={`${id}-h`}>
        {t.ageHint}
      </p>
      <FieldError f={f} field="age" />
      {refused ? (
        <>
          <ErrorLine id={`${id}-e`}>{`${line.rule[lang]} ${line.younger[lang]}`}</ErrorLine>
          <div className="btn-row">
            {isCoreLang(lang) ? (
              <a className="btn btn--line" href="#request">
                {coreDict(lang).reading.request}
              </a>
            ) : null}
            <a className="btn btn--line" href={telHref(config.office.phone)}>
              <Icon name="phone" />
              <bdi>{formatPhone(config.office.phone, lang)}</bdi>
            </a>
          </div>
        </>
      ) : null}
    </div>
  )
}

function BookingForm({ ctx, vm }: { ctx: DynamicContext; vm: BookingPageVM }): ReactElement {
  const { lang, config } = ctx
  const t = dict(lang).forms.booking
  const b = vm.booking
  const f: FormCtx = { lang, form: 'booking', prefix: 'b', values: b.values, errors: b.errors }
  const chosen = value(f, 'slot')
  const chosenSlot = vm.weeks
    .flatMap((w) => w.days.flatMap((d) => d.slots))
    .find((s) => s.value === chosen)
  const w = dict(lang).forms.cr8
  const calendar = vm.calendar ?? 'main'
  // State 17 on the main page: the server refused the routine reason (422 `routine`).
  const routineRefused = b.problem === 'routine'
  const routineHere = w !== undefined && calendar === 'main'
  return (
    <form
      className="booking"
      method="post"
      action={
        // (bug cr-8-sit2-functional-3) The routine page posts to itself (openapi 1.9.0,
        // /{lang}/booking/routine/), fa and en only.
        vm.calendar === 'routine' && (lang === 'fa' || lang === 'en')
          ? portalPaths.bookingRoutine(lang)
          : paths.booking(lang)
      }
      noValidate
      data-form-region="booking"
      aria-labelledby="booking-h"
    >
      <Token token={b.token} />
      <input type="hidden" name="calendar" value={calendar} />
      <ErrorSummary f={f} />
      {/* (bug cr-8-sit8-accessibility-1; design-spec Accessibility, WCAG 3.3.1) State 17 sent
          without script: a summary at the top of the form, taking focus, that leads to the
          notice where the button stood. */}
      {routineRefused && routineHere && b.errors.length === 0 ? (
        <div className="errsum enter" role="alert" tabIndex={-1} data-focus="summary">
          <h2>{w.routineNotBooked}</h2>
          <ul>
            <li>
              <a href="#routine-notice">{w.routineWhat}</a>
            </li>
          </ul>
        </div>
      ) : null}
      <Problem ctx={ctx} vm={vm} f={f} />
      <section className="step" id="time" aria-labelledby="week-1-h" data-step="1">
        {vm.weeks.map((w, i) => (
          <Week key={i} week={w} index={i} count={vm.weeks.length} lang={lang} chosen={chosen} />
        ))}
        <p className="legend">
          <span>
            <i />
            {t.legendFree}
          </span>
          <span>
            <i className="i-taken" />
            {t.legendTaken}
          </span>
          <span>
            <i className="i-yours" />
            {t.legendYours}
          </span>
          <span>{t.legendLength(digits(String(config.booking.slot_minutes), lang))}</span>
        </p>
        <div className="sticky-next" role="status">
          <p data-chosen={t.yourChoice}>{t.chosenPrompt}</p>
          <a className="btn" href="#details" data-continue="">
            {t.continue}
            <Icon name="chev" />
          </a>
        </div>
      </section>
      <section className="step form" id="details" aria-labelledby="details-h" data-step="2">
        <h2 id="details-h" tabIndex={-1}>
          {t.detailsHeading}
        </h2>
        <AgeLine ctx={ctx} />
        <p className="chosen">
          <span>
            {t.yourTime}{' '}
            <b data-chosen-time="">
              {chosenSlot === undefined ? '' : slotLabel(chosenSlot.startsAt, lang)}
            </b>
          </span>
          <a href="#time" data-change="">
            {t.changeTime}
          </a>
        </p>
        <TextField f={f} field="name" label={t.name} autoComplete="name" />
        <TextField
          f={f}
          field="tel"
          label={t.mobile}
          hint={t.mobileHint}
          kind="tel"
          autoComplete="tel"
          className="input input--tel"
        />
        {w === undefined ? null : (
          <TextField
            f={f}
            field="patient_no"
            label={w.patientNo}
            optional
            kind="numeric"
            autoComplete="off"
            maxLength={10}
            className="input input--tel input--short"
          />
        )}
        <ChoiceGroup
          f={f}
          field="child"
          legend={t.child}
          row
          choices={[
            { value: 'yes', label: t.yes },
            { value: 'no', label: t.no },
          ]}
        />
        <AgeField ctx={ctx} f={f} underAge={b.problem === 'under_age'} />
        <ChoiceGroup f={f} field="reason" legend={t.reason} choices={reasonChoices(ctx)} />
        {w === undefined ? null : (
          <ChoiceGroup
            f={f}
            field="op"
            legend={w.op}
            row
            optional
            choices={[
              { value: 'yes', label: w.opChoices.yes },
              { value: 'no', label: w.opChoices.no },
              { value: 'unsure', label: w.opChoices.unsure },
            ]}
          />
        )}
        <NoteField f={f} />
        <div className="field">
          <label className="label" htmlFor="b-source">
            {t.source} <span className="optional">{t.optional}</span>
          </label>
          <select className="input" id="b-source" name="source" defaultValue={value(f, 'source')}>
            <option value="">{t.sourceNone}</option>
            {Object.entries(t.sources).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>
        {/* (R92) the referrer's name: shown with script when "another doctor or optometrist
            sent me" is chosen, always without script */}
        {w === undefined ? null : (
          <TextField
            f={f}
            field="ref_name"
            label={w.refName}
            optional
            maxLength={80}
            data={{ 'data-ref': '' }}
          />
        )}
        <Consent f={f} months={config.booking.retention_months} kind="booking" />
        <Trap />
        {/* State 17: on the main page the routine reason never books Dr Ferdousi's time; the
            notice stands in place of the button. Shown by forms.js when the reason is chosen,
            and by the server's 422 without script. */}
        {routineHere ? (
          <div role="status">
            <div
              data-routine=""
              id="routine-notice"
              tabIndex={-1}
              hidden={routineRefused ? undefined : true}
            >
              <RoutineNotice
                ctx={ctx}
                bookable={vm.routineBookable ?? false}
                focus={routineRefused}
              />
            </div>
          </div>
        ) : null}
        <div
          className="btn-row"
          data-submit={routineHere ? '' : undefined}
          hidden={routineRefused ? true : undefined}
        >
          <button className="btn btn--wide" type="submit" data-sending={t.sending}>
            {t.send}
          </button>
        </div>
      </section>
    </form>
  )
}

/** R43, DS-23: on Arabic and Tajik pages, where "ask to be called" is not offered, the
 *  configured sentence for patients abroad and one outlined button to the contact page. */
function AbroadRoute({ ctx }: { ctx: DynamicContext }): ReactElement {
  const { config, lang } = ctx
  return (
    <div className="or">
      <p>{config.booking.abroad_pointer[lang]}</p>
      <a className="btn btn--line" href={paths.abroad(lang)}>
        {dict(lang).home.abroadButton}
      </a>
    </div>
  )
}

export function BookingPage({ ctx, vm }: { ctx: DynamicContext; vm: BookingPageVM }): ReactElement {
  const { lang, config } = ctx
  const t = dict(lang).forms.booking
  const first = vm.mode === 'request_first'
  const cr8 = dict(lang).forms.cr8
  const routinePage = vm.calendar === 'routine'
  return (
    <>
      <h1 id="booking-h">{t.heading}</h1>
      {/* BA-4, R4 (change request booking-number-first-screen; bug cr-2-sit1-functional-1): under
          48rem, where the header hides its call link, the number is in the first screen. */}
      <p className="booking-phone">
        <span>{dict(lang).home.officePhone}</span> <Phone ctx={ctx} />
        <LanguagesLine ctx={ctx} />
      </p>
      <ol className="steps" aria-label={t.steps}>
        {t.stepLabels.map((label, i) => (
          <li key={label} aria-current={i === 0 ? 'step' : undefined} data-step-label={i + 1}>
            <span>{label}</span>
          </li>
        ))}
      </ol>
      <AgeLine ctx={ctx} />
      {first ? (
        <>
          {/* (MK-46, bug cr-8-sit8-functional-5) On /booking/routine/ the routine-visit line, and
              the office's call link when nobody has routine hours, come before anything else. */}
          {routinePage ? (
            <RoutineNotice ctx={ctx} bookable={vm.routineBookable ?? true} here />
          ) : null}
          <div className="notice notice--key" role="status">
            <Icon name="info" />
            <p>
              {vm.requestFirstCause === 'paused' ? (
                config.booking.paused_line[lang]
              ) : (
                <>
                  <b>{t.noneFreeFirst}</b>{' '}
                  {isCoreLang(lang) ? config.booking.request_promise[lang] : null}
                </>
              )}
            </p>
          </div>
          {/* R43, DS-23: Arabic and Tajik pages show the way to the contact page instead. */}
          {isCoreLang(lang) ? (
            <RequestSection ctx={ctx} form={vm.request} />
          ) : (
            <>
              <AbroadRoute ctx={ctx} />
              <CallLine ctx={ctx} />
            </>
          )}
        </>
      ) : (
        <>
          {cr8 === undefined || !isCoreLang(lang) ? null : (
            <div className="known">
              <p>
                {cr8.signIn} <a href={portalPaths.signIn(lang)}>{cr8.signInLink}</a>
              </p>
            </div>
          )}
          {routinePage ? (
            <RoutineNotice ctx={ctx} bookable={vm.routineBookable ?? true} here />
          ) : null}
          {vm.nextFree === null ? null : <NextFree ctx={ctx} slot={vm.nextFree} />}
          {cr8 === undefined || routinePage ? null : (
            <p className="known known--new">{cr8.newPatient}</p>
          )}
          {routinePage && vm.routineBookable === false ? null : <BookingForm ctx={ctx} vm={vm} />}
          {isCoreLang(lang) ? (
            <div className="or">
              <p>{coreDict(lang).forms.booking.or}</p>
              <a className="btn btn--line" href="#request">
                {coreDict(lang).reading.request}
              </a>
            </div>
          ) : (
            <AbroadRoute ctx={ctx} />
          )}
          <CallLine ctx={ctx} />
          {isCoreLang(lang) ? <RequestSection ctx={ctx} form={vm.request} /> : null}
        </>
      )}
      <FormNotices ctx={ctx} />
    </>
  )
}
