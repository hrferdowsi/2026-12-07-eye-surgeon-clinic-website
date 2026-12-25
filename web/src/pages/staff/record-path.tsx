// (cr-8-T36) The record's surgical pathway section (F15, S54, DS-85; R93 to R95; staff.fa.html
// #rec-path): the stages in order with the current one said in words, the dated history, the
// proposed check-ups marked booked or not, and the "next step" box with its who-sees line (DS-73).
// The doctor and the admin change the stage and the next step (`canSet`); the assistant reads.
// Staff words; never shown to the patient (MK-47). Plain POST forms that work without script; a
// refused one comes back with its summary, which takes focus.
import {
  instantOf,
  jalaliOf,
  portalPaths,
  type FollowUpVM,
  type PathwayStage,
  type RecordSection,
  type StaffRecordVM,
  type TehranDate,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Icon } from '../../components/icons.js'
import { visitsDict, type VisitsDict } from '../../i18n/visits.js'
import { Csrf, FieldErr, Input, Summary, fid, invalid, val, type StaffForm } from './parts.js'
import { useStaff, type StaffView } from './view.js'

/** (cr-9-T4, DS-90, BA-85, MK-50; bug cr-8-sit10-mobile-7) Which check-up it is: a post-op one
 *  by its interval, one the doctor asked for "Asked for by the doctor", one that fits no interval
 *  "After the operation". With `withDate` ("Check-ups due") only the four interval names carry the
 *  operation's date, as part of the name; its year only when the operation was in another year
 *  of that page's calendar. The view model carries no "today" (web never reads the clock), so the
 *  year is compared with the check-up's own due date, which is within 14 days of today on that
 *  list (overdue ones included; the contract gap is in the report). */
export function checkupName(
  s: StaffView,
  w: VisitsDict,
  x: Pick<FollowUpVM, 'kind' | 'dueOn' | 'interval' | 'operatedOn'>,
  withDate: boolean,
  /** (cr-9-T8, bug cr-9-functional-1) today's Tehran date (`StaffFollowUpsVM.today`); the
   *  check-up's due date stands in only when an older answer leaves it out. */
  today?: TehranDate,
): string {
  if (x.kind === 'requested') return w.path.kinds.requested
  const interval = x.interval ?? null
  if (interval === null) return w.path.kinds.post_op
  const name = w.path.intervals[interval]
  const op = x.operatedOn ?? null
  if (!withDate || op === null) return name
  const yearOf = (d: TehranDate) => (s.lang === 'fa' ? jalaliOf(d).year : Number(d.slice(0, 4)))
  const date = yearOf(op) === yearOf(today ?? x.dueOn) ? s.shortDay(instantOf(op)) : s.date(op)
  return w.path.ofOperation(name, date)
}

type Path = Extract<RecordSection, { section: 'path' }>
const STAGES: readonly Exclude<PathwayStage, 'none'>[] = [
  'consultation',
  'recommended',
  'surgery_booked',
  'operated',
  'follow_up_done',
]

/** Three date fields in the page's calendar (P16): day, month, year. */
function DateFields({
  f,
  legend,
  date,
}: {
  f: StaffForm
  legend: string
  date: TehranDate | null
}): ReactElement {
  const s = useStaff()
  const w = visitsDict(s.lang)
  const sent = f.errors.length > 0 || Object.keys(f.values).length > 0
  const parts =
    date === null
      ? null
      : s.lang === 'fa'
        ? jalaliOf(date)
        : {
            year: Number(date.slice(0, 4)),
            month: Number(date.slice(5, 7)),
            day: Number(date.slice(8, 10)),
          }
  const field = (k: 'year' | 'month' | 'day', size: number) => (
    <div className="field">
      <label className="label small" htmlFor={fid(f, k)}>
        {w.path[k]}
      </label>
      <input
        className="input"
        id={fid(f, k)}
        name={k}
        inputMode="numeric"
        autoComplete="off"
        maxLength={size}
        defaultValue={sent ? val(f, k) : parts === null ? '' : s.n(parts[k])}
        {...invalid(f, k)}
      />
      <FieldErr f={f} field={k} />
    </div>
  )
  return (
    <fieldset className="field">
      <legend className="label">{legend}</legend>
      <div className="date3">
        {field('day', 2)}
        {field('month', 2)}
        {field('year', 4)}
      </div>
    </fieldset>
  )
}

