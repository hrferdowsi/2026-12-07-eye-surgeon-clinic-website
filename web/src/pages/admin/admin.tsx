// (cr-8-T40 part 1; cr-11-T54) The admin's pages (F16; S59 to S61; DS-80, DS-112; R56, R58, R84;
// admin.fa.html#users, #user-new): the users table in its own named scrolling region with "New staff
// account" and "Export for Excel" beside the heading and the filters above it, and the new staff
// account with both spellings of the name and, for a doctor, the calendar question (BA-105). The home of cards is staff/home.tsx
// and acting as a user is act.tsx (cr-11-T38). Every control is a POST form or a link;
// filters and pages go by POST, so nothing typed reaches the address. A refused form comes back
// with its summary, which takes focus. The acting banner is the portal chrome's (DS-59).
import {
  portalPaths,
  tehranDate,
  type AdminNewUserVM,
  type AdminUsersVM,
  type CoreLang,
  type FieldError,
  type FormValues,
  type Role,
  type UserRowVM,
} from '@clinic/shared/core'
import { BackLink, Code } from '../../components/portal-chrome.js'
import type { ReactElement, ReactNode } from 'react'
import { Icon } from '../../components/icons.js'
import { adminDict, type AdminDict } from '../../i18n/admin.js'
import { eraseDict } from '../../i18n/admin-erase.js'
import { homeDict } from '../../i18n/home.js'
import { portalDict } from '../../i18n/portal.js'
import {
  ActionForm,
  Csrf,
  FieldErr,
  Notice,
  StaffFrame,
  Summary,
  fid,
  invalid,
  val,
  type StaffForm,
} from '../staff/parts.js'
import { cardRel } from '../portal/patient.js'
import { useStaff, type StaffView } from '../staff/view.js'

/** Each part of a name (Q1). */
const NAME_MAX = 40

const ROLES: readonly Role[] = ['admin', 'doctor', 'assistant', 'patient']

/** The admin's own tabs (admin.fa.html): home, users, requests, figures, history. */
export function AdminNav({
  at,
}: {
  at: 'home' | 'users' | 'requests' | 'figures' | 'history' | 'other'
}): ReactElement {
  const s = useStaff()
  const w = adminDict(s.lang)
  const links = [
    { key: 'home', href: portalPaths.admin.home(s.lang), label: w.nav.home },
    { key: 'users', href: portalPaths.admin.users(s.lang), label: w.nav.users },
    { key: 'requests', href: portalPaths.staff.adminRequests(s.lang), label: w.nav.requests },
    { key: 'figures', href: portalPaths.admin.figures(s.lang), label: w.nav.figures },
    { key: 'history', href: portalPaths.admin.audit(s.lang), label: w.nav.history },
  ]
  return (
    <nav className="tabs tabs--sub" aria-label={w.navLabel}>
      {links.map((l) => (
        <a key={l.key} href={l.href} aria-current={l.key === at ? 'page' : undefined}>
          {l.label}
        </a>
      ))}
    </nav>
  )
}

export const roleName = (s: StaffView, w: AdminDict, u: Pick<UserRowVM, 'role' | 'title'>) =>
  u.role === 'doctor' && u.title !== null
    ? `${portalDict(s.lang).roles.doctor} · ${w.titles[u.title]}`
    : portalDict(s.lang).roles[u.role]

/** The filter's hidden copy, for the pager's and the export's small forms. */
export function Kept({ filter }: { filter: FormValues }): ReactElement {
  return (
    <>
      {Object.entries(filter).map(([k, v]) =>
        typeof v === 'string' && v !== '' && k !== 'page' ? (
          <input key={k} type="hidden" name={k} value={v} />
        ) : null,
      )}
    </>
  )
}

/** Three date fields, `{prefix}_year`, `_month`, `_day`, in the page's calendar (P16). */
export function Date3({
  f,
  name,
  legend,
}: {
  f: StaffForm
  name: 'from' | 'to'
  legend: string
}): ReactElement {
  const s = useStaff()
  const w = adminDict(s.lang)
  const err = f.errors.find((e) => e.field === name)
  const errId = `${fid(f, name)}-e`
  const field = (k: 'year' | 'month' | 'day', size: number) => {
    const n = `${name}_${k}` as const
    return (
      <div className="field">
        <label className="label small" htmlFor={fid(f, n)}>
          {w.users[k]}
        </label>
        <input
          className="input"
          id={fid(f, n)}
          name={n}
          inputMode="numeric"
          autoComplete="off"
          maxLength={size}
          defaultValue={val(f, n)}
          aria-invalid={err === undefined ? undefined : true}
          aria-describedby={err === undefined ? undefined : errId}
        />
      </div>
    )
  }
  return (
    <fieldset className="field" id={fid(f, name)} tabIndex={err === undefined ? undefined : -1}>
      <legend className="label small">{legend}</legend>
      <div className="date3">
        {field('day', 2)}
        {field('month', 2)}
        {field('year', 4)}
      </div>
      <FieldErr f={f} field={name} />
    </fieldset>
  )
}

