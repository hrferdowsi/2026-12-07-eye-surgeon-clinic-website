// (cr-8-T28) Booking from the patient page (F17; mockups/patient.fa.html #book, #book-time,
// #book-done; DS-66, DS-72; R67, R72, R91; openapi /portal/book/, /portal/book/confirm/,
// /portal/book/done/). Step 1: who (a tick box for each person on the account, the open one
// ticked), the reason and the optional operation question; never a name or a phone (DS-72).
// Step 2: the routed doctor's times. One person: the next free time as one button, then every
// free time as a choice. Two or more: the nearest times in a row as one button, and a way to
// choose each person's time (DS-66). The confirmation names each person and has no "keep this
// page" line. Every step is a plain form POST and works without script.
import { PrintButton, VisitSlip } from '../../components/slip.js'
import {
  portalPaths,
  paths,
  tehranDate,
  type PersonCardVM,
  type PortalBookDoneVM,
  type PortalBookVM,
  type SlotVM,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import type { AreaSummary } from '../../components/context.js'
import { Icon } from '../../components/icons.js'
import { Code, Csrf, OfficeTel, type PortalCtx } from '../../components/portal-chrome.js'
import { dayLabel, slotLabel, timeLabel, weekRange } from '../../format-time.js'
import { dict } from '../../i18n/index.js'
import { cardRel, Frame, fullName, reasonName, Summary, usePage, type Page } from './patient.js'
import { Notice } from '../../components/notice.js'

const many = (v: string | string[] | undefined): string[] =>
  v === undefined ? [] : Array.isArray(v) ? v : [v]
const one = (v: string | string[] | undefined): string =>
  typeof v === 'string' ? v : (v?.[0] ?? '')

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
  const routine = problem === 'routine' || problem === 'routine_by_phone'
  const text = routine
    ? `${b.routineNote} ${b.routinePhone}`
    : problem === 'phone_limit'
      ? b.problems.phone_limit(vm.limited === null ? '' : fullName(vm.limited))
      : b.problems[problem]
  return (
    <Notice
      lang={p.lang}
      kind={routine ? 'warning' : 'error'}
      role={routine ? 'status' : 'alert'}
      focus="problem"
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
    { value: 'routine', label: b.reasonRoutine },
    { value: 'post-op', label: b.reasonPostOp },
    { value: 'other', label: b.reasonOther },
  ]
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
                    <bdi>{fullName(c)}</bdi>{' '}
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
          <fieldset
            className="field"
            id="bk-reason"
            tabIndex={err('reason') ? -1 : undefined}
            aria-describedby={err('reason') ? 'bk-reason-e' : undefined}
          >
            <legend className="label">{b.reason}</legend>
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
      <input type="hidden" name="reason" value={one(v.reason)} />
      {one(v.op) === '' ? null : <input type="hidden" name="op" value={one(v.op)} />}
    </>
  )
}

