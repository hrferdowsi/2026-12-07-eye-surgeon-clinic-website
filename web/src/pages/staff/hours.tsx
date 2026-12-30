// (cr-11-T145; R68a, BA-157, DS-170; schedule.*.html#my-hours and #states; openapi 1.27.0
// /staff/doctors/{did}/hours/) A doctor's weekly hours, the one hours form of the portal: a doctor
// other than Dr Ferdousi for themselves, the admin and an assistant for that doctor. A tick for
// each weekday, with that day's own from and to, and one length of visit. A day that is not ticked
// hides its two times by the styles alone, so the form is the same without script; where a browser
// does not know :has(), all seven pairs show. A stored or sent value that is not among the choices
// is one more option, chosen, so saving without a change changes nothing.
import {
  paths,
  portalPaths,
  type AnyCr11FieldErrorCode,
  type FieldErrorCode,
  type StaffHoursVM,
  type Weekday,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Icon } from '../../components/icons.js'
import { BackLink } from '../../components/portal-chrome.js'
import { hoursDict, type HoursDict } from '../../i18n/hours.js'
import { Csrf, StaffFrame } from './parts.js'
import { useStaff } from './view.js'

const DAYS: Weekday[] = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri']
/** Every quarter hour from 06:00 to 22:00. */
const TIMES = Array.from({ length: 65 }, (_, i) => {
  const min = 360 + i * 15
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
})
const LENGTHS = ['15', '20', '30']

type Code = FieldErrorCode | AnyCr11FieldErrorCode

/** The choices with `value` among them, in its place. */
const withValue = (choices: readonly string[], value: string): readonly string[] =>
  value === '' || choices.includes(value)
    ? choices
    : [...choices, value].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))

interface DayState {
  day: Weekday
  on: boolean
  opens: string
  closes: string
  errOpens: Code | undefined
  errCloses: Code | undefined
}

const messageOf = (h: HoursDict, d: DayState): string =>
  d.errCloses === 'order' ? h.order : h.both

function DayRow({ d, noDay, first }: { d: DayState; noDay: boolean; first: string | null }) {
  const s = useStaff()
  const h = hoursDict(s.lang)
  const name = s.t.weekdays[d.day]
  const id = `h-${d.day}`
  const bad = d.errOpens !== undefined || d.errCloses !== undefined
  const select = (part: 'opens' | 'closes', value: string, err: Code | undefined) => {
    const fid = `${id}-${part === 'opens' ? 'o' : 'c'}`
    return (
      <div className="field">
        <label className="label small" htmlFor={fid}>
          {part === 'opens' ? h.from : h.to}
          <span className="vh">{h.ofDay(name)}</span>
        </label>
        <select
          className="input"
          id={fid}
          name={`${d.day}_${part}`}
          defaultValue={value}
          aria-invalid={err === undefined ? undefined : true}
          aria-describedby={err === undefined ? undefined : `${id}-e`}
          data-focus={first === `${d.day}_${part}` ? 'field' : undefined}
        >
          <option value="">{h.choose}</option>
          {withValue(TIMES, value).map((t) => (
            <option key={t} value={t}>
              {s.digits(t)}
            </option>
          ))}
        </select>
      </div>
    )
  }
  return (
    <li className="hday">
      <label className="choice">
        <input
          type="checkbox"
          id={id}
          name={d.day}
          defaultChecked={d.on}
          aria-invalid={noDay ? true : undefined}
          aria-describedby={noDay ? 'h-days-e' : undefined}
          data-focus={first === 'days' && d.day === DAYS[0] ? 'field' : undefined}
        />
        {name}
      </label>
      <div className="hday__pair" role="group" aria-label={name}>
        {select('opens', d.opens, d.errOpens)}
        {select('closes', d.closes, d.errCloses)}
        {bad ? (
          <p className="error" id={`${id}-e`}>
            <Icon name="stop" />
            {messageOf(h, d)}
          </p>
        ) : null}
      </div>
    </li>
  )
}