export function StatusTag({ status }: { status: UserRowVM['status'] }): ReactElement {
  const s = useStaff()
  const tone = { active: '', disabled: ' tag--off', locked: ' tag--new', must_change: ' tag--new' }
  return (
    <span className={`tag${tone[status]}`}>
      {status === 'active' ? <Icon name="check" /> : null}
      {adminDict(s.lang).statuses[status]}
    </span>
  )
}

/** The users row's own login: the admin's row has no close button (1.18.0, mockup #users). */
const isMe = (s: StaffView, r: UserRowVM) => {
  const me = s.portal?.me.signIn ?? ''
  return me !== '' && (r.signIn === me || r.email === me)
}

/** The one-time password of a login (R51, R54), folded, with its tick: on the users table and on the
 *  user's profile (cr-11-T38). `from=users`: a refused form comes back on the users page. */
export function NewPassword({
  vm,
  r,
  label,
  describedBy,
  checkHere = false,
}: {
  vm: Pick<AdminUsersVM, 'chrome' | 'form'> & {
    /** The profile sends the token alone; `reused` is the users page's answer to a second send. */
    issue?: { token: string; reused?: number | null } | undefined
  }
  r: Pick<UserRowVM, 'id' | 'role'>
  label: string
  describedBy: string
  /** Away from the users page the browser asks for the tick, so a missing one changes no page. */
  checkHere?: boolean
}): ReactElement {
  const s = useStaff()
  const u = adminDict(s.lang).users
  const csrf = vm.chrome.csrf
  const id = `pw-${String(r.id)}`
  const refused = vm.form?.values.login === String(r.id)
  const f: StaffForm = {
    prefix: id,
    values: {},
    errors: refused ? (vm.form?.errors.filter((e) => e.field === 'checked') ?? []) : [],
    messages: { checked: { required: s.t.rec.issueError } },
  }
  const tickErr = f.errors.length > 0
  // (bug cr-11-sit3-functional-3-01, P12) Reload or "back" sent the form a second time: no password.
  const reused = vm.issue?.reused === r.id
  return (
    <details className="more issue" open={refused || reused ? true : undefined}>
      <summary className="btn btn--quiet btn--s" aria-describedby={describedBy}>
        {label}
      </summary>
      <form
        className="form issue__form"
        method="post"
        action={portalPaths.staff.loginPassword(s.lang, r.id)}
        noValidate={!checkHere}
      >
        <Csrf value={csrf} />
        <input type="hidden" name="from" value="users" />
        {vm.issue === undefined ? null : (
          <input type="hidden" name="form_token" value={vm.issue.token} />
        )}
        {refused ? <Summary f={f} /> : null}
        {reused ? (
          <Notice kind="error" role="alert" focus>
            <p>{u.passwordReused}</p>
          </Notice>
        ) : null}
        <p className="small" id={`${id}-note`}>
          {u.passwordNote}
        </p>
        <div className="field">
          <label className="choice choice--plain">
            <input
              type="checkbox"
              name="checked"
              value="yes"
              id={`${id}-checked`}
              required
              aria-invalid={tickErr ? true : undefined}
              aria-describedby={tickErr ? `${id}-checked-e` : undefined}
            />
            <span>{r.role === 'patient' ? s.t.rec.issueTick : u.staffTick}</span>
          </label>
          <FieldErr f={f} field="checked" />
        </div>
        <div className="btn-row">
          <button
            className="btn btn--s"
            type="submit"
            data-sending={s.t.sending}
            aria-describedby={`${id}-note`}
          >
            {s.t.rec.issueDo}
          </button>
        </div>
      </form>
    </details>
  )
}

/** (bugs cr-8-sit10-mobile-3, cr-8-c15-regression-1; R54, R58; admin.fa.html#users) A row's
 *  actions: "Details" opens this login's profile, where acting starts (open non-admin rows);
 *  "New password" is the one-time password form with its tick, sent with `from=users` so its
 *  422 is this page with only this row's form open; close or reopen, never on the own row. */
