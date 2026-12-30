// (cr-11-T127; R33a, R33b; BA-145, BA-146, DS-169; schedule.fa.html#close and #states) Close a day,
// a run of days or some hours of one, for the office or one doctor. The visits inside are listed
// with a phone to call, and one question about them starts with no answer; closing cancels none.
// The hours show for "some hours" by the styles alone, so the form is the same without script.
import { portalPaths, type FieldName, type StaffCloseVM } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { BackLink } from '../../components/portal-chrome.js'
import { daysDict } from '../../i18n/days.js'
import { Cards, DayField, DayNote, TimeField, firstWrong, isRun, sentDay } from './day-fields.js'
import { ClosedDays, DaysFrame, doctorName } from './days.js'
import { Csrf, Notice, Tel, val, type StaffForm } from './parts.js'
import { useStaff, type StaffView } from './view.js'

const ORDER: readonly FieldName[] = [
  'doctor',
  'date',
  'to_date',
  'span',
  'from',
  'to',
  'note',
  'stand',
]
/** How far the two lists of days go after the form's own day: a month of first days, and a quarter
 *  of a year to end on. */
const FIRST_DAYS = 31
const LAST_DAYS = 93

const nameIn = (s: StaffView, n: StaffCloseVM['visits'][number]['name']): string =>
  (s.lang === 'en' && n.firstEn !== '' ? `${n.firstEn} ${n.lastEn}` : `${n.first} ${n.last}`).trim()

export function StaffCloseDayPage({ vm }: { vm: StaffCloseVM }): ReactElement {
  const s = useStaff()
  const { lang } = s
  const w = daysDict(lang)
  const e = w.errors
  const f: StaffForm = { prefix: 'k', values: vm.form.values, errors: vm.form.errors, messages: {} }
  const date = sentDay(f, 'date')
  const last = sentDay(f, 'to_date')
  const span = val(f, 'span')
  // `invalid` on the last day: hours over several days, else a day that cannot be reached.
  const hoursOfRun = span === 'hours' && last !== null && last !== date
  f.messages = {
    doctor: { invalid: e.doctor },
    date: { required: e.dateRequired, invalid: e.dateInvalid },
    to_date: { order: e.toDateOrder, invalid: hoursOfRun ? e.hoursOneDay : e.toDateInvalid },
    span: { required: e.span, invalid: e.span },
    from: { required: e.from, invalid: e.from },
    to: { required: e.to, invalid: e.to, order: e.toOrder },
    note: { too_long: e.note },
    stand: { choose: w.standNone, required: w.standNone },
  }
  const first = firstWrong(f.errors, ORDER)
  const run = isRun(f)
  const n = vm.visits.length
  const who = vm.own === null ? val(f, 'doctor') || 'office' : String(vm.own.id)
  const back =
    date === null
      ? portalPaths.staff.days(lang)
      : portalPaths.staff.daysOf(lang, date, who === 'office' ? 'office' : Number(who) || 'office')
  const list = <ClosedDays rows={vm.closures} csrf={vm.chrome.csrf} mine={vm.own?.id ?? null} />
  return (
    <DaysFrame chrome={vm.chrome}>
      <div className={vm.closures.length === 0 ? 'daysplit' : 'daysplit staff-split'}>
        <form
          className="form dayform"
          method="post"
          action={portalPaths.staff.days(lang)}
          noValidate
        >
          <div className="stack-s">
            <BackLink href={back}>{vm.own === null ? w.title : w.own}</BackLink>
            <h1 tabIndex={-1}>{w.close}</h1>
          </div>
          <Csrf value={vm.chrome.csrf} />
          {vm.own === null ? (
            <Cards
              f={f}
              field="doctor"
              legend={w.forWhom}
              type="radio"
              options={[
                { value: '', label: w.office },
                ...vm.doctors.map((d) => ({
                  value: String(d.id),
                  label: w.only(doctorName(s, d)),
                })),
              ]}
              chosen={[val(f, 'doctor')]}
              first={first}
            />
          ) : (
            <input type="hidden" name="doctor" value={String(vm.own.id)} />
          )}
          <div className="field-pair daypair">
            <DayField
              f={f}
              field="date"
              label={w.fromDay}
              today={vm.today}
              base={date}
              count={FIRST_DAYS}
              first={first}
            />
            <DayField
              f={f}
              field="to_date"
              label={w.toDay}
              today={vm.today}
              base={date}
              count={LAST_DAYS}
              first={first}
            />
          </div>
          <Cards
            f={f}
            field="span"
            legend={w.howLong}
            type="radio"
            row
            options={[
              { value: 'day', label: w.wholeDay.charAt(0).toUpperCase() + w.wholeDay.slice(1) },
              { value: 'hours', label: w.someHours },
            ]}
            chosen={[span === '' ? 'day' : span]}
            first={first}
          />
          <div className="field-pair hourspair">
            <TimeField f={f} field="from" label={w.fromHour} first={first} />
            <TimeField f={f} field="to" label={w.toHour} first={first} />
          </div>
          <DayNote f={f} first={first} />
          {n === 0 ? null : (
            <>
              <Notice kind="warning">
                <p id="k-inside">
                  <b>{w.booked(s.n(n), n === 1, run)}</b> {w.notCancelled(n === 1, run)}
                </p>
                <ul className="inside">
                  {vm.visits.map((v) => (
                    <li key={v.id}>
                      {run ? s.when(v.startsAt) : s.time(v.startsAt)}
                      {s.t.sep}
                      <bdi className="name-wrap">{nameIn(s, v.name)}</bdi>
                      {v.phone === null ? null : (
                        <>
                          {s.t.sep}
                          <Tel phone={v.phone.e164} />
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </Notice>
              {/* (1.27.8, Q22) The answer is about these visits and no other: when one was booked
                  meanwhile, or the days changed, the page comes back with the new list and asks
                  again. The question names their number to a reader who lands on it. */}
              <input
                type="hidden"
                name="visits_shown"
                value={vm.visits.map((v) => String(v.id)).join(',')}
              />
              <Cards
                f={f}
                field="stand"
                about="k-inside"
                legend={w.stand}
                type="radio"
                options={[
                  { value: 'yes', label: w.standYes },
                  { value: 'no', label: w.standNo },
                ]}
                chosen={[val(f, 'stand')]}
                first={first}
              />
            </>
          )}
          <div className="btn-row">
            <button className="btn" type="submit" data-sending={s.t.sending}>
              {w.close}
            </button>
            <a className="btn btn--line" href={back}>
              {w.cancel}
            </a>
          </div>
        </form>
        {list}
      </div>
    </DaysFrame>
  )
}
