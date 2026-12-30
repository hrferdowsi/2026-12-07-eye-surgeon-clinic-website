// (cr-11-T128; R26b, BA-149, MK-88, DS-186 to DS-189; schedule.fa.html#services, #services-confirm,
// #services-all, #services-saved, #services-doctor, staff.en.html#services; openapi 1.27.1 Q20) The list
// of online services: four rows with their languages as ticks, a form of its own for each row's button
// and for "everything", the question before anything goes off with what patients will read, and the
// reminder on the staff homes. No script: each form is posted by the browser.
import {
  portalPaths,
  SWITCH_ROWS,
  tehranDate,
  type AuthorVM,
  type HomeServicesVM,
  type Instant,
  type Lang,
  type StaffSwitchConfirmVM,
  type StaffSwitchesVM,
  type SwitchChangeVM,
  type SwitchRow,
  type SwitchRowKey,
  type SwitchRowVM,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { officeNumber } from '../../components/closed.js'
import { Notice as MessageBox } from '../../components/notice.js'
import { BackLink } from '../../components/portal-chrome.js'
import { coreDict, dict } from '../../i18n/index.js'
import { switchesDict, type SwitchesDict } from '../../i18n/switches.js'
import { Csrf, StaffFrame } from './parts.js'
import { useStaff, type StaffView } from './view.js'

const rowOf = (key: SwitchRowKey): SwitchRow => {
  const row = SWITCH_ROWS.find((r) => r.key === key)
  if (row === undefined) throw new Error(`switches: no row ${key}`)
  return row
}

/** What the lists and sentences of these pages are made of. */
function words(s: StaffView) {
  const w = switchesDict(s.lang)
  const names = (langs: readonly Lang[]): string => {
    const all = langs.map((l) => w.langs[l])
    return all.length < 2
      ? all.join('')
      : `${all.slice(0, -1).join(s.t.sep)}${w.and}${all.at(-1) ?? ''}`
  }
  const tail = (r: SwitchRow, langs: readonly Lang[]) =>
    `${w.where[r.place]} ${langs.length === r.langs.length ? w.inAll : w.inLangs(names(langs))}`
  return {
    w,
    names,
    what: (r: SwitchRow) => `${w.service[r.feature]} ${w.where[r.place]}`,
    /** `{row}` where it begins a line, and inside a sentence, where the form has its article. */
    line: (key: SwitchRowKey, langs: readonly Lang[]) =>
      `${w.service[rowOf(key).feature]} ${tail(rowOf(key), langs)}`,
    inside: (key: SwitchRowKey, langs: readonly Lang[]) =>
      `${w.serviceIn[rowOf(key).feature]} ${tail(rowOf(key), langs)}`,
    last: (last: { at: Instant; by: AuthorVM }) => w.last(s.when(last.at), author(w, last.by)),
  }
}

const author = (w: SwitchesDict, by: AuthorVM): string =>
  by.actingAdmin === null ? by.login.name : w.actingAs(by.actingAdmin.name, by.login.name)

const offOf = (row: SwitchRowVM): Lang[] => row.langs.filter((l) => !l.on).map((l) => l.lang)

/** One row: the service, the place, its state in words with its last change, its languages, and for
 *  who may change them the row's own buttons. */
function Row({ row, i, canChange }: { row: SwitchRowVM; i: number; canChange: boolean }) {
  const s = useStaff()
  const { w, names, last } = words(s)
  const r = rowOf(row.row)
  const off = offOf(row)
  const all = off.length === row.langs.length
  const said = `${w.service[r.feature]}${s.t.sep}${w.place[r.place]}`
  const form = `svc-${String(i)}`
  const button = (set: 'on' | 'off') => (
    <button className="btn btn--quiet btn--s" type="submit" form={form} name="set" value={set}>
      {w.row[set]}
      <span className="vh">{`: ${said}`}</span>
    </button>
  )
  return (
    <li className="svc__row">
      <h2 className="svc__what">{w.service[r.feature]}</h2>
      <p className="svc__where">
        <span className="vh">{`${w.columns.where}: `}</span>
        <span className="tag">{w.place[r.place]}</span>
      </p>
      <div className="svc__state">
        <span className={off.length > 0 ? 'tag tag--is-off' : 'tag tag--is-on'}>
          {off.length === 0 ? w.allOn : all ? w.allOff : w.offIn(names(off))}
        </span>
        {off.length === 0 || row.last === null ? null : (
          <span className="small">{last(row.last)}</span>
        )}
      </div>
      <div className="svc__set">
        {canChange ? (
          <>
            <fieldset className="svc__langs">
              <legend>{w.columns.languages}</legend>
              <div className="svc__ticks">
                {row.langs.map((l) => (
                  <label className="choice svc__lang" key={l.lang}>
                    <input type="checkbox" name={row.row} value={l.lang} defaultChecked={l.on} />
                    <span className="svc__txt">
                      <span className="vh">{`${said}${s.t.sep}`}</span>
                      <b>{w.langs[l.lang]}</b>
                      {/* The word follows the tick by the styles alone; the tick says it aloud. */}
                      <small className="svc__is svc__is--on" aria-hidden="true">
                        {w.on}
                      </small>
                      <small className="svc__is svc__is--off" aria-hidden="true">
                        {w.off}
                      </small>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="btn-row svc__acts">
              {all ? null : button('off')}
              {off.length === 0 ? null : button('on')}
            </div>
          </>
        ) : (
          <div className="svc__langs">
            <p className="svc__legend">{w.columns.languages}</p>
            <ul className="svc__ticks svc__read">
              {row.langs.map((l) => (
                <li key={l.lang}>
                  <b>{w.langs[l.lang]}</b>
                  <span className={l.on ? 'tag tag--is-on' : 'tag tag--is-off'}>
                    {l.on ? w.on : w.off}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </li>
  )
}

/** The answer to a save: a line for each row changed, or one sentence when everything is now the same. */
function Answer({ vm }: { vm: StaffSwitchesVM }): ReactElement | null {
  const s = useStaff()
  const { w, inside } = words(s)
  if (vm.problem === 'not_saved')
    return (
      <MessageBox lang={s.lang} kind="error" role="alert" focus="summary" line>
        {w.notSaved}
      </MessageBox>
    )
  if (vm.problem === 'unchanged')
    return (
      <MessageBox lang={s.lang} role="status" id="done" target line>
        {w.unchanged}
      </MessageBox>
    )
  const { saved } = vm
  if (saved === null || saved.length === 0) return null
  const every = (state: 'off' | 'on') =>
    saved.length > 1 &&
    saved.every((c) => c[state].length > 0) &&
    vm.rows.every((r) => r.langs.every((l) => l.on === (state === 'on')))
  const lines = every('off')
    ? [w.saved.allOff]
    : every('on')
      ? [w.saved.allOn]
      : saved.flatMap((c) => [
          ...(c.off.length > 0 ? [w.saved.off(inside(c.row, c.off))] : []),
          ...(c.on.length > 0 ? [w.saved.on(inside(c.row, c.on))] : []),
        ])
  return (
    <MessageBox lang={s.lang} kind="success" role="status" id="done" target>
      {lines.map((l) => (
        <p key={l}>{l}</p>
      ))}
    </MessageBox>
  )
}

/** One line for each row changed, who and when beside it; a row changed both ways says both. */
function History({ vm }: { vm: StaffSwitchesVM }): ReactElement | null {
  const s = useStaff()
  const { w, names, what, inside } = words(s)
  if (vm.history.length === 0) return null
  const said = (c: SwitchChangeVM): string =>
    c.on.length === 0
      ? w.history.off(inside(c.row, c.off))
      : c.off.length === 0
        ? w.history.on(inside(c.row, c.on))
        : w.history.both(what(rowOf(c.row)), names(c.off), names(c.on))
  return (
    <section className="stack narrow" aria-labelledby="svc-h">
      <h2 id="svc-h" className="svc__h">
        {w.history.heading}
      </h2>
      <ol className="rows">
        {vm.history.map((c) => (
          <li className="row svc-hist" key={`${c.at} ${c.row}`}>
            <p className="row__name">{said(c)}</p>
            <p className="row__meta">
              <span>
                <bdi>{author(w, c.by)}</bdi>
              </span>
              <span>{`${s.dayWithYear(tehranDate(c.at))}${s.t.sep}${s.time(c.at)}`}</span>
            </p>
          </li>
        ))}
      </ol>
    </section>
  )
}

export function SwitchesPage({ vm }: { vm: StaffSwitchesVM }): ReactElement {
  const s = useStaff()
  const { w } = words(s)
  const { chrome, rows, canChange } = vm
  // (bug cr-11-sit3-accessibility-1) The 303 keeps the fragment: the answer takes the focus.
  const action = `${portalPaths.staff.switches(s.lang)}#done`
  const anyOff = rows.some((r) => offOf(r).length > 0)
  const allOff = rows.every((r) => offOf(r).length === r.langs.length)
  const list = (
    <>
      <div className="svc__head" aria-hidden="true">
        <span>{w.columns.service}</span>
        <span>{w.columns.where}</span>
        <span>{w.columns.languages}</span>
      </div>
      <ul className="svc__rows">
        {rows.map((row, i) => (
          <Row key={row.row} row={row} i={i} canChange={canChange} />
        ))}
      </ul>
    </>
  )
  return (
    <StaffFrame chrome={chrome} tab="switches">
      <div className="stack svc-page">
        <h1>{w.title}</h1>
        <Answer vm={vm} />
        <div className="stack-s narrow">
          <p>{canChange ? w.intro.join(' ') : w.intro[0]}</p>
          <p className="small soft">{w.language}</p>
        </div>
        {canChange ? (
          <>
            <div className="svc-every">
              {allOff ? null : (
                <form method="post" action={action}>
                  <Csrf value={chrome.csrf} />
                  <button className="btn btn--line" type="submit" name="all" value="off">
                    {w.every.off}
                  </button>
                </form>
              )}
              {anyOff ? (
                <form method="post" action={action}>
                  <Csrf value={chrome.csrf} />
                  <button
                    className="btn btn--line"
                    type="submit"
                    name="all"
                    value="on"
                    aria-describedby="svc-on"
                  >
                    {w.every.on}
                  </button>
                  <p className="small soft" id="svc-on">
                    {w.every.hint}
                  </p>
                </form>
              ) : null}
            </div>
            {/* "Save changes" is the only submit of this form, so Enter in a tick saves the ticks. */}
            <form className="svc" method="post" action={action} autoComplete="off">
              <Csrf value={chrome.csrf} />
              <input type="hidden" name="was" value={vm.was} />
              {list}
              <div className="btn-row svc__save">
                <button className="btn" type="submit">
                  {w.save}
                </button>
                <a className="btn btn--line" href={portalPaths.staff.home(s.lang)}>
                  {w.cancel}
                </a>
              </div>
            </form>
            {rows.map((row, i) => (
              <form key={row.row} id={`svc-${String(i)}`} method="post" action={action} hidden>
                <Csrf value={chrome.csrf} />
                <input type="hidden" name="row" value={row.row} />
              </form>
            ))}
          </>
        ) : (
          <>
            <p className="svc-doctor">{w.doctorOnly}</p>
            <div className="svc">{list}</div>
          </>
        )}
        <History vm={vm} />
      </div>
    </StaffFrame>
  )
}

/** The sentence a patient reads where `r` is off in `lang`, as the pages themselves have it. */
function sentence(r: SwitchRow, lang: Lang, after: StaffSwitchConfirmVM['after']): string {
  const t = dict(lang)
  if (r.feature === 'booking') return `${t.bookingOff.text}.`
  if (r.feature === 'abroad') return t.abroadOff.text
  // Only Persian and English have this row.
  const { off } = coreDict(lang === 'fa' ? 'fa' : 'en').forms.request
  return after['booking.public'].includes(lang) ? off.orBook : off.callOnly
}

const RTL: readonly Lang[] = ['fa', 'ar']

/** One message as its page shows it, with its meaning under one in another language. */
function Seen({
  r,
  lang,
  after,
}: {
  r: SwitchRow
  lang: Lang
  after: StaffSwitchConfirmVM['after']
}): ReactElement {
  const s = useStaff()
  const { w, what } = words(s)
  const text = sentence(r, lang, after)
  const number = (
    <bdi dir="ltr">{officeNumber({ config: s.config, lang }, r.feature === 'abroad')}</bdi>
  )
  return (
    <div className="preview__item">
      <p className="preview__label">{w.ask.label(what(r), w.langs[lang])}</p>
      <div lang={lang} dir={RTL.includes(lang) ? 'rtl' : 'ltr'}>
        <MessageBox lang={lang}>
          {r.place === 'portal' ? (
            <p>
              {`${text.replace(/\.$/, '')}: `}
              <b>{number}</b>
            </p>
          ) : (
            <>
              <p>{text}</p>
              <p>
                <b>
                  {r.feature === 'abroad' ? null : `${dict(lang).cant.call} `}
                  {number}
                </b>
              </p>
            </>
          )}
        </MessageBox>
      </div>
      {lang === s.lang ? null : (
        <p className="preview__means">{`${w.ask.means} ${sentence(r, s.lang, {
          ...after,
          // The meaning of the sentence of `lang`, whatever is on in the staff's own.
          'booking.public': after['booking.public'].includes(lang) ? [s.lang] : [],
        })}`}</p>
      )}
    </div>
  )
}

/** The question's heading, and the page's title. */
export function switchQuestion(s: StaffView, vm: StaffSwitchConfirmVM): string {
  const { w, inside } = words(s)
  const [first, ...more] = vm.changes.filter((c) => c.off.length > 0)
  if (vm.all) return w.ask.all
  return first === undefined || more.length > 0
    ? w.ask.many
    : w.ask.one(inside(first.row, first.off))
}

/** The question before anything goes off. Leaving the page changes nothing. */
export function SwitchConfirmPage({ vm }: { vm: StaffSwitchConfirmVM }): ReactElement {
  const s = useStaff()
  const { w, line, names } = words(s)
  const { chrome, after } = vm
  const page = portalPaths.staff.switches(s.lang)
  const off = vm.changes.filter((c) => c.off.length > 0)
  const on = vm.changes.filter((c) => c.on.length > 0)
  const features = new Set(off.map((c) => rowOf(c.row).feature))
  const elsewhere = SWITCH_ROWS.some((r) => features.has(r.feature) && after[r.key].length > 0)
  const list = (changes: readonly SwitchChangeVM[], state: 'off' | 'on') => (
    <ul className="svc-change">
      {changes.map((c) => (
        <li key={c.row}>{line(c.row, c[state])}</li>
      ))}
    </ul>
  )
  return (
    <StaffFrame chrome={chrome} tab="switches">
      <form className="form" method="post" action={`${page}#done`}>
        <Csrf value={chrome.csrf} />
        <input type="hidden" name="change" value={vm.change} />
        <BackLink href={page}>{w.title}</BackLink>
        <h1 className="svc-q" tabIndex={-1} data-focus="heading">
          {switchQuestion(s, vm)}
        </h1>
        {vm.all || off.length > 1 ? list(off, 'off') : null}
        {on.length === 0 ? null : (
          <div className="stack-s">
            <p>{w.ask.alsoOn}</p>
            {list(on, 'on')}
          </div>
        )}
        <div className="stack-s">
          <p>{w.ask.stays}</p>
          {features.has('booking') ? <p>{w.ask.booking}</p> : null}
          {features.has('call') || features.has('abroad') ? <p>{w.ask.requests}</p> : null}
          {elsewhere ? <p>{w.ask.elsewhere}</p> : null}
        </div>
        <div className="preview">
          <b>{w.ask.preview}</b>
          {off.map((c) => {
            const r = rowOf(c.row)
            const [first, ...rest] = c.off
            return (
              <div className="preview__row" key={c.row}>
                {first === undefined ? null : <Seen r={r} lang={first} after={after} />}
                {rest.length === 0 ? null : (
                  <details className="more">
                    <summary>{w.ask.same(names(rest))}</summary>
                    <div className="preview__rest">
                      {rest.map((l) => (
                        <Seen key={l} r={r} lang={l} after={after} />
                      ))}
                    </div>
                  </details>
                )}
              </div>
            )
          })}
        </div>
        <div className="btn-row">
          <button className="btn" type="submit">
            {vm.all ? w.every.off : w.ask.go}
          </button>
          <a className="btn btn--line" href={page}>
            {w.cancel}
          </a>
        </div>
      </form>
    </StaffFrame>
  )
}

/** (MK-88, BA-106) On every staff home for as long as anything is off; a doctor has whom to ask in
 *  place of the link. */
export function SwitchesReminder({ services }: { services: HomeServicesVM }): ReactElement | null {
  const s = useStaff()
  const { w, line, last } = words(s)
  if (services.off.length === 0) return null
  return (
    <MessageBox lang={s.lang} className="svc-remind">
      <p>
        <b>{services.allOff ? w.reminder.all : w.reminder.some}</b>
      </p>
      <ul>
        {services.off.map((row) => (
          <li key={row.row}>
            {`${line(row.row, offOf(row))}.${row.last === null ? '' : ` ${last(row.last)}`}`}
          </li>
        ))}
      </ul>
      {s.acts ? (
        <p>
          <a href={portalPaths.staff.switches(s.lang)}>{w.reminder.go}</a>
        </p>
      ) : (
        <p>{w.reminder.doctor}</p>
      )}
    </MessageBox>
  )
}
