// (cr-11-T91; R76, R102, DS-145, DS-73; cr-11-52, cr-11-53; openapi Q15, Q16; staff.fa.html#msg-new)
// A new message to a colleague: to whom, about which patient (optional, with the look-up), the
// text. One POST form that works without script: Search and Change bring this page back with
// everything typed. After a refusal each sentence stands by its field and the first takes focus.
import { portalPaths, type StaffNewMessageVM, type StaffRef } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { MainSubmit, PickField } from '../../components/combo.js'
import { BackLink, roleName } from '../../components/portal-chrome.js'
import { messagesDict } from '../../i18n/messages.js'
import { notesDict } from '../../i18n/notes.js'
import { portalDict } from '../../i18n/portal.js'
import {
  Csrf,
  FieldErr,
  Notice,
  StaffFrame,
  fid,
  focusField,
  invalid,
  message,
  val,
} from './parts.js'
import { Box, formOf } from './record-notes.js'
import { useStaff } from './view.js'

export function StaffNewMessagePage({ vm }: { vm: StaffNewMessageVM }): ReactElement {
  const s = useStaff()
  const { lang, t } = s
  const w = notesDict(lang)
  const p = portalDict(lang)
  const base = formOf(w, 'mn', vm.form)
  const f = {
    ...base,
    messages: { ...base.messages, patient: { choose: p.combo.choose, invalid: p.combo.choose } },
  }
  const pickError = f.errors.find((e) => e.field === 'patient')
  const first = (['to', 'patient', 'text'] as const).find((x) =>
    f.errors.some((e) => e.field === x),
  )
  const back = portalPaths.staff.messages(lang)
  // (MK-43, bug cr-11-sit2-functional-3-02) The line of the message's kind: the one chosen, everyone,
  // or both while nobody is. sees.js keeps it true when another is chosen.
  const words = messagesDict(lang)
  const to = val(f, 'to')
  const colleague = vm.staff.find((x) => String(x.id) === to)
  const sees =
    to === 'all'
      ? words.seesAll
      : colleague === undefined
        ? w.messages.sees
        : words.seesColleague(colleague.name)
  /** A doctor by name; anyone else with what they are here, as drawn. */
  const nameOf = (x: StaffRef) =>
    x.role === 'doctor' && x.title !== 'optometrist'
      ? x.name
      : `${x.name}${t.sep}${roleName(p, x.role, x.title)}`
  return (
    <StaffFrame chrome={vm.chrome} tab="messages">
      <form
        className="form msg-new"
        method="post"
        action={portalPaths.staff.newMessage(lang)}
        noValidate
      >
        <MainSubmit />
        <div className="stack-s">
          <BackLink href={back}>{w.inbox.title}</BackLink>
          <h1 tabIndex={-1}>{w.inbox.new}</h1>
        </div>
        <Csrf value={vm.chrome.csrf} />
        {vm.form.problem === 'search_limited' ? (
          <Notice kind="warning" role="status" focus>
            <p>{t.patients.limited}</p>
          </Notice>
        ) : null}
        <div className="field field--narrow">
          <label className="label" htmlFor={fid(f, 'to')}>
            {w.messages.to}
          </label>
          <select
            className="input"
            id={fid(f, 'to')}
            name="to"
            required
            defaultValue={to}
            {...focusField(first === 'to')}
            {...invalid(f, 'to')}
          >
            <option value="" data-sees={w.messages.sees}>
              {w.messages.choose}
            </option>
            {vm.staff.map((x) => (
              <option key={x.id} value={String(x.id)} data-sees={words.seesColleague(x.name)}>
                {nameOf(x)}
              </option>
            ))}
            <option value="all" data-sees={words.seesAll}>
              {w.messages.all}
            </option>
          </select>
          <FieldErr f={f} field="to" />
        </div>
        <PickField
          id={fid(f, 'patient')}
          name="patient"
          lang={lang}
          kind="patients"
          place="message"
          label={`${words.aboutPatient} ${t.bookingForm.optional}`}
          hint={p.combo.pick.hint}
          pick={vm.patient}
          focus={first === 'patient'}
          error={pickError === undefined ? null : message(f, pickError, t)}
        />
        <Box f={f} label={w.messages.label} sees={sees} focus={first === 'text'} />
        <div className="btn-row">
          <button className="btn" type="submit" data-sending={t.sending}>
            {w.messages.send}
          </button>
          <a className="btn btn--line" href={back}>
            {words.cancel}
          </a>
        </div>
      </form>
    </StaffFrame>
  )
}
