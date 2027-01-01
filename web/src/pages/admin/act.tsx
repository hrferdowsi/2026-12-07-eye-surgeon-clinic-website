// (cr-11-T38, taken over from T54; bug cr-11-T34-regression-1; R58, BA-48, BA-111, DS-121;
// admin.fa.html#act-find, #act-profile) The admin acting as a user, in the page's order: find a
// login, read its whole profile, give a reason, start. Nothing starts from the list. The field is the
// portal's look-up with the role beside it (cr-11-T54): without script a plain POST form. The
// profile of an admin or of a closed login has no form, and says why.
import {
  nameFor,
  portalPaths,
  tehranDate,
  typedBeside,
  type ActRoleFilter,
  type AdminActVM,
  type AdminProfileVM,
  type CoreLang,
  type PersonNames,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Combo } from '../../components/combo.js'
import { BackLink, HOME_HEADING, SignInName } from '../../components/portal-chrome.js'
import { adminDict, type AdminDict } from '../../i18n/admin.js'
import { homeDict } from '../../i18n/home.js'
import { portalDict } from '../../i18n/portal.js'
import { dayAndTime, profileNames } from '../account/profile.js'
import {
  Csrf,
  FieldErr,
  Notice,
  StaffFrame,
  Summary,
  Tel,
  invalid,
  message,
  val,
  type StaffForm,
} from '../staff/parts.js'
import { useStaff } from '../staff/view.js'
import { NewPassword, StatusTag, roleName } from './admin.js'
import { Typed, TypedLine } from './names.js'

const FILTERS: readonly Exclude<ActRoleFilter, ''>[] = [
  'patient',
  'doctor',
  'optometrist',
  'assistant',
  'admin',
]
const filterName = (lang: CoreLang, w: AdminDict, r: Exclude<ActRoleFilter, ''>): string =>
  r === 'optometrist' ? w.titles.optometrist : portalDict(lang).roles[r]