function TimeStep({ p, vm }: { p: Page; vm: PortalBookVM }): ReactElement {
  const { t, v, lang } = p
  const b = t.booking
  const who = many(vm.form.values.who)
  const people = who
    .map((id) => vm.people.find((c) => String(c.id) === id))
    .filter((c): c is PersonCardVM => c !== undefined)
  const names = people.map(fullName).join(v.t.sep)
  const free: SlotVM[] = vm.weeks
    .flatMap((w) => w.days.flatMap((d) => d.slots))
    .filter((s) => s.state === 'free')
  const first = free[0]
  const confirm = portalPaths.portal.bookConfirm(lang)
  const reason = reasonName(p, { reason: one(vm.form.values.reason) })
  const chosen = many(vm.form.values.slot)
  const pair = vm.pairs[0]
  const alone = people.length <= 1
  // (bug cr-8-sit9-accessibility-3) one person is asked for one time, not "a time for each".
  const slotErr = vm.form.errors.find((e) => e.field === 'slot')
  const slotText = alone && slotErr !== undefined ? b.slotOne : undefined
  const refused = vm.form.errors.length > 0 || vm.form.problem !== null
  const weeks = vm.weeks.filter((w) => w.days.some((d) => d.slots.some((s) => s.state === 'free')))
  const pub = dict(lang).forms.booking
  return (
    <>
      {/* (bugs cr-8-sit9-accessibility-4, -mobile-3) the step changed: focus on its heading,
          unless a problem or the summary takes it */}
      <h1 tabIndex={-1} data-focus={refused ? undefined : 'heading'}>
        {b.timeHeading(names)}
      </h1>
      <Steps p={p} at={1} />
      <BookProblem p={p} vm={vm} />
      <Summary
        p={p}
        errors={vm.form.errors}
        prefix="bk"
        words={slotText === undefined ? undefined : { slot: slotText }}
      />
      <p className="chosen">
        <span>
          <bdi>{names}</bdi> · {reason}
          {vm.doctor === null ? null : (
            <>
              {' '}
              · <b>{t.withDoctor(vm.doctor.name)}</b>
            </>
          )}
        </span>
        <a href={portalPaths.portal.book(lang)}>{b.change}</a>
      </p>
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
              <h2 id="bk-slot-h">{b.chooseLegend}</h2>
              <div
                role="group"
                id="bk-slot"
                tabIndex={-1}
                aria-labelledby="bk-slot-h"
                aria-describedby={slotErr === undefined ? undefined : 'bk-slot-e'}
                className="stack"
              >
                <FieldErr p={p} vm={vm} field="slot" text={slotText} />
                {/* (cr-9-T4, bug cr-8-audience-2-p1-6; DS-66, patient.fa.html#book-time) one
                    block per week with "Earlier week" and "Later week": account.js shows one
                    week at a time; without script every week stays, the links jump. */}
                {weeks.map((w, i) => (
                  <div
                    className="stack pweek"
                    id={`bk-week-${String(i + 1)}`}
                    data-pweek={i}
                    key={w.days[0]?.date ?? String(i)}
                  >
                    <div className="week-head">
                      <h3 id={`bk-week-${String(i + 1)}-h`}>{pub.week(weekRange(w.days, lang))}</h3>
                      <div className="pager">
                        {i > 0 ? (
                          <a
                            className="btn btn--line btn--s"
                            href={`#bk-week-${String(i)}`}
                            data-pager="prev"
                          >
                            {pub.earlier}
                          </a>
                        ) : null}
                        {i < weeks.length - 1 ? (
                          <a
                            className="btn btn--line btn--s"
                            href={`#bk-week-${String(i + 2)}`}
                            data-pager="next"
                          >
                            {pub.later}
                          </a>
                        ) : null}
                      </div>
                    </div>
                    {w.days
                      .filter((d) => d.slots.some((s) => s.state === 'free'))
                      .map((d) => (
                        <fieldset className="field" key={d.date}>
                          <legend className="label">
                            {dayLabel(d.slots[0]?.startsAt ?? `${d.date}T12:00:00Z`, lang)}
                          </legend>
                          <div className="choices choices--row">
                            {d.slots
                              .filter((s) => s.state === 'free')
                              .map((s) => (
                                <label className="choice" key={s.value}>
                                  <input
                                    type="radio"
                                    name="slot"
                                    value={s.value}
                                    required
                                    defaultChecked={chosen.includes(s.value)}
                                  />
                                  <span>{timeLabel(s.startsAt, lang)}</span>
                                </label>
                              ))}
                          </div>
                        </fieldset>
                      ))}
                  </div>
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
                      return `${fullName(c)} ${s === undefined ? '' : timeLabel(s.startsAt, lang)}`
                    })
                    .join(v.t.sep)}
                </span>
              </p>
              <button className="btn" type="submit" data-sending={v.t.sending}>
                {b.takePair}
              </button>
            </form>
          )}
          <form data-account="" className="form" method="post" action={confirm} noValidate>
            <Carried vm={vm} who={who} />
            <h2>{b.separate}</h2>
            {people.map((c, i) => (
              <div className="field" key={c.id}>
                <label className="label" htmlFor={i === 0 ? 'bk-slot' : `bk-slot-${String(i)}`}>
                  {b.timeFor(fullName(c))}
                </label>
                <select
                  className="input"
                  id={i === 0 ? 'bk-slot' : `bk-slot-${String(i)}`}
                  name="slot"
                  required
                  defaultValue={chosen[i] ?? ''}
                >
                  <option value="">{b.choose}</option>
                  {free.map((s) => (
                    <option key={s.value} value={s.value}>
                      {slotLabel(s.startsAt, lang)}
                    </option>
                  ))}
                </select>
              </div>
            ))}
            <FieldErr p={p} vm={vm} field="slot" />
            <div className="btn-row">
              <button className="btn btn--line btn--wide" type="submit" data-sending={v.t.sending}>
                {b.bookEach}
              </button>
            </div>
          </form>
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
      {vm.step === 'who' ? <WhoStep p={p} vm={vm} /> : <TimeStep p={p} vm={vm} />}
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
  const names = people.map(fullName).join(v.t.sep)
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
            patient: fullName(x.person),
          }}
        />
      ))}
    >
      <div className="done-head">
        <h1 tabIndex={-1} data-focus="heading">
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
              <bdi>{fullName(x.person)}</bdi> · {t.withDoctor(x.doctor.name)}
            </p>
            <p className="small">
              {b.reference} <Code>{v.reference(x.reference)}</Code>
            </p>
          </li>
        ))}
      </ul>
      <p className="small">{ctx.config.office.address[lang]}</p>
      <p className="small">
        {b.officePhone} <OfficeTel ctx={ctx} />
      </p>
      {people.map((x) => (
        <p className="narrow" key={x.id}>
          {b.doneIn(fullName(x))}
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
