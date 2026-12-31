// (cr-11-T127; R33a, BA-145, DS-169; schedule.fa.html#open-day and #states) Open a day outside the
// weekly hours for one doctor or several, with its hours. The form does not ask for the length of a
// visit: each doctor's own holds. Every refusal of Q21 has its sentence, beside its field where it
// has one.
import { portalPaths, type FieldName, type StaffOpenVM } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { BackLink } from '../../components/portal-chrome.js'
import { daysDict } from '../../i18n/days.js'
import { Cards, DayField, DayNote, TimeField, firstWrong, sentDay } from './day-fields.js'
import { DaysFrame, HasVisits, doctorName } from './days.js'
import { Csrf, Notice, type StaffForm } from './parts.js'
import { useStaff } from './view.js'

const ORDER: readonly FieldName[] = ['date', 'doctors', 'from', 'to', 'note']
const DAYS = 31

export function StaffOpenDayPage({ vm }: { vm: StaffOpenVM }): ReactElement {
  const s = useStaff()
  const { lang } = s
  const w = daysDict(lang)
  const e = w.errors
  const sent = vm.form.values.doctors
  const chosen = Array.isArray(sent) ? sent : sent === undefined ? [] : [sent]
  const all = vm.own === null ? vm.doctors : [vm.own]
  const ticked = all.filter((d) => chosen.includes(String(d.id)))
  const [one] = ticked
  // The server does not say which of several doctors already works that day.
  const works = w.worksThatDay(
    ticked.length === 1 && one !== undefined ? doctorName(s, one) : w.oneOfThem,
  )
  const f: StaffForm = {
    prefix: 'o',
    values: vm.form.values,
    errors: vm.form.errors,
    messages: {
      date: { required: e.dateRequired, invalid: e.dateInvalid, works_that_day: works },
      doctors: { required: e.doctors, invalid: e.doctors },
      from: { required: e.from, invalid: e.from },
      to: { required: e.to, invalid: e.toShort, order: e.toOrder },
      note: { too_long: e.note },
    },
  }
  const first = firstWrong(f.errors, ORDER)
  const date = sentDay(f, 'date')
  const who = ticked.length === 1 && one !== undefined ? one.id : 'office'
  const back =
    date === null ? portalPaths.staff.days(lang) : portalPaths.staff.daysOf(lang, date, who)
  return (
    <DaysFrame chrome={vm.chrome}>
      <div className="daysplit">
        <form
          className="form dayform"
          method="post"
          action={portalPaths.staff.openings(lang)}
          noValidate
        >
          <div className="stack-s">
            <BackLink href={back}>{vm.own === null ? w.title : w.own}</BackLink>
            <h1 tabIndex={-1}>{w.open}</h1>
          </div>
          {vm.form.problem === 'has_visits' && date !== null ? (
            <HasVisits href={portalPaths.staff.dayForm(lang, date, who, 'close')} />
          ) : null}
          {vm.form.problem === 'office_closed' ? (
            <Notice kind="error" role="alert" focus>
              {/* (R33a, BA-145) A doctor cannot open the office; the others are led to its day. */}
              {vm.own !== null ? (
                <p>{w.officeClosed}</p>
              ) : (
                <p>
                  {w.openOfficeFirst.text}{' '}
                  <a
                    href={
                      date === null
                        ? portalPaths.staff.days(lang)
                        : portalPaths.staff.daysOf(lang, date, 'office')
                    }
                  >
                    {w.openOfficeFirst.link}
                  </a>
                </p>
              )}
            </Notice>
          ) : null}
          {vm.form.problem === 'closed' ? (
            <Notice kind="error" role="alert" focus>
              <p>
                {w.doctorClosed.text} <a href={back}>{w.doctorClosed.link}</a>
              </p>
            </Notice>
          ) : null}
          <Csrf value={vm.chrome.csrf} />
          <DayField
            f={f}
            field="date"
            label={w.day}
            today={vm.today}
            base={date}
            count={DAYS}
            first={first}
          />
          {vm.own === null ? (
            <Cards
              f={f}
              field="doctors"
              legend={w.forWhom}
              type="checkbox"
              options={all.map((d) => ({ value: String(d.id), label: doctorName(s, d) }))}
              chosen={chosen}
              first={first}
            />
          ) : (
            <input type="hidden" name="doctors" value={String(vm.own.id)} />
          )}
          <div className="field-pair">
            <TimeField f={f} field="from" label={w.fromHour} first={first} />
            <TimeField f={f} field="to" label={w.toHour} first={first} />
          </div>
          <Notice line>{w.onlyThisDay}</Notice>
          <DayNote f={f} first={first} />
          <div className="btn-row">
            <button className="btn" type="submit" data-sending={s.t.sending}>
              {w.open}
            </button>
            <a className="btn btn--line" href={back}>
              {w.cancel}
            </a>
          </div>
        </form>
      </div>
    </DaysFrame>
  )
}