export function AdminActPage({ vm }: { vm: AdminActVM }): ReactElement {
  const s = useStaff()
  const { lang } = s
  const w = adminDict(lang)
  const h = homeDict(lang)
  const a = h.acting
  const f: StaffForm = {
    prefix: 'af',
    values: vm.form.values,
    errors: vm.form.errors,
    messages: a.errors,
  }
  const q = val(f, 'q')
  const qError = f.errors.find((e) => e.field === 'q')
  const found = vm.users.length
  const act = portalPaths.admin.act(lang)
  return (
    <StaffFrame chrome={vm.chrome} tab="admin">
      <div className="stack">
        <BackLink href={portalPaths.admin.home(lang)}>{h.title}</BackLink>
        <h1>{a.title}</h1>
        <p className="narrow">{a.lead}</p>
      </div>
      <Summary f={f} />
      {vm.form.problem === 'search_limited' ? (
        <Notice kind="warning" role="status" focus>
          <p>{a.limited}</p>
        </Notice>
      ) : null}
      <form
        className="filters filters--lookup"
        role="search"
        method="post"
        action={act}
        aria-label={a.title}
        noValidate
      >
        <Csrf value={vm.chrome.csrf} />
        {/* Choosing a suggestion opens the profile and starts nothing (BA-111). */}
        <Combo
          id="af-q"
          lang={lang}
          kind="users"
          label={a.q}
          hint={portalDict(lang).combo.users.hint}
          value={q}
          error={qError === undefined ? null : message(f, qError, s.t)}
          open={(id) => `${act}${String(id)}/`}
          before={
            <div className="field">
              <label className="label small" htmlFor="af-role">
                {a.role}
              </label>
              <select
                className="input"
                id="af-role"
                name="role"
                defaultValue={val(f, 'role')}
                {...invalid(f, 'role')}
              >
                <option value="">{a.all}</option>
                {FILTERS.map((r) => (
                  <option key={r} value={r}>
                    {filterName(lang, w, r)}
                  </option>
                ))}
              </select>
              <FieldErr f={f} field="role" />
            </div>
          }
        />
      </form>
      {vm.searched !== true ? null : found === 0 ? (
        // (bug cr-11-sit5-accessibility-2-1) The page is new, so the answer takes the focus, as the
        // heading of the results does.
        <Notice role="status" focus>
          <p>{q === '' ? a.noneRole : a.none(q)}</p>
        </Notice>
      ) : (
        <section className="stack" aria-labelledby="af-h">
          <h2 id="af-h" className="h-staff" tabIndex={-1} data-focus="heading">
            {q === '' ? a.foundRole(s.n(found), found === 1) : a.found(s.n(found), q, found === 1)}
          </h2>
          <ul className="found">
            {vm.users.map((u) => (
              <li key={u.id}>
                <div>
                  <a id={`af-u-${String(u.id)}`} href={`${act}${String(u.id)}/`}>
                    <bdi>{u.name}</bdi>
                  </a>{' '}
                  <span className="tag">{roleName(s, w, u)}</span>
                  {u.status === 'active' ? null : (
                    <>
                      {' '}
                      <StatusTag status={u.status} />
                    </>
                  )}
                  <small>
                    {/* (1.27.17, Q25) the server sends it only beside an English spelling */}
                    {u.typed === undefined || u.typed === '' ? null : (
                      <>
                        <Typed>{u.typed}</Typed>
                        {' · '}
                      </>
                    )}
                    {w.users.cols.signIn} <SignInName value={u.signIn} lang={lang} />
                    {u.email === '' || u.email === u.signIn ? null : (
                      <>
                        {' · '}
                        <bdi dir="ltr">{u.email}</bdi>
                      </>
                    )}
                    {' · '}
                    {u.lastSignInAt === null
                      ? h.profile.never
                      : `${a.last} ${s.date(tehranDate(u.lastSignInAt))}`}
                  </small>
                </div>
                <a
                  className="btn btn--line btn--s"
                  href={`${act}${String(u.id)}/`}
                  aria-describedby={`af-u-${String(u.id)}`}
                >
                  {a.open}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </StaffFrame>
  )
}

/** (R58, BA-111) A login's whole profile, and the reason with the start button. */
export function AdminProfilePage({ vm }: { vm: AdminProfileVM }): ReactElement {
  const s = useStaff()
  const { lang } = s
  const w = adminDict(lang)
  const h = homeDict(lang)
  const a = h.acting
  const t = h.profile
  const p = vm.profile
  // A patient's spelling counts only whole (Q25); a staff login has both names.
  const person: PersonNames = {
    ...p.nameFa,
    firstEn: p.nameEn.first,
    lastEn: p.nameEn.last,
  }
  const names =
    p.role === 'patient' && lang === 'en'
      ? { own: nameFor(lang, person), other: typedBeside(lang, person), otherLang: 'fa' as const }
      : profileNames(p, lang)
  const action = `${portalPaths.admin.act(lang)}${String(p.id)}/`
  const f: StaffForm = {
    prefix: 'as',
    values: vm.form.values,
    errors: vm.form.errors,
    messages: w.act.errors,
  }
  const err = invalid(f, 'reason')
  // An admin or a closed login: never a form. `canAct` with a problem: it was closed meanwhile.
  const problem = vm.form.problem ?? (vm.canAct ? null : p.role === 'admin' ? 'admin' : 'disabled')
  const mine = s.portal?.me.signIn
  const own = mine !== undefined && mine !== '' && (p.signIn === mine || p.email === mine)
  return (
    <StaffFrame chrome={vm.chrome} tab="admin">
      <div className="stack">
        <BackLink href={portalPaths.admin.act(lang)}>{a.title}</BackLink>
        <h1 id="ap-h">
          {names.own === '' ? <SignInName value={p.signIn} lang={lang} /> : <bdi>{names.own}</bdi>}{' '}
          <span className="tag">{roleName(s, w, p)}</span>
        </h1>
        {p.role === 'patient' ? <TypedLine person={person} /> : null}
      </div>
      <div className="pgrid">
        <div className="profile">
          <dl className="kv">
            <dt>{t.name}</dt>
            <dd>
              {names.own === '' ? t.none : <bdi>{names.own}</bdi>}
              {names.other === '' ? null : (
                <>
                  {' · '}
                  <bdi lang={names.otherLang}>{names.other}</bdi>
                </>
              )}
            </dd>
            <dt>{t.role}</dt>
            <dd>{roleName(s, w, p)}</dd>
            {p.role === 'patient' ? (
              <>
                <dt>{t.number}</dt>
                <dd>
                  <SignInName value={p.signIn} lang={lang} />
                </dd>
              </>
            ) : null}
            <dt>{p.role === 'patient' ? t.email : t.signInEmail}</dt>
            <dd>{p.email === '' ? t.none : <bdi dir="ltr">{p.email}</bdi>}</dd>
            <dt>{t.tel}</dt>
            <dd>{p.phone === null ? t.none : <Tel phone={p.phone.e164} />}</dd>
            <dt>{t.status}</dt>
            <dd>
              <StatusTag status={p.status} />
            </dd>
            <dt>{t.created}</dt>
            <dd>{s.date(tehranDate(p.createdAt))}</dd>
            <dt>{t.last}</dt>
            <dd>{p.lastSignInAt === null ? t.never : dayAndTime(s, p.lastSignInAt)}</dd>
            <dt>{t.linked}</dt>
            <dd>
              {p.linked.length === 0
                ? w.users.none
                : p.linked.map((r, i) => (
                    <span key={r.id}>
                      {i === 0 ? null : s.t.sep}
                      <a href={portalPaths.staff.section(lang, r.id, 'details')}>
                        <bdi>{nameFor(lang, r)}</bdi>
                      </a>
                    </span>
                  ))}
            </dd>
          </dl>
          {p.status === 'disabled' || own ? null : (
            <NewPassword
              vm={{ chrome: vm.chrome, issue: vm.issue }}
              r={p}
              label={a.newPassword}
              describedBy="ap-h"
              checkHere
            />
          )}
        </div>
        {problem !== null ? (
          <Notice {...(vm.canAct ? { kind: 'error', role: 'alert', focus: true } : {})}>
            <p>{w.act.problems[problem]}</p>
          </Notice>
        ) : (
          <form
            className="write"
            method="post"
            action={`${action}#${HOME_HEADING}`}
            noValidate
            aria-labelledby="as-h"
          >
            <h2 id="as-h">{a.startHeading}</h2>
            <p className="small">{a.note}</p>
            <Csrf value={vm.chrome.csrf} />
            <Summary f={f} />
            <div className="field">
              <label className="label" htmlFor="as-reason">
                {w.act.reason}
              </label>
              <textarea
                className="input"
                id="as-reason"
                name="reason"
                required
                minLength={5}
                maxLength={200}
                defaultValue={val(f, 'reason')}
                aria-invalid={err['aria-invalid']}
                aria-describedby={['as-reason-h', err['aria-describedby']]
                  .filter(Boolean)
                  .join(' ')}
              />
              <p className="counter" id="as-reason-h">
                {w.act.reasonHint}
              </p>
              <FieldErr f={f} field="reason" />
            </div>
            <div className="btn-row">
              <button className="btn" type="submit" data-sending={s.t.sending}>
                {a.startHeading}
              </button>
              <a className="btn btn--line" href={portalPaths.admin.act(lang)}>
                {w.cancel}
              </a>
            </div>
          </form>
        )}
      </div>
    </StaffFrame>
  )
}