export function StaffHoursPage({ vm }: { vm: StaffHoursVM }): ReactElement {
  const s = useStaff()
  const { lang, t } = s
  const h = hoursDict(lang)
  const errors = vm.form.errors
  const refused = errors.length > 0
  const sent = vm.form.values as Partial<Record<string, unknown>>
  const typed = (field: string) => {
    const v = sent[field]
    return typeof v === 'string' ? v : ''
  }
  const errorOf = (field: string): Code | undefined => errors.find((e) => e.field === field)?.code
  const days = DAYS.map((day): DayState => {
    const stored = vm.hours.find((x) => x.day === day)
    return {
      day,
      on: refused ? typed(day) === 'on' : stored !== undefined,
      opens: refused ? typed(`${day}_opens`) : (stored?.opens ?? ''),
      closes: refused ? typed(`${day}_closes`) : (stored?.closes ?? ''),
      errOpens: errorOf(`${day}_opens`),
      errCloses: errorOf(`${day}_closes`),
    }
  })
  const noDay = errorOf('days') !== undefined
  const errSlot = errorOf('slot_minutes')
  // In the page's order, not the server's: focus goes to the first (BA-157).
  const first =
    ['days', ...DAYS.flatMap((d) => [`${d}_opens`, `${d}_closes`]), 'slot_minutes'].find(
      (f) => errorOf(f) !== undefined,
    ) ?? null
  const slot = refused ? typed('slot_minutes') : String(vm.slotMinutes)
  const back = vm.own ? s.path(paths.staff.closures()) : portalPaths.staff.doctors(lang)
  return (
    <StaffFrame chrome={vm.chrome} tab="hours">
      <BackLink href={back}>{vm.own ? h.backOwn : t.visit.hoursHeading}</BackLink>
      <div className="phead-p">
        <h1 tabIndex={-1}>
          <bdi>{vm.own ? h.own : h.of(vm.doctor.name)}</bdi>
        </h1>
      </div>
      <form
        className="form hoursform"
        method="post"
        // The page it lands on keeps the fragment, so the one-shot notice there takes the focus
        // (bug cr-11-sit2-accessibility-1).
        action={`${portalPaths.staff.hours(lang, vm.doctor.id)}#done`}
        noValidate
      >
        <Csrf value={vm.chrome.csrf} />
        <input type="hidden" name="ticks" value="on" />
        <fieldset className="field">
          <legend className="label">{h.days}</legend>
          {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops a list's role
              when its bullets are off */}
          <ul className="hdays" role="list">
            {days.map((d) => (
              <DayRow key={d.day} d={d} noDay={noDay} first={first} />
            ))}
          </ul>
          {noDay ? (
            <p className="error" id="h-days-e">
              <Icon name="stop" />
              {h.noDay}
            </p>
          ) : null}
        </fieldset>
        <div className="field hlength">
          <label className="label" htmlFor="h-len">
            {h.length}
          </label>
          <select
            className="input"
            id="h-len"
            name="slot_minutes"
            defaultValue={slot}
            aria-invalid={errSlot === undefined ? undefined : true}
            aria-describedby={errSlot === undefined ? undefined : 'h-len-e'}
            data-focus={first === 'slot_minutes' ? 'field' : undefined}
          >
            {slot === '' ? <option value="">{h.choose}</option> : null}
            {withValue(LENGTHS, slot).map((n) => (
              <option key={n} value={n}>
                {h.minutes(s.digits(n))}
              </option>
            ))}
          </select>
          {errSlot === undefined ? null : (
            <p className="error" id="h-len-e">
              <Icon name="stop" />
              {t.visit.hoursErrors.slot_minutes}
            </p>
          )}
        </div>
        <p className="small soft">{h.stay}</p>
        <div className="btn-row">
          <button className="btn" type="submit" data-sending={t.sending}>
            {h.save}
          </button>
          <a className="btn btn--line" href={back}>
            {h.cancel}
          </a>
        </div>
      </form>
    </StaffFrame>
  )
}