function RowActions({ vm, r }: { vm: AdminUsersVM; r: UserRowVM }): ReactElement | null {
  const s = useStaff()
  const u = adminDict(s.lang).users
  const csrf = vm.chrome.csrf
  const open = r.status !== 'disabled'
  const me = isMe(s, r)
  const name = `u-${String(r.id)}`
  if (!open && me) return null
  return (
    <div className="btn-row uacts">
      {open && r.role !== 'admin' && !me ? (
        <a
          className="btn btn--quiet btn--s"
          href={`${portalPaths.admin.act(s.lang)}${String(r.id)}/`}
          aria-describedby={name}
        >
          {homeDict(s.lang).acting.open}
        </a>
      ) : null}
      {open && !me ? <NewPassword vm={vm} r={r} label={u.password} describedBy={name} /> : null}
      {me ? null : (
        <ActionForm
          action={portalPaths.admin.user(s.lang, r.id, open ? 'disable' : 'enable')}
          csrf={csrf}
          label={open ? u.disable : u.enable}
          className="btn btn--quiet btn--s"
          describedBy={name}
        />
      )}
    </div>
  )
}

/** S60, DS-80: the users table with its filters, export and pages. */
export function AdminUsersPage({ vm }: { vm: AdminUsersVM }): ReactElement {
  const s = useStaff()
  const w = adminDict(s.lang)
  const u = w.users
  const roles = portalDict(s.lang).roles
  const csrf = vm.chrome.csrf
  const f: StaffForm = {
    prefix: 'uf',
    values: vm.filter,
    errors: vm.errors ?? [],
    messages: u.errors,
  }
  const day = (instant: string) => s.date(tehranDate(instant))
  const action = portalPaths.admin.users(s.lang)
  const pageForm = (n: number, label: string) => (
    <form method="post" action={action}>
      <Csrf value={csrf} />
      <Kept filter={vm.filter} />
      <input type="hidden" name="page" value={String(n)} />
      <button className="btn btn--line btn--s" type="submit">
        {label}
      </button>
    </form>
  )
  return (
    <StaffFrame chrome={vm.chrome} tab="admin">
      <BackLink href={portalPaths.admin.home(s.lang)}>{homeDict(s.lang).title}</BackLink>
      <div className="daybar">
        <h1>{u.title}</h1>
        <div className="btn-row uhead">
          <a className="btn btn--line btn--s" href={portalPaths.admin.newUser(s.lang)}>
            <Icon name="plus" />
            {u.newUser}
          </a>
          {/* The rows of the table below: the filter it was made with, not what is being typed. */}
          <form className="export" method="post" action={portalPaths.admin.export(s.lang)}>
            <Csrf value={csrf} />
            <Kept filter={vm.filter} />
            <button className="btn btn--line btn--s" type="submit">
              <Icon name="doc" />
              {u.export}
            </button>
          </form>
        </div>
      </div>
      {vm.form?.problem == null ? null : (
        <Notice kind="error" role="alert" focus>
          <p>{u.problems[vm.form.problem]}</p>
        </Notice>
      )}
      <form className="filters" method="post" action={action} noValidate aria-label={u.title}>
        <Csrf value={csrf} />
        <Summary f={f} />
        <div className="field">
          <label className="label small" htmlFor="uf-q">
            {u.q}
          </label>
          <input
            className="input"
            id="uf-q"
            name="q"
            type="search"
            autoComplete="off"
            maxLength={80}
            defaultValue={val(f, 'q')}
            {...invalid(f, 'q')}
          />
          <FieldErr f={f} field="q" />
        </div>
        <div className="field">
          <label className="label small" htmlFor="uf-role">
            {u.role}
          </label>
          <select className="input" id="uf-role" name="role" defaultValue={val(f, 'role')}>
            <option value="">{u.all}</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {roles[r]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label small" htmlFor="uf-status">
            {u.status}
          </label>
          <select className="input" id="uf-status" name="status" defaultValue={val(f, 'status')}>
            <option value="">{u.all}</option>
            {(['active', 'must_change', 'locked', 'disabled'] as const).map((k) => (
              <option key={k} value={k}>
                {w.statuses[k]}
              </option>
            ))}
          </select>
        </div>
        <Date3 f={f} name="from" legend={u.from} />
        <Date3 f={f} name="to" legend={u.to} />
        <button className="btn btn--line" type="submit">
          {u.show}
        </button>
      </form>
      {vm.rows.length === 0 ? (
        <p className="soft">{u.noMatch}</p>
      ) : (
        // DS-80: a named scrolling region that a keyboard can reach and scroll
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        <div className="tblwrap" role="region" aria-labelledby="ut-c" tabIndex={0}>
          <table className="tbl">
            <caption id="ut-c">
              {u.caption(s.n(vm.rows.length), s.n(vm.total))}{' '}
              <span className="small soft">{u.captionNote}</span>
            </caption>
            <thead>
              <tr>
                <th scope="col">{u.cols.name}</th>
                <th scope="col">{u.cols.role}</th>
                <th scope="col">{u.cols.signIn}</th>
                <th scope="col">{u.cols.status}</th>
                <th scope="col">{u.cols.linked}</th>
                <th scope="col">{u.cols.created}</th>
                <th scope="col">{u.cols.last}</th>
                <th scope="col">
                  <span className="vh">{u.cols.actions}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {vm.rows.map((r) => (
                <tr key={r.id} data-row={r.id}>
                  <th scope="row" id={`u-${String(r.id)}`}>
                    <bdi>{r.name}</bdi>
                  </th>
                  <td>{roleName(s, w, r)}</td>
                  <td>
                    {/* (bug cr-8-sit10-functional-4) Page digits for a number, never in an email. */}
                    {/^[0-9]+$/.test(r.signIn) ? (
                      <Code>{s.digits(r.signIn)}</Code>
                    ) : (
                      <bdi dir="ltr">{r.signIn}</bdi>
                    )}
                    {r.email === '' || r.email === r.signIn ? null : (
                      <>
                        <br />
                        <bdi dir="ltr">{r.email}</bdi>
                      </>
                    )}
                  </td>
                  <td>
                    <StatusTag status={r.status} />
                  </td>
                  <td>
                    {/* (1.27.9, DS-80; bug cr-11-sit4-mobile-2-2) each record by name, a link, who it is
                        to the account holder, its number; the number alone where the server names none */}
                    {r.linked.length === 0
                      ? u.none
                      : r.linkedRecords === undefined
                        ? r.linked.map((n, i) => (
                            <span key={n}>
                              {i === 0 ? null : s.t.sep}
                              <Code>{s.digits(n)}</Code>
                            </span>
                          ))
                        : r.linkedRecords.map((x) => (
                            <p key={x.id}>
                              <a href={portalPaths.staff.section(s.lang, x.id, 'details')}>
                                <bdi>
                                  {x.first} {x.last}
                                </bdi>
                              </a>{' '}
                              ({eraseDict(s.lang).rels[cardRel(x.relationship)]}){s.t.sep}
                              <Code>{s.digits(x.number)}</Code>
                            </p>
                          ))}
                  </td>
                  <td>{day(r.createdAt)}</td>
                  <td>{r.lastSignInAt === null ? u.never : day(r.lastSignInAt)}</td>
                  <td>
                    <RowActions vm={vm} r={r} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {vm.pages > 1 ? (
        <nav className="btn-row" aria-label={u.pager}>
          {vm.page > 1 ? pageForm(vm.page - 1, u.prev) : null}
          <span>{u.page(s.n(vm.page), s.n(vm.pages))}</span>
          {vm.page < vm.pages ? pageForm(vm.page + 1, u.next) : null}
        </nav>
      ) : null}
      <p className="small soft narrow">{u.note}</p>
    </StaffFrame>
  )
}

/** The form's fields in the page's order, which its summary follows. */
const NEW_USER_FIELDS = [
  'first_fa',
  'last_fa',
  'first_en',
  'last_en',
  'role',
  'title',
  'doctor',
  'email',
] as const

/** S61, R56: a new staff account; the answer is the one-time password page. */
export function AdminNewUserPage({ vm }: { vm: AdminNewUserVM }): ReactElement {
  const s = useStaff()
  const w = adminDict(s.lang)
  const n = w.newUser
  const roles = portalDict(s.lang).roles
  const place = (field: FieldError['field']) => NEW_USER_FIELDS.findIndex((x) => x === field)
  const f: StaffForm = {
    prefix: 'nu',
    values: vm.form.values,
    errors: [...vm.form.errors].sort((a, b) => place(a.field) - place(b.field)),
    messages: n.errors,
  }
  /** One part of a name, in the script the page is not always written in. */
  const name = (field: keyof typeof n.names, inLang: CoreLang) => (
    <div className="field">
      <label className="label" htmlFor={fid(f, field)}>
        {n.names[field]}
      </label>
      <input
        className={inLang === 'en' ? 'input input--tel' : 'input'}
        id={fid(f, field)}
        name={field}
        type="text"
        lang={inLang}
        autoComplete="off"
        autoCapitalize="words"
        maxLength={NAME_MAX}
        required
        defaultValue={val(f, field)}
        {...invalid(f, field)}
      />
      <FieldErr f={f} field={field} />
    </div>
  )
  const radios = (
    field: 'role' | 'title' | 'doctor',
    legend: ReactNode,
    options: readonly { value: string; label: ReactNode }[],
    hint?: string,
  ) => {
    const chosen = val(f, field)
    const e = f.errors.some((x) => x.field === field)
    return (
      <fieldset
        className={field === 'doctor' ? 'field whichcal' : 'field'}
        id={fid(f, field)}
        tabIndex={e ? -1 : undefined}
        aria-describedby={
          [
            hint === undefined ? undefined : `${fid(f, field)}-h`,
            e ? `${fid(f, field)}-e` : undefined,
          ]
            .filter(Boolean)
            .join(' ') || undefined
        }
      >
        <legend className="label">{legend}</legend>
        <div className={field === 'doctor' ? 'choices' : 'choices choices--row'}>
          {options.map((o) => (
            <label className="choice" key={o.value}>
              {/* eslint-disable-next-line jsx-a11y/role-supports-aria-props */}
              <input
                type="radio"
                name={field}
                value={o.value}
                defaultChecked={chosen === o.value}
                aria-invalid={e ? true : undefined}
              />
              {o.label}
            </label>
          ))}
        </div>
        {hint === undefined ? null : (
          <p className="hint" id={`${fid(f, field)}-h`}>
            {hint}
          </p>
        )}
        <FieldErr f={f} field={field} />
      </fieldset>
    )
  }
  return (
    <StaffFrame chrome={vm.chrome} tab="admin">
      <div className="stack">
        <BackLink href={portalPaths.admin.users(s.lang)}>{w.back}</BackLink>
        <h1>{n.title}</h1>
      </div>
      <form
        className="form newstaff"
        method="post"
        action={portalPaths.admin.newUser(s.lang)}
        noValidate
      >
        <Csrf value={vm.chrome.csrf} />
        <input type="hidden" name="form_token" value={vm.form.token} />
        {vm.form.problem === null ? null : (
          <Notice kind="error" role="alert" focus>
            <p>{n.problems[vm.form.problem]}</p>
          </Notice>
        )}
        <Summary f={f} />
        <div className="pairs">
          {name('first_fa', 'fa')}
          {name('last_fa', 'fa')}
        </div>
        <div className="pairs">
          {name('first_en', 'en')}
          {name('last_en', 'en')}
        </div>
        {radios(
          'role',
          n.role,
          (['admin', 'doctor', 'assistant'] as const).map((r) => ({ value: r, label: roles[r] })),
        )}
        {radios(
          'title',
          <>
            {n.title2} <span className="optional">{n.title2Note}</span>
          </>,
          (['doctor', 'optometrist'] as const).map((t) => ({ value: t, label: n.titles[t] })),
          n.titleHint,
        )}
        {/* (R56, BA-105, bug cr-11-T52-regression-1) Asked only when a calendar has no account, and
            shown for a doctor only (portal-days.css). Nothing is chosen in advance. */}
        {vm.calendarsWithoutLogin.length === 0
          ? null
          : radios(
              'doctor',
              n.calendar,
              [
                ...vm.calendarsWithoutLogin.map((c) => ({
                  value: String(c.id),
                  label: (
                    <span>
                      {n.calendarOf(
                        c.name,
                        c.upcoming === undefined ? null : s.n(c.upcoming),
                        c.upcoming === 1,
                      )}
                    </span>
                  ),
                })),
                { value: 'new', label: n.calendarNew },
              ],
              n.calendarHint,
            )}
        <div className="field">
          <label className="label" htmlFor="nu-email">
            {n.email}
          </label>
          <input
            className="input input--tel"
            id="nu-email"
            name="email"
            type="email"
            autoComplete="off"
            autoCapitalize="none"
            maxLength={254}
            required
            defaultValue={val(f, 'email')}
            {...invalid(f, 'email')}
            aria-describedby={['nu-email-h', invalid(f, 'email')['aria-describedby']]
              .filter(Boolean)
              .join(' ')}
          />
          <p className="hint" id="nu-email-h">
            {n.emailHint}
          </p>
          <FieldErr f={f} field="email" />
        </div>
        <div className="btn-row">
          <button className="btn" type="submit" data-sending={s.t.sending}>
            {n.create}
          </button>
          <a className="btn btn--line" href={portalPaths.admin.users(s.lang)}>
            {w.cancel}
          </a>
        </div>
      </form>
    </StaffFrame>
  )
}