/** The stage form (doctor, admin): stage, operation date, place, operation. */
function StageForm({
  vm,
  body,
  w,
  current,
}: {
  vm: StaffRecordVM
  body: Path
  w: VisitsDict
  current: PathwayStage
}): ReactElement {
  const s = useStaff()
  const values = body.form.values as Record<string, unknown>
  // The 422 of the next-step form carries `op`; every other refused form here is the stage's.
  const mine = !('op' in values)
  const f: StaffForm = {
    prefix: 'sp',
    values: mine ? body.form.values : {},
    errors: mine ? body.form.errors : [],
    messages: w.path.errors,
  }
  const last = body.events[0]
  const stage = f.errors.length > 0 ? val(f, 'stage') : current
  const place = f.errors.length > 0 ? val(f, 'place') : (last?.place ?? '')
  const hospitals = s.config.portal.hospitals
  return (
    <form
      className="write"
      method="post"
      action={portalPaths.staff.section(s.lang, vm.patient.id, 'path')}
      noValidate
      data-staff-action=""
      data-row="stage"
      aria-labelledby="sp-f"
    >
      <Csrf value={vm.chrome.csrf} />
      <h3 id="sp-f">{w.path.save}</h3>
      <Summary f={f} />
      <div className="field">
        <label className="label" htmlFor="sp-stage">
          {w.path.stage}
        </label>
        <select
          className="input"
          id="sp-stage"
          name="stage"
          required
          defaultValue={stage}
          {...invalid(f, 'stage')}
        >
          <option value="none">{w.path.notOn}</option>
          {STAGES.map((k) => (
            <option key={k} value={k}>
              {s.t.patients.stages[k]}
            </option>
          ))}
        </select>
        <FieldErr f={f} field="stage" />
      </div>
      <DateFields f={f} legend={w.path.date} date={last?.surgeryDate ?? null} />
      <div className="field">
        <label className="label" htmlFor="sp-place">
          {w.path.place}
        </label>
        <select
          className="input"
          id="sp-place"
          name="place"
          defaultValue={place}
          {...invalid(f, 'place')}
        >
          <option value="">{w.path.choose}</option>
          {body.hospitals.map((k) => (
            <option key={k} value={k}>
              {hospitals.find((h) => h.key === k)?.[s.lang] ?? k}
            </option>
          ))}
        </select>
        <FieldErr f={f} field="place" />
      </div>
      <Input
        f={f}
        field="procedure"
        label={w.path.procedure}
        optional={w.optional}
        maxLength={120}
        fallback={last?.procedure ?? ''}
      />
      <div className="btn-row">
        <button className="btn" type="submit" data-sending={s.t.sending}>
          {w.path.save}
        </button>
      </div>
    </form>
  )
}

/** "Next step" on the patient's page (R95): a date and the doctor's words; set or clear. */
function NextStep({ vm, body, w }: { vm: StaffRecordVM; body: Path; w: VisitsDict }): ReactElement {
  const s = useStaff()
  const values = body.form.values as Record<string, unknown>
  const mine = 'op' in values
  const f: StaffForm = {
    prefix: 'ns',
    values: mine ? body.form.values : {},
    errors: mine ? body.form.errors : [],
    messages: w.path.errors,
  }
  const noteErr = invalid(f, 'note')
  const open = body.followUps.find((x) => x.kind === 'requested' && x.booking === null)
  const action = portalPaths.staff.nextStep(s.lang, vm.patient.id)
  return (
    <section className="stack" aria-labelledby="ns-h" data-row="next">
      <h2 id="ns-h">{w.path.next}</h2>
      {open === undefined ? null : <p>{w.path.nextNow(s.dayWithYear(open.dueOn))}</p>}
      <form
        className="write"
        method="post"
        action={action}
        noValidate
        aria-labelledby="ns-h"
        data-staff-action=""
      >
        <Csrf value={vm.chrome.csrf} />
        <input type="hidden" name="op" value="set" />
        <Summary f={f} />
        <DateFields f={f} legend={w.path.nextDate} date={open?.dueOn ?? null} />
        <div className="field">
          <label className="label" htmlFor="ns-note">
            {w.path.nextNote} <span className="optional">{w.optional}</span>
          </label>
          <p className="sees" id="ns-sees">
            <Icon name="user" />
            {w.path.nextSees}
          </p>
          <textarea
            className="input"
            id="ns-note"
            name="note"
            maxLength={300}
            defaultValue={mine ? val(f, 'note') : (open?.note ?? '')}
            aria-invalid={noteErr['aria-invalid']}
            aria-describedby={['ns-sees', noteErr['aria-describedby']].filter(Boolean).join(' ')}
          />
          <FieldErr f={f} field="note" />
        </div>
        <div className="btn-row">
          <button className="btn btn--line" type="submit" data-sending={s.t.sending}>
            {w.path.nextSet}
          </button>
        </div>
      </form>
      {open === undefined ? null : (
        <form method="post" action={action} data-staff-action="">
          <Csrf value={vm.chrome.csrf} />
          <input type="hidden" name="op" value="clear" />
          <button className="btn btn--quiet btn--s" type="submit" data-sending={s.t.sending}>
            {w.path.nextClear}
          </button>
        </form>
      )}
    </section>
  )
}

