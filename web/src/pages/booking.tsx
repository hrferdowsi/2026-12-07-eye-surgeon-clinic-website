// The booking page (design-spec S8, S9, S11, F4; states 03, 04, 06, 07, 10; openapi.yaml
// /booking/): one POST form holding every week of times and the details, usable as one long form
// without script; forms.js shows it as two steps and one week at a time.
// (cr-8-T20; R71, R92; F4's cr-8 note; DS-70, DS-84) Step 1: the sign-in offer above the next free
// time and the new-patient line under it. Step 2: the optional patient number, the check-up reason,
// the optional operation question, "another doctor or optometrist sent me" with an optional name.
// (cr-11-T18; R20d, DS-105, DS-106, DS-164) Whom to see comes first, as two links: /booking/ holds
// Dr Ferdousi's times, /booking/routine/ the optometrist's, who asks for no reason. The call request
// is a page of its own: the panel under the times links to it once.
import {
  fromSlotValue,
  paths,
  portalPaths,
  type BookingPageVM,
  type DayVM,
  type Lang,
  type SlotVM,
  type WeekVM,
  type Whom,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { CallTheOffice, CantFind, OfficeHours, secondAction } from '../components/cant-find.js'
import { Closed, Refused, sentBack } from '../components/closed.js'
import { Branch } from '../components/drawings.js'
import {
  ChoiceGroup,
  Consent,
  DangerNotice,
  EmailField,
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
import { EnglishName, NamePair } from '../components/name-pair.js'
import { OptionalGroup } from '../components/optional-group.js'
import { PhoneField, officePhone } from '../components/phone-field.js'
import { AgeLine } from '../components/reading.js'
import { digits, formatPhone, telHref } from '../format.js'
import { dayLabel, dayStart, slotLabel, timeLabel, weekRange } from '../format-time.js'
import { coreDict, dict } from '../i18n/index.js'
import { isCoreLang } from '../i18n/langs.js'
import type { DynamicContext } from './dynamic-context.js'
import { FormNotices, reasonChoices } from './request.js'
import { Notice } from '../components/notice.js'
import { serviceOn, withSwitches } from '../components/service.js'
import { Weeks, weekHeadId } from '../components/weeks.js'
import { WhomLinks, bookingPath, requestPath } from '../components/whom.js'

const whomOf = (vm: BookingPageVM): Whom => (vm.calendar === 'routine' ? 'optometrist' : 'doctor')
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

/** Dr Ferdousi in the Arabic and Tajik pages, which offer no other calendar (R20d). */
const DOCTOR = { ar: 'الدكتور فردوسي', tg: 'Духтур Фирдавсӣ' } as const

/** (cr-11-T120, MK-93) A closed day says whose closure it is, and never why. */
const closedLine =
  (lang: Lang, whom: Whom) =>
  (day: DayVM): string => {
    const t = dict(lang).forms.booking
    if (day.closedBy !== 'doctor') return t.closedLine
    return t.closedDoctor(isCoreLang(lang) ? coreDict(lang).forms.whom[whom].name : DOCTOR[lang])
  }

function Day({
  day,
  lang,
  chosen,
  whom,
}: {
  day: DayVM
  lang: Lang
  chosen: string
  whom: Whom
}): ReactElement {
  const t = dict(lang).forms.booking
  const label = dayLabel(dayStart(day), lang)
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
        <p>{closedLine(lang, whom)(day)}</p>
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
  weeks,
  lang,
  chosen,
  whom,
  callOnly,
}: {
  week: WeekVM
  index: number
  weeks: readonly WeekVM[]
  lang: Lang
  chosen: string
  whom: Whom
  callOnly: boolean
}): ReactElement {
  const t = dict(lang).forms.booking
  const id = `week-${String(index + 1)}`
  return (
    <div className="week-block" id={id} data-week={index}>
      <div className="week-head">
        <h2 id={weekHeadId(index)} tabIndex={-1}>
          <small>{t.orAnother}</small>
          {t.week(weekRange(week.days, lang))}
        </h2>
        <div className="pager">
          {index > 0 ? (
            <a className="btn btn--line btn--s" href={`#week-${String(index)}`} data-pager="prev">
              {t.earlier}
            </a>
          ) : null}
          {index < weeks.length - 1 ? (
            <a
              className="btn btn--line btn--s"
              href={`#week-${String(index + 2)}`}
              data-pager="next"
            >
              {t.later}
            </a>
          ) : null}
        </div>
        {index === 0 ? (
          <Weeks weeks={weeks} lang={lang} closedBy={closedLine(lang, whom)} callOnly={callOnly} />
        ) : null}
      </div>
      <div className="days">
        {week.days.map((d) => (
          <Day key={d.date} day={d} lang={lang} chosen={chosen} whom={whom} />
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
        <b>
          {when}
          {NEXT_FREE_LABEL[ctx.lang] ? <span>{` ${dict(ctx.lang).tehranTime}`}</span> : null}
        </b>
      </p>
      <a className="btn" href={`#${slotId(slot.value)}`} data-choose={slot.value}>
        {t.chooseThis}
        <Icon name="chev" />
      </a>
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
          <DangerNotice lang={lang} focus="taken">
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
        <DangerNotice lang={lang} focus="problem">
          <p>
            <b>{t.booking.phoneLimit}</b> {t.notice.failed}{' '}
            <a href={telHref(config.office.phone)}>
              <bdi dir="ltr">{formatPhone(config.office.phone, lang)}</bdi>
            </a>
          </p>
        </DangerNotice>
      )
    case 'token_reused':
      return (
        <DangerNotice lang={lang} focus="problem">
          <p>
            <b>{t.booking.tokenReused}</b>{' '}
            {b.earlierViewKey === null ? null : (
              <a href={paths.bookingDone(lang, b.earlierViewKey)}>{t.booking.tokenReusedLink}</a>
            )}
          </p>
        </DangerNotice>
      )
    // (R91; openapi.yaml Q5) A page from before cr-11 sent the routine reason to Dr Ferdousi's
    // calendar: the optometrist's times are one link away.
    case 'routine': {
      const w = t.cr8
      return w === undefined ? null : (
        <Notice lang={lang} kind="warning" focus="problem">
          <p>{w.routineNote}</p>
          <div className="btn-row">
            <a className="btn btn--s" href={bookingPath(lang, 'optometrist')}>
              {w.routineTimes}
            </a>
          </div>
        </Notice>
      )
    }
    case 'failed':
      return (
        <DangerNotice lang={lang} focus="problem">
          <p>
            {t.notice.failed}{' '}
            <a href={telHref(config.office.phone)}>
              <bdi dir="ltr">{formatPhone(config.office.phone, lang)}</bdi>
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
            {isCoreLang(lang) && serviceOn(ctx, 'call') ? (
              <a className="btn btn--line" href={requestPath(lang)}>
                {coreDict(lang).reading.request}
              </a>
            ) : null}
            <a className="btn btn--line" href={telHref(config.office.phone)}>
              <Icon name="phone" />
              <bdi dir="ltr">{formatPhone(config.office.phone, lang)}</bdi>
            </a>
          </div>
        </>
      ) : null}
    </div>
  )
}

/** The fields of the optional group, in the order of R20e. */
const OPTIONAL = [
  'patient_no',
  'op',
  'email',
  'first_en',
  'last_en',
  'note',
  'source',
  'ref_name',
] as const

/** `closed`: booking went off, or its state could not be read, before this form was sent. The page
 *  has no times then: the warning, then everything that was typed, and no way to send it. */
function BookingForm({
  ctx,
  vm,
  closed = false,
}: {
  ctx: DynamicContext
  vm: BookingPageVM
  closed?: boolean
}): ReactElement {
  const { lang, config } = ctx
  const t = dict(lang).forms.booking
  const b = vm.booking
  const f: FormCtx = {
    lang,
    form: 'booking',
    prefix: 'b',
    values: b.values,
    errors: b.errors,
    phone: officePhone(config, lang),
  }
  const chosen = value(f, 'slot')
  const chosenAt =
    vm.weeks.flatMap((w) => w.days.flatMap((d) => d.slots)).find((s) => s.value === chosen)
      ?.startsAt ?? (closed ? fromSlotValue(chosen) : null)
  const w = dict(lang).forms.cr8
  // (cr-11-T27, R101) The number this device remembered, unless something else was sent.
  const kept = b.values.patient_no === undefined ? (vm.rememberedNumber ?? null) : null
  const known = kept === null ? f : { ...f, values: { ...f.values, patient_no: kept } }
  const whom = whomOf(vm)
  // "Saturday 12 December, 16:30, with Dr Ferdousi" (DS-107); forms.js adds the same words.
  const withThem = isCoreLang(lang) ? coreDict(lang).forms.whom[whom].withThem : ''
  return (
    <form
      className="booking"
      method="post"
      // (bug cr-8-sit2-functional-3) Each calendar's page posts to itself (openapi 1.9.0).
      action={bookingPath(lang, whom)}
      noValidate
      data-form-region="booking"
      data-closed={closed ? '' : undefined}
      aria-labelledby="booking-h"
    >
      {closed ? <Refused ctx={ctx} sentence={dict(lang).bookingOff.refused} /> : null}
      <Token token={b.token} />
      <input type="hidden" name="calendar" value={vm.calendar ?? 'main'} />
      {/* The optometrist's page asks for no reason; the server sets this one there itself (Q5). */}
      {whom === 'optometrist' ? <input type="hidden" name="reason" value="routine" /> : null}
      <ErrorSummary f={f} />
      <Problem ctx={ctx} vm={vm} f={f} />
      {closed ? (
        <input type="hidden" name="slot" value={chosen} />
      ) : (
        <section className="step" id="time" aria-labelledby="week-1-h" data-step="1">
          {vm.weeks.map((w, i) => (
            <Week
              key={i}
              week={w}
              index={i}
              weeks={vm.weeks}
              lang={lang}
              chosen={chosen}
              whom={whom}
              callOnly={secondAction(ctx, whom) === null}
            />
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
          <div className="sticky-next on-dark" role="status">
            <p data-chosen={t.yourChoice}>{t.chosenPrompt}</p>
            <a className="btn" href="#details" data-continue="">
              {t.continue}
              <Icon name="chev" />
            </a>
          </div>
        </section>
      )}
      <section className="step form" id="details" aria-labelledby="details-h" data-step="2">
        <h2 id="details-h" tabIndex={-1}>
          {t.detailsHeading}
        </h2>
        <AgeLine ctx={ctx} />
        {closed && chosenAt === null ? null : (
          <p className="chosen">
            <span>
              {t.yourTime}{' '}
              <b data-chosen-time={withThem}>
                {chosenAt === null ? '' : slotLabel(chosenAt, lang) + withThem}
              </b>
            </span>
            {closed ? null : (
              <a href="#time" data-change="">
                {t.changeTime}
              </a>
            )}
          </p>
        )}
        <NamePair f={f} />
        <PhoneField f={f} config={config} opens={vm.phoneCountry} more={t.mobileMore} keep />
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
        {whom === 'optometrist' ? null : (
          <ChoiceGroup f={f} field="reason" legend={t.reason} choices={reasonChoices(ctx)} />
        )}
        <OptionalGroup f={known} fields={OPTIONAL} words={t.group}>
          {w === undefined ? null : (
            <TextField
              f={known}
              field="patient_no"
              label={w.patientNo}
              {...(kept === null || !isCoreLang(lang)
                ? {}
                : {
                    hint: w.patientNoKept,
                    hintLink: { href: portalPaths.signIn(lang), words: w.signInLink },
                  })}
              optional
              kind="numeric"
              autoComplete="off"
              maxLength={10}
              className="input input--tel input--short"
            />
          )}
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
          <EmailField f={f} />
          <EnglishName f={f} grouped />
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
        </OptionalGroup>
        <Consent f={f} months={config.booking.retention_months} kind="booking" />
        <Trap />
        {closed ? null : (
          <div className="btn-row">
            <button className="btn btn--wide" type="submit" data-sending={t.sending}>
              {t.send}
            </button>
          </div>
        )}
      </section>
    </form>
  )
}

/** State 03 (R25d, R26a): no time of Dr Ferdousi is free, or booking is paused for today. The call
 *  link and the second action are the page's main action. */
function NoTimes({ ctx, vm }: { ctx: DynamicContext; vm: BookingPageVM }): ReactElement {
  const { lang, config } = ctx
  const t = dict(lang)
  const to = secondAction(ctx, whomOf(vm))
  return (
    <div className="stack">
      <Notice lang={lang} role="status">
        <p>
          {vm.requestFirstCause === 'paused' ? (
            // (cr-11-T123, R26a) That line invites a Persian or English reader to leave a number.
            isCoreLang(lang) && to === null ? (
              `${t.bookingOff.text}.`
            ) : (
              config.booking.paused_line[lang]
            )
          ) : (
            <>
              <b>{t.forms.booking.noneFreeFirst}</b> {to === null ? t.cant.callOnly : t.cant.ways}
            </>
          )}
        </p>
      </Notice>
      <CallTheOffice ctx={ctx} />
      <OfficeHours ctx={ctx} />
      {to === null ? null : (
        <div className="btn-row">
          <a className="btn" href={to}>
            {t.cant.go}
          </a>
        </div>
      )}
    </div>
  )
}

/** (cr-11-T123; BA-148, MK-86, DS-190) `/booking/` and `/booking/routine/` while online booking is off
 *  in the page's language, or while nobody can say whether it is: the message, the number, the hours,
 *  the second action, and the way to a booking already made. */
function BookingClosed({ ctx }: { ctx: DynamicContext }): ReactElement {
  const { lang } = ctx
  const t = dict(lang)
  const to = secondAction(ctx)
  const [before, link, after] = t.bookingOff.existing
  return (
    <div className="closed closed--page">
      <Closed ctx={ctx} service="booking" sentence={`${t.bookingOff.text}.`}>
        {to === null ? null : (
          <div className="btn-row">
            <a className="btn btn--line" href={to}>
              {t.cant.go}
            </a>
          </div>
        )}
        <p className="small">
          {before}
          <a href={paths.check(lang)}>{link}</a>
          {after}
        </p>
      </Closed>
    </div>
  )
}

export function BookingPage({
  ctx: page,
  vm,
}: {
  ctx: DynamicContext
  vm: BookingPageVM
}): ReactElement {
  const ctx = withSwitches(page, vm.switches)
  const { lang } = ctx
  const t = dict(lang).forms.booking
  const cr8 = dict(lang).forms.cr8
  const whom = whomOf(vm)
  const paused = vm.mode === 'request_first' && vm.requestFirstCause === 'paused'
  if (vm.booking.problem === 'switched_off' || !serviceOn(ctx, 'booking'))
    return (
      <>
        <h1 id="booking-h">{t.heading}</h1>
        {sentBack(vm.booking.values) ? (
          <BookingForm ctx={ctx} vm={vm} closed />
        ) : (
          <BookingClosed ctx={ctx} />
        )}
      </>
    )
  const none =
    vm.mode === 'request_first' || (whom === 'optometrist' && vm.routineBookable === false)
  return (
    <>
      <h1 id="booking-h">{t.heading}</h1>
      {/* BA-4, R4 (change request booking-number-first-screen; bug cr-2-sit1-functional-1): under
          48rem, where the header hides its call link, the number is in the first screen. */}
      <p className="booking-phone">
        <span>{dict(lang).home.officePhone}</span> <Phone ctx={ctx} />
        <LanguagesLine ctx={ctx} />
      </p>
      {/* data-offer: what forms.js takes away when a send is refused because booking went off */}
      <ol className="steps" aria-label={t.steps} data-offer="">
        {t.stepLabels.map((label, i) => (
          <li key={label} aria-current={i === 0 ? 'step' : undefined} data-step-label={i + 1}>
            <span>{label}</span>
          </li>
        ))}
      </ol>
      <AgeLine ctx={ctx} />
      {isCoreLang(lang) ? <WhomLinks lang={lang} current={whom} /> : null}
      {none ? (
        whom === 'optometrist' && !paused ? (
          <CantFind ctx={ctx} whom={whom} none />
        ) : (
          <NoTimes ctx={ctx} vm={vm} />
        )
      ) : (
        <>
          {cr8 === undefined || !isCoreLang(lang) ? null : (
            <div className="known">
              <p>
                {cr8.signIn} <a href={portalPaths.signIn(lang)}>{cr8.signInLink}</a>
              </p>
            </div>
          )}
          {vm.nextFree === null ? null : <NextFree ctx={ctx} slot={vm.nextFree} />}
          {cr8 === undefined ? null : <p className="known known--new">{cr8.newPatient}</p>}
          <BookingForm ctx={ctx} vm={vm} />
          <CantFind ctx={ctx} whom={whom} />
        </>
      )}
      <FormNotices ctx={ctx} />
    </>
  )
}
