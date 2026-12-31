// (cr-8-T28) Booking from the patient page (F17; mockups/patient.fa.html #book, #book-time,
// #book-done; DS-66, DS-72; R67, R72, R91; openapi /portal/book/, /portal/book/confirm/,
// /portal/book/done/). Step 1: who (a tick box for each person on the account, the open one
// ticked), the reason and the optional operation question; never a name or a phone (DS-72).
// Step 2: the routed doctor's times. One person: the next free time as one button, then every
// free time as a choice. Two or more: the nearest times in a row as one button, and a way to
// choose each person's time (DS-66). The confirmation names each person and has no "keep this
// page" line. Every step is a plain form POST and works without script.
// (cr-11-T56) Whom to see on step 1 (R20d, DS-106), the optional question in its closed group (BA-138),
// and the public page's weeks with their list (BA-150, DS-162). While online booking is off in the
// page's language: the number, the hours and the way to booked visits, and no form (BA-148, BA-160,
// DS-192); a form sent just then says that the visit was not booked.
import type { FormCtx } from '../../components/form-parts.js'
import { OptionalGroup } from '../../components/optional-group.js'
import { serviceOn } from '../../components/service.js'
import { PrintButton, VisitSlip } from '../../components/slip.js'
import { Week } from '../../components/slots.js'
import { requestPath, WhomRadios } from '../../components/whom.js'
import {
  nameFor,
  portalPaths,
  fromSlotValue,
  paths,
  tehranDate,
  type PersonCardVM,
  type PortalBookDoneVM,
  type PortalBookVM,
  type SlotVM,
  type Whom,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import type { AreaSummary } from '../../components/context.js'
import { Icon } from '../../components/icons.js'
import { Code, Csrf, OfficeTel, type PortalCtx } from '../../components/portal-chrome.js'
import { hoursLine } from '../../format.js'
import { dayLabel, dayStart, slotLabel, timeLabel } from '../../format-time.js'
import { coreDict, dict } from '../../i18n/index.js'
import { cardRel, Frame, MustChange, reasonName, Summary, usePage, type Page } from './patient.js'
import { Notice } from '../../components/notice.js'

const many = (v: string | string[] | undefined): string[] =>
  v === undefined ? [] : Array.isArray(v) ? v : [v]
const one = (v: string | string[] | undefined): string =>
  typeof v === 'string' ? v : (v?.[0] ?? '')

const whomOf = (vm: PortalBookVM): Whom =>
  vm.whom ?? (one(vm.form.values.whom) === 'optometrist' ? 'optometrist' : 'doctor')

function Steps({ p, at }: { p: Page; at: 0 | 1 }): ReactElement {
  const b = p.t.booking
  return (
    <ol className="steps" aria-label={b.steps}>
      {b.stepLabels.map((label, i) => (
        <li
          key={label}
          className={i < at ? 'is-done' : undefined}
          aria-current={i === at ? 'step' : undefined}
        >
          <span>{label}</span>
        </li>
      ))}
    </ol>
  )
}

/** A problem the server named, said once above the form, taking focus (state 06's rule). */
function BookProblem({ p, vm }: { p: Page; vm: PortalBookVM }): ReactElement | null {
  const b = p.t.booking
  const problem = vm.form.problem
  if (problem === null) return null
  const routine = problem === 'routine'
  // (bug cr-11-sit4-functional-2-02; R20d, BA-99, S8b) The optometrist has no hours or no free time:
  // the number and "ask to be called" stand where the times would, unless call requests are off.
  const noTimes =
    problem === 'routine_by_phone' || (problem === 'no_times' && whomOf(vm) === 'optometrist')
  const call = vm.switches?.call
  const calls = noTimes && call !== 'off' && call !== 'unknown'
  const { cant } = dict(p.lang)
  const warns = routine || noTimes || problem === 'switched_off'
  const text = noTimes
    ? calls
      ? (cant.portalOptometrist ?? cant.optometrist)
      : (cant.portalOptometristOnly ?? cant.optometristOnly)
    : routine
      ? `${b.routineNote} ${b.routinePhone}`
      : problem === 'phone_limit'
        ? b.problems.phone_limit(vm.limited === null ? '' : nameFor(p.lang, vm.limited))
        : problem === 'switched_off'
          ? dict(p.lang).bookingOff.refused
          : b.problems[problem]
  return (
    <Notice
      lang={p.lang}
      kind={warns ? 'warning' : 'error'}
      role={warns ? 'status' : 'alert'}
      focus="problem"
      // eslint-disable-next-line jsx-a11y/no-autofocus -- as the summary (cr-11-sit7-accessibility-2)
      autoFocus
      className="callus"
    >
      <p>
        {text}
        {problem === 'token_reused' ? null : (
          <>
            {' '}
            <OfficeTel ctx={p.ctx} />
          </>
        )}
        {problem === 'token_reused' ? (
          <>
            {' '}
            <a href={portalPaths.portal.visits(p.lang)}>{p.t.booking.seeVisits}</a>
          </>
        ) : null}
      </p>
      {calls ? (
        <div className="btn-row">
          <a className="btn btn--line btn--s" href={requestPath(p.lang, 'optometrist')}>
            {cant.go}
          </a>
        </div>
      ) : null}
    </Notice>
  )
}

function FieldErr({
  p,
  vm,
  field,
  text,
}: {
  p: Page
  vm: PortalBookVM
  field: string
  text?: string | undefined
}) {
  const e = vm.form.errors.find((x) => x.field === field)
  if (e === undefined) return null
  return (
    <p className="error" id={`bk-${field}-e`}>
      <Icon name="stop" />
      {text ?? p.t.errors[e.field]?.[e.code] ?? p.v.t.required}
    </p>
  )
}

function WhoStep({ p, vm }: { p: Page; vm: PortalBookVM }): ReactElement {
  const { t, lang } = p
  const b = t.booking
  const values = vm.form.values
  const sentWho = many(values.who)
  const sent = sentWho.length > 0 || vm.form.errors.length > 0
  const reason = one(values.reason)
  const op = one(values.op)
  const err = (field: string) => vm.form.errors.some((e) => e.field === field)
  const reasons = [
    ...p.areas.map((a) => ({ value: a.id, label: a.name })),
    { value: 'post-op', label: b.reasonPostOp },
    { value: 'other', label: b.reasonOther },
  ]
  const only = vm.people.length === 1 ? vm.people[0] : undefined
  const f: FormCtx = { lang, form: 'booking', prefix: 'bk', values, errors: vm.form.errors }
  const ticked = (c: PersonCardVM) => (sent ? sentWho.includes(String(c.id)) : c.open)
  return (
    <>
      <h1>{b.heading}</h1>
      <Steps p={p} at={0} />
      <Summary p={p} errors={vm.form.errors} prefix="bk" />
      <BookProblem p={p} vm={vm} />
      {vm.people.length === 0 ? (
        <Notice line lang={lang}>
          {t.noPerson} <a href={portalPaths.portal.addPerson(lang)}>{t.addPerson}</a>
        </Notice>
      ) : (
        <form
          data-account=""
          className="form"
          method="post"
          action={portalPaths.portal.book(lang)}
          noValidate
        >
          <Csrf value={vm.chrome.csrf} />
          <fieldset
            className="field"
            id="bk-who"
            tabIndex={err('who') ? -1 : undefined}
            aria-describedby={err('who') ? 'bk-who-h bk-who-e' : 'bk-who-h'}
          >
            <legend className="label">{b.who}</legend>
            <p className="hint" id="bk-who-h">
              {b.whoHint}
            </p>
            <div className="choices">
              {vm.people.map((c) => (
                <label className="choice" key={c.id}>
                  <input
                    type="checkbox"
                    name="who"
                    value={String(c.id)}
                    defaultChecked={ticked(c)}
                    aria-invalid={err('who') ? true : undefined}
                  />
                  <span>
                    <bdi>{nameFor(lang, c)}</bdi>{' '}
                    <span className="small soft">{t.rels[cardRel(c.relationship)]}</span>
                  </span>
                </label>
              ))}
            </div>
            <FieldErr p={p} vm={vm} field="who" />
            <p>
              <a href={portalPaths.portal.addPerson(lang)}>{b.addOther}</a>
            </p>
          </fieldset>
          <WhomRadios
            f={f}
            lang={lang}
            whom={vm.whom}
            legend={only === undefined ? b.whom : b.whomFor(nameFor(lang, only))}
          />
          <fieldset
            className="field for-doctor"
            id="bk-reason"
            tabIndex={err('reason') ? -1 : undefined}
            aria-describedby={err('reason') ? 'bk-reason-e' : undefined}
          >
            <legend className="label">
              {only === undefined ? b.reason : b.reasonFor(nameFor(lang, only))}{' '}
              <span className="optional">{coreDict(lang).forms.request.forDoctor}</span>
            </legend>
            <div className="choices">
              {reasons.map((r) => (
                <label className="choice" key={r.value}>
                  <input
                    type="radio"
                    name="reason"
                    value={r.value}
                    required
                    defaultChecked={reason === r.value}
                  />
                  {r.label}
                </label>
              ))}
            </div>
            <FieldErr p={p} vm={vm} field="reason" />
          </fieldset>
          <OptionalGroup f={f} fields={['op']} words={b.group}>
            <fieldset className="field">
              <legend className="label">
                {b.op} <span className="optional">{t.satisfaction.optional}</span>
              </legend>
              <div className="choices choices--row">
                {(['yes', 'no', 'unsure'] as const).map((k) => (
                  <label className="choice" key={k}>
                    <input type="radio" name="op" value={k} defaultChecked={op === k} />
                    {b.opChoices[k]}
                  </label>
                ))}
              </div>
            </fieldset>
          </OptionalGroup>
          <div className="btn-row">
            <button className="btn btn--wide" type="submit" data-sending={p.v.t.sending}>
              {b.continue}
            </button>
          </div>
        </form>
      )}
    </>
  )
}

/** What step 1 carried into step 2, as hidden fields of every form of step 2. */
function Carried({ vm, who }: { vm: PortalBookVM; who: string[] }): ReactElement {
  const v = vm.form.values
  return (
    <>
      <Csrf value={vm.chrome.csrf} />
      <input type="hidden" name="form_token" value={vm.form.token} />
      {who.map((id) => (
        <input key={id} type="hidden" name="who" value={id} />
      ))}
      <input type="hidden" name="whom" value={whomOf(vm)} />
      {whomOf(vm) === 'optometrist' ? null : (
        <input type="hidden" name="reason" value={one(v.reason)} />
      )}
      {one(v.op) === '' ? null : <input type="hidden" name="op" value={one(v.op)} />}
    </>
  )
}

/** Who, whom and why, as step 1 sent them. */
function Chosen({
  p,
  vm,
  change = false,
}: {
  p: Page
  vm: PortalBookVM
  change?: boolean
}): ReactElement {
  const { t, v, lang } = p
  const names = peopleOf(vm)
    .map((x) => nameFor(lang, x))
    .join(v.t.sep)
  const reason = one(vm.form.values.reason)
  const slots = many(vm.form.values.slot).map(fromSlotValue)
  return (
    <p className="chosen">
      <span>
        <bdi>{names}</bdi>
        {whomOf(vm) === 'optometrist' || reason === '' ? null : ` · ${reasonName(p, { reason })}`}
        {vm.doctor === null ? null : (
          <>
            {' '}
            · <b>{t.withDoctor(vm.doctor.name)}</b>
          </>
        )}
        {/* Not booked: the times that were asked for, which the page can no longer show. */}
        {change
          ? null
          : slots.map((at, i) => (at === null ? null : <b key={i}> · {slotLabel(at, lang)}</b>))}
      </span>
      {change ? <a href={portalPaths.portal.book(lang)}>{t.booking.change}</a> : null}
    </p>
  )
}

/** (BA-148, BA-160, DS-192) Online booking is off in this language, or nobody can say whether it
 *  is on: the number, the hours and, when one is booked, the way to it. No call request. */
function BookingOff({ p, vm }: { p: Page; vm: PortalBookVM }): ReactElement {
  const { lang, ctx } = p
  const b = p.t.booking
  // A confirm that was sent before: it came back with its times (openapi 409 and 503).
  const sent = many(vm.form.values.slot).some((x) => x !== '')
  return (
    <>
      <h1>{b.heading}</h1>
      {sent ? (
        <>
          <BookProblem p={p} vm={{ ...vm, form: { ...vm.form, problem: 'switched_off' } }} />
          <Chosen p={p} vm={vm} />
        </>
      ) : (
        <Notice lang={lang} role="status" line className="callus">
          {dict(lang).bookingOff.text}: <OfficeTel ctx={ctx} />
        </Notice>
      )}
      <p>{`${dict(lang).cant.hours} ${hoursLine(ctx.config, lang)}`}</p>
      {vm.hasBooked === true ? (
        <p>
          {b.stillBooked} <a href={portalPaths.portal.visits(lang)}>{b.visitsLink}</a>
        </p>
      ) : null}
    </>
  )
}

const peopleOf = (vm: PortalBookVM): PersonCardVM[] =>
  many(vm.form.values.who)
    .map((id) => vm.people.find((c) => String(c.id) === id))
    .filter((c): c is PersonCardVM => c !== undefined)

/** The id of a person's time: the first is the field's own. */
const selectId = (i: number): string => (i === 0 ? 'bk-slot' : `bk-slot-${String(i)}`)

/** (DS-196) The selects a refusal is about: those left empty and those that hold a time chosen
 *  twice; all of them when the server refused a time for another reason. */
function atFault(vm: PortalBookVM, count: number): number[] {
  if (!vm.form.errors.some((e) => e.field === 'slot')) return []
  const chosen = many(vm.form.values.slot)
  const all = Array.from({ length: count }, (_, i) => i)
  const wrong = all.filter((i) => {
    const time = chosen[i] ?? ''
    return time === '' || chosen.filter((c) => c === time).length > 1
  })
  return wrong.length > 0 ? wrong : all
}

/** (DS-196, BA-150; bugs cr-11-sit4-functional-2-03, -accessibility-2-7) Two or more people: one
 *  select for each, in the order ticked, with every free time and, at its place, each full or closed
 *  day in the week list's words; under the last the message of a refusal and the last bookable date.
 *  (BA-164) `autoComplete` off, on the form as WebKit reads it there: after Back no time is chosen. */
function EachTime({
  p,
  vm,
  people,
  fault,
}: {
  p: Page
  vm: PortalBookVM
  people: readonly PersonCardVM[]
  fault: readonly number[]
}): ReactElement {
  const { v, lang } = p
  const b = p.t.booking
  const t = dict(lang).forms.booking
  const chosen = many(vm.form.values.slot)
  const days = vm.weeks.flatMap((w) => w.days)
  const last = days.at(-1)
  return (
    <form
      data-account=""
      className="form"
      method="post"
      action={portalPaths.portal.bookConfirm(lang)}
      autoComplete="off"
      noValidate
    >
      <Carried vm={vm} who={many(vm.form.values.who)} />
      <h2>{b.separate}</h2>
      {people.map((c, i) => (
        <div className="field" key={c.id}>
          <label className="label" htmlFor={selectId(i)}>
            {b.timeFor(nameFor(lang, c))}
          </label>
          <select
            className="input"
            id={selectId(i)}
            name="slot"
            required
            defaultValue={chosen[i] ?? ''}
            aria-invalid={fault.includes(i) ? true : undefined}
            aria-describedby={fault.includes(i) ? 'bk-slot-e' : undefined}
          >
            <option value="">{b.choose}</option>
            {days.flatMap((d) => {
              const free = d.state === 'closed' ? [] : d.slots.filter((s) => s.state === 'free')
              return free.length === 0
                ? [
                    <option key={d.date} value={d.date} disabled>
                      {`${dayLabel(dayStart(d), lang)}: ${d.state === 'closed' ? t.closed : (t.noneOpen ?? t.noneFree)}`}
                    </option>,
                  ]
                : free.map((s) => (
                    <option key={s.value} value={s.value}>
                      {slotLabel(s.startsAt, lang)}
                    </option>
                  ))
            })}
          </select>
        </div>
      ))}
      <FieldErr p={p} vm={vm} field="slot" />
      {last === undefined ? null : (
        <p className="hint">{t.far.endCall(dayLabel(dayStart(last), lang))}</p>
      )}
      <div className="btn-row">
        <button className="btn btn--line btn--wide" type="submit" data-sending={v.t.sending}>
          {b.bookEach}
        </button>
      </div>
    </form>
  )
}

function TimeStep({ p, vm }: { p: Page; vm: PortalBookVM }): ReactElement {
  const { t, v, lang } = p
  const b = t.booking
  const who = many(vm.form.values.who)
  const people = peopleOf(vm)
  const names = people.map((x) => nameFor(lang, x)).join(v.t.sep)
  const free: SlotVM[] = vm.weeks
    .flatMap((w) => w.days.flatMap((d) => d.slots))
    .filter((s) => s.state === 'free')
  const first = free[0]
  const confirm = portalPaths.portal.bookConfirm(lang)
  const chosen = many(vm.form.values.slot)
  const pair = vm.pairs[0]
  const alone = people.length <= 1
  // (bug cr-8-sit9-accessibility-3) one person is asked for one time, not "a time for each".
  const slotErr = vm.form.errors.find((e) => e.field === 'slot')
  const slotText = alone && slotErr !== undefined ? b.slotOne : undefined
  const refused = vm.form.errors.length > 0 || vm.form.problem !== null
  const fault = alone ? [] : atFault(vm, people.length)
  return (
    <>
      {/* (bugs cr-8-sit9-accessibility-4, -mobile-3) the step changed: focus on its heading,
          unless a problem or the summary takes it */}
      {/* (bug cr-11-sit9-accessibility-2-1) without the script too */}
      {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the design moves focus to it */}
      <h1 tabIndex={-1} data-focus={refused ? undefined : 'heading'} autoFocus={!refused}>
        {b.timeHeading(names)}
      </h1>
      <Steps p={p} at={1} />
      <BookProblem p={p} vm={vm} />
      <Summary
        p={p}
        errors={vm.form.errors}
        prefix="bk"
        words={slotText === undefined ? undefined : { slot: slotText }}
        to={fault[0] === undefined ? undefined : { slot: selectId(fault[0]) }}
      />
      <Chosen p={p} vm={vm} change />
      {alone ? (
        <>
          {first === undefined ? null : (
            <form data-account="" className="pnext on-dark" method="post" action={confirm}>
              <Carried vm={vm} who={who} />
              <p>
                {b.nextFree}
                <b>{slotLabel(first.startsAt, lang)}</b>
              </p>
              <button
                className="btn"
                type="submit"
                name="slot"
                value={first.value}
                data-sending={v.t.sending}
              >
                {b.takeThis}
              </button>
            </form>
          )}
          {free.length === 0 ? null : (
            <form
              data-account=""
              className="form"
              method="post"
              action={confirm}
              noValidate
              data-weeks=""
            >
              <Carried vm={vm} who={who} />
              <div
                role="group"
                id="bk-slot"
                tabIndex={-1}
                aria-label={b.chooseLegend}
                aria-describedby={slotErr === undefined ? undefined : 'bk-slot-e'}
                className="stack"
              >
                <FieldErr p={p} vm={vm} field="slot" text={slotText} />
                {/* (cr-9-T4, bug cr-8-audience-2-p1-6; DS-66; cr-11-T56, DS-162) account.js shows
                    one week at a time; without script every week stays and the links jump. The
                    patient page offers no call request, so after the last day the office is called. */}
                {vm.weeks.map((w, i) => (
                  <Week
                    key={w.days[0]?.date ?? String(i)}
                    week={w}
                    index={i}
                    weeks={vm.weeks}
                    lang={lang}
                    chosen={chosen[0] ?? ''}
                    whom={whomOf(vm)}
                    callOnly
                    inside
                  />
                ))}
              </div>
              <div className="btn-row">
                <button className="btn btn--wide" type="submit" data-sending={v.t.sending}>
                  {b.bookChosen}
                </button>
              </div>
            </form>
          )}
        </>
      ) : (
        <>
          {pair === undefined ? null : (
            <form data-account="" className="pnext on-dark" method="post" action={confirm}>
              <Carried vm={vm} who={who} />
              {pair.slots.map((s, i) => (
                <input key={`${s}-${String(i)}`} type="hidden" name="slot" value={s} />
              ))}
              <p>
                {b.pairLead}
                <b>{v.dayWithYear(tehranDate(pair.startsAt))}</b>
                <span className="small">
                  {people
                    .map((c, i) => {
                      const s = free.find((x) => x.value === pair.slots[i])
                      return `${nameFor(lang, c)} ${s === undefined ? '' : timeLabel(s.startsAt, lang)}`
                    })
                    .join(v.t.sep)}
                </span>
              </p>
              <button className="btn" type="submit" data-sending={v.t.sending}>
                {b.takePair}
              </button>
            </form>
          )}
          <EachTime p={p} vm={vm} people={people} fault={fault} />
        </>
      )}
    </>
  )
}

export function PortalBookPage({
  ctx,
  vm,
  areas,
}: {
  ctx: PortalCtx
  vm: PortalBookVM
  areas: readonly AreaSummary[]
}): ReactElement {
  const p = usePage(ctx, vm.chrome, areas)
  return (
    <Frame p={p} vm={vm} section="visits" back="book">
      {vm.form.problem === 'switched_off' || !serviceOn(vm, 'booking') ? (
        <BookingOff p={p} vm={vm} />
      ) : vm.step === 'who' ? (
        <WhoStep p={p} vm={vm} />
      ) : (
        <TimeStep p={p} vm={vm} />
      )}
    </Frame>
  )
}

export function PortalBookDonePage({
  ctx,
  vm,
  areas,
}: {
  ctx: PortalCtx
  vm: PortalBookDoneVM
  areas: readonly AreaSummary[]
}): ReactElement {
  const p = usePage(ctx, vm.chrome, areas)
  const { t, v, lang } = p
  const b = t.booking
  const people = [...new Map(vm.visits.map((x) => [x.person.id, x.person])).values()]
  const names = people.map((x) => nameFor(lang, x)).join(v.t.sep)
  return (
    <Frame
      p={p}
      vm={vm}
      section="visits"
      back="visits"
      paper={vm.visits.map((x) => (
        <VisitSlip
          key={x.reference}
          config={ctx.config}
          lang={lang}
          visit={{
            reference: x.reference,
            startsAt: x.startsAt,
            whom: x.doctor.title === 'optometrist' ? 'optometrist' : 'doctor',
            whomName: x.doctor.name,
            patient: nameFor(lang, x.person),
            mustChange: x.mustChange,
          }}
        />
      ))}
    >
      <div className="done-head">
        {/* (bug cr-11-sit7-accessibility-2-2) focus on it, without the script too */}
        {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the design moves focus to it */}
        <h1 tabIndex={-1} data-focus="heading" autoFocus>
          {b.doneHeading(names, vm.visits.length > 1)}
        </h1>
      </div>
      <ul className="stack">
        {vm.visits.map((x) => (
          <li className="pcard" key={x.reference}>
            <p>
              <b>
                {v.dayWithYear(tehranDate(x.startsAt))}
                {v.t.sep}
                {v.time(x.startsAt)}
              </b>
            </p>
            <p>
              <bdi>{nameFor(lang, x.person)}</bdi> · {t.withDoctor(x.doctor.name)}
            </p>
            <p className="small">
              {b.reference} <Code>{v.reference(x.reference)}</Code>
            </p>
            {/* (openapi 1.27.10, R33b) The office closed the day meanwhile. */}
            {x.mustChange === true ? <MustChange p={p} /> : null}
          </li>
        ))}
      </ul>
      <p className="small">{ctx.config.office.address[lang]}</p>
      <p className="small">
        {b.officePhone} <OfficeTel ctx={ctx} />
      </p>
      {people.map((x) => (
        <p className="narrow" key={x.id}>
          {b.doneIn(nameFor(lang, x))}
        </p>
      ))}
      <p className="narrow">{b.noSms}</p>
      <div className="btn-row">
        <a className="btn" href={portalPaths.portal.visits(lang)}>
          {b.seeVisits}
        </a>
        <PrintButton lang={lang} />
        <a className="btn btn--line" href={paths.office(lang)}>
          {t.directions}
        </a>
      </div>
    </Frame>
  )
}
