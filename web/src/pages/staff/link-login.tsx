// (cr-11-T90; R65, R106 c, BA-123, BA-125, DS-145; cr-11-52, cr-11-53, cr-11-57; openapi Q15, Q16;
// staff.fa.html#link) "Link this record to another account": the account holder, with the look-up of
// patient logins; the relationship, with nothing chosen; the button. One POST form that works
// without script: Search and Change bring the page back with everything kept. After a refusal each
// sentence stands by its field, or as the problem above, and focus goes to the first of them.
import { portalPaths, type StaffLinkLoginVM } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { MainSubmit, PickField } from '../../components/combo.js'
import { BackLink } from '../../components/portal-chrome.js'
import { portalDict } from '../../i18n/portal.js'
import {
  Csrf,
  FieldErr,
  Notice,
  StaffFrame,
  fid,
  invalid,
  message,
  val,
  type StaffForm,
} from './parts.js'
import { useStaff } from './view.js'

const RELS = ['mother', 'father', 'guardian', 'spouse', 'child', 'other'] as const

export function StaffLinkLoginPage({ vm }: { vm: StaffLinkLoginVM }): ReactElement {
  const s = useStaff()
  const { lang, t } = s
  const w = t.rec.linkLogin
  const p = portalDict(lang)
  // Isolated, so that a Latin name does not turn a Persian sentence around, and the reverse.
  const name = `\u2068${vm.patient.first} ${vm.patient.last}\u2069`
  const f: StaffForm = {
    prefix: 'lk',
    values: vm.form.values,
    errors: vm.form.errors,
    messages: {
      login: { required: w.choose, choose: w.choose, invalid: t.rec.linkUnknown },
      rel: { required: w.relError(name), invalid: w.relError(name) },
    },
  }
  const loginError = f.errors.find((e) => e.field === 'login')
  const problem = vm.form.problem
  return (
    <StaffFrame chrome={vm.chrome} tab="patients">
      {/* (bug cr-11-sit3-accessibility-2-3) #done: the 303 keeps it, so the accounts open at the answer. */}
      <form
        className="form link-login"
        method="post"
        action={`${portalPaths.staff.linkLogin(lang, vm.patient.id)}#done`}
        noValidate
      >
        <MainSubmit />
        <div className="stack">
          <BackLink href={portalPaths.staff.patient(lang, vm.patient.id)}>{w.back(name)}</BackLink>
          <h1 tabIndex={-1}>{w.heading}</h1>
          <p>{w.lead(name)}</p>
        </div>
        <Csrf value={vm.chrome.csrf} />
        {problem === null ? null : (
          <Notice kind="error" role="alert" focus>
            <p>{problem === 'search_limited' ? t.patients.limited : t.rec.problems[problem]}</p>
          </Notice>
        )}
        <PickField
          id={fid(f, 'login')}
          name="login"
          lang={lang}
          kind="logins"
          label={p.combo.logins.label}
          hint={p.combo.logins.hint}
          pick={vm.login}
          focus={loginError !== undefined}
          error={loginError === undefined ? null : message(f, loginError, t)}
        />
        <div className="field field--narrow">
          <label className="label" htmlFor={fid(f, 'rel')}>
            {w.rel(name)}
          </label>
          <select
            className="input"
            id={fid(f, 'rel')}
            name="rel"
            required
            defaultValue={val(f, 'rel')}
            data-focus={
              loginError === undefined && f.errors.some((e) => e.field === 'rel')
                ? 'field'
                : undefined
            }
            {...invalid(f, 'rel')}
          >
            <option value="">{t.record.choose}</option>
            {RELS.map((k) => (
              <option key={k} value={k}>
                {t.record.rels[k]}
              </option>
            ))}
          </select>
          <FieldErr f={f} field="rel" />
        </div>
        <div className="btn-row">
          <button className="btn" type="submit" data-sending={t.sending}>
            {t.rec.linkDo}
          </button>
          <a
            className="btn btn--line"
            href={portalPaths.staff.section(lang, vm.patient.id, 'links')}
          >
            {t.record.cancel}
          </a>
        </div>
      </form>
    </StaffFrame>
  )
}