function when(s: StaffView, date: TehranDate | null): string {
  return date === null ? '' : s.dayWithYear(date)
}

/** S54, DS-85: stages in order with the current one in words, history, check-ups, next step. */
export function PathSection({ vm, body }: { vm: StaffRecordVM; body: Path }): ReactElement {
  const s = useStaff()
  const w = visitsDict(s.lang)
  const current: PathwayStage = body.events[0]?.stage ?? 'none'
  const hospital = (k: string | null) =>
    k === null ? '' : (s.config.portal.hospitals.find((h) => h.key === k)?.[s.lang] ?? k)
  const sep = s.lang === 'fa' ? '، ' : ', '
  return (
    <div className="pgrid">
      <section className="stack" aria-labelledby="sp-h">
        <h2 id="sp-h">{w.path.heading}</h2>
        {current === 'none' ? <p>{w.path.notOn}</p> : null}
        <ol className="path">
          {STAGES.map((k) => (
            <li key={k} aria-current={k === current ? 'step' : undefined}>
              <span>
                {s.t.patients.stages[k]}
                {k === current ? <span className="vh"> {w.path.current}</span> : null}
              </span>
            </li>
          ))}
        </ol>
        {body.events.length === 0 ? null : (
          <>
            <h3>{w.path.history}</h3>
            <ol className="entries">
              {body.events.map((e, i) => (
                <li className="entry" key={`${e.at}-${String(i)}`}>
                  <p className="entry__head">
                    <b>{e.stage === 'none' ? w.path.notOn : s.t.patients.stages[e.stage]}</b>
                    <span>{s.when(e.at)}</span>
                    <span>
                      <bdi>{e.by.login.name}</bdi>
                    </span>
                  </p>
                  {e.surgeryDate === null && e.place === null && e.procedure === '' ? null : (
                    <p className="small">
                      <bdi>
                        {[when(s, e.surgeryDate), hospital(e.place), e.procedure]
                          .filter((x) => x !== '')
                          .join(sep)}
                      </bdi>
                    </p>
                  )}
                </li>
              ))}
            </ol>
          </>
        )}
        {body.canSet ? (
          <StageForm vm={vm} body={body} w={w} current={current} />
        ) : (
          <p className="small soft">{w.path.noForm}</p>
        )}
      </section>
      <div className="stack-l">
        <section className="stack" aria-labelledby="fu-h">
          <h2 id="fu-h">{w.path.followUps}</h2>
          <p className="small soft">{w.path.followUpsNote}</p>
          {body.followUps.length === 0 ? (
            <p className="soft">{w.path.followUpsNone}</p>
          ) : (
            <ol className="rows">
              {body.followUps.map((x) => (
                <li className="row" key={x.id}>
                  <span className="row__time small">{s.dayOf(x.dueOn)}</span>
                  <div className="row__main">
                    <p className="row__name">
                      <span>{checkupName(s, w, x, false)}</span>
                      {x.booking === null ? (
                        <span className="tag tag--off">{w.path.notBooked}</span>
                      ) : (
                        <span className="tag tag--held">
                          {w.path.booked(s.when(x.booking.startsAt))}
                        </span>
                      )}
                    </p>
                    {x.note === '' ? null : (
                      <p className="row__meta">
                        <bdi dir="auto">{x.note}</bdi>
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
        {body.canSet ? <NextStep vm={vm} body={body} w={w} /> : null}
      </div>
    </div>
  )
}
