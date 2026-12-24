// (cr-8-T40 part 1) The admin's pages (F16; S59 to S61; DS-80; R56, R58, R84; admin.fa.html
// #home, #users, #user-new, #act-start): the home with the open requests, the users table in its
// own named scrolling region with filters above and "Export for Excel" as a button, the new staff
// account, and starting to act as a user with a reason. Every control is a POST form or a link;
// filters and pages go by POST, so nothing typed reaches the address. A refused form comes back
// with its summary, which takes focus. The acting banner is the portal chrome's (DS-59).
import {
  portalPaths,
  tehranDate,
  type AdminActVM,
  type AdminHomeVM,
  type AdminNewUserVM,
  type AdminUsersVM,
  type FormValues,
  type Role,
  type UserRowVM,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Icon } from '../../components/icons.js'
import { adminDict, type AdminDict } from '../../i18n/admin.js'
import { portalDict } from '../../i18n/portal.js'
import {
  ActionForm,
  Csrf,
  FieldErr,
  Input,
  Notice,
  StaffFrame,
  Summary,
  fid,
  invalid,
  val,
  type StaffForm,
} from '../staff/parts.js'
import { useStaff, type StaffView } from '../staff/view.js'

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

const roleName = (s: StaffView, w: AdminDict, u: Pick<UserRowVM, 'role' | 'title'>) =>
  u.role === 'doctor' && u.title !== null
    ? `${portalDict(s.lang).roles.doctor} · ${w.titles[u.title]}`
    : portalDict(s.lang).roles[u.role]

/** S59: the open requests and the admin's tasks. */
export function AdminHomePage({ vm }: { vm: AdminHomeVM }): ReactElement {
  const s = useStaff()
  const w = adminDict(s.lang)
  const roles = portalDict(s.lang).roles
  return (
    <StaffFrame chrome={vm.chrome} tab="admin">
      <AdminNav at="home" />
      <h1>{w.home.title}</h1>
      <section className="stack" aria-labelledby="ah-r">
        <h2 id="ah-r">{w.home.open}</h2>
        {vm.openRequests.length === 0 ? (
          <p className="soft">{w.home.none}</p>
        ) : (
          <ol className="rows">
            {vm.openRequests.map((r) => (
              <li className="row" key={r.id}>
                <span className="row__time small">{s.shortDay(r.at)}</span>
                <div className="row__main">
                  <p className="row__name">
                    <span>{w.kinds[r.kind]}</span>
                    {r.patient === null ? null : (
                      <a href={portalPaths.staff.section(s.lang, r.patient.id, 'details')}>
                        <bdi>
                          {r.patient.first} {r.patient.last}
                        </bdi>
                      </a>
                    )}
                    <span className="tag tag--new">{w.requestStatus[r.status]}</span>
                  </p>
                  <p className="row__meta">
                    <span>
                      <bdi>
                        {w.from(
                          r.raisedBy.login.name,
                          'role' in r.raisedBy.login ? roles[r.raisedBy.login.role] : roles.patient,
                        )}
                      </bdi>
                    </span>
                  </p>
                  {r.reason === '' ? null : (
                    <p>
                      <bdi dir="auto">{r.reason}</bdi>
                    </p>
                  )}
                </div>
                <div className="row__act">
                  <a
                    className="btn btn--line btn--s"
                    href={portalPaths.staff.adminRequests(s.lang)}
                  >
                    {w.home.reply}
                  </a>
                </div>
              </li>
            ))}
          </ol>
        )}
        <p>
          <a href={portalPaths.staff.adminRequests(s.lang)}>{w.home.all}</a>
        </p>
      </section>
      <section className="stack narrow" aria-labelledby="ah-l">
        <h2 id="ah-l">{w.home.tasks}</h2>
        <ul className="stack-s">
          <li>
            <a href={portalPaths.admin.users(s.lang)}>{w.home.taskUsers}</a>
          </li>
          <li>
            <a href={portalPaths.admin.newUser(s.lang)}>{w.home.taskNew}</a>
          </li>
          <li>
            <a href={portalPaths.admin.act(s.lang)}>{w.home.taskAct}</a>
          </li>
          <li>
            <a href={portalPaths.admin.figures(s.lang)}>{w.nav.figures}</a>
          </li>
          <li>
            <a href={portalPaths.admin.audit(s.lang)}>{w.nav.history}</a>
          </li>
        </ul>
      </section>
      <section className="stack narrow" aria-labelledby="ah-p">
        <h2 id="ah-p">{w.home.people}</h2>
        <dl className="pairs-list">
          {ROLES.map((r) => (
            <div key={r}>
              <dt>{roles[r]}</dt>
              <dd>{s.n(vm.counts[r])}</dd>
            </div>
          ))}
        </dl>
      </section>
    </StaffFrame>
  )
}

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

/** A sign-in that is a number (a patient number): written in the page's digits. */
const NUMBER = /^[0-9]+$/

/** The users row's own login: the admin's row has no close button (1.18.0, mockup #users). */
const isMe = (s: StaffView, r: UserRowVM) => {
  const me = s.portal?.me.signIn ?? ''
  return me !== '' && (r.signIn === me || r.email === me)
}

/** (bugs cr-8-sit10-mobile-3, cr-8-c15-regression-1; R54, R58; admin.fa.html#users) A row's
 *  actions: "Work as them" opens the act page with this login chosen (open non-admin rows);
 *  "New password" is the one-time password form with its tick, sent with `from=users` so its
 *  422 is this page with only this row's form open; close or reopen, never on the own row. */
function RowActions({ vm, r }: { vm: AdminUsersVM; r: UserRowVM }): ReactElement | null {
  const s = useStaff()
  const u = adminDict(s.lang).users
  const csrf = vm.chrome.csrf
  const open = r.status !== 'disabled'
  const me = isMe(s, r)
  const id = `pw-${String(r.id)}`
  const refused = vm.form?.values.login === String(r.id)
  const f: StaffForm = {
    prefix: id,
    values: {},
    errors: refused ? (vm.form?.errors.filter((e) => e.field === 'checked') ?? []) : [],
    messages: { checked: { required: s.t.rec.issueError } },
  }
  const tickErr = f.errors.length > 0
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
          {u.actAs}
        </a>
      ) : null}
      {open && !me ? (
        <details className="more issue" open={refused ? true : undefined}>
          <summary className="btn btn--quiet btn--s" aria-describedby={name}>
            {u.password}
          </summary>
          <form
            className="form issue__form"
            method="post"
            action={portalPaths.staff.loginPassword(s.lang, r.id)}
            noValidate
          >
            <Csrf value={csrf} />
            <input type="hidden" name="from" value="users" />
            {vm.form === undefined || vm.form.token === '' ? null : (
              <input type="hidden" name="form_token" value={vm.form.token} />
            )}
            {refused ? <Summary f={f} /> : null}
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
      ) : null}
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
      <AdminNav at="users" />
      <div className="daybar">
        <h1>{u.title}</h1>
        <a className="btn btn--line btn--s" href={portalPaths.admin.newUser(s.lang)}>
          <Icon name="plus" />
          {u.newUser}
        </a>
      </div>
      {vm.form?.problem == null ? null : (
        <Notice danger role="alert" focus>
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
      <form className="export" method="post" action={portalPaths.admin.export(s.lang)}>
        <Csrf value={csrf} />
        <Kept filter={vm.filter} />
        <button className="btn btn--line btn--s" type="submit">
          {u.export}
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
                    <bdi dir={NUMBER.test(r.signIn) ? undefined : 'ltr'}>
                      {NUMBER.test(r.signIn) ? s.digits(r.signIn) : r.signIn}
                    </bdi>
                    {r.email === '' || r.email === r.signIn ? null : (
                      <>
                        <br />
                        <bdi dir="ltr">{r.email}</bdi>
                      </>
                    )}
                  </td>
                  <td>
                    <span
                      className={
                        r.status === 'active'
                          ? 'tag tag--on'
                          : r.status === 'disabled'
                            ? 'tag tag--off'
                            : r.status === 'locked'
                              ? 'tag tag--bad'
                              : 'tag tag--new'
                      }
                    >
                      {w.statuses[r.status]}
                    </span>
                  </td>
                  <td>
                    {r.linked.length === 0 ? (
                      u.none
                    ) : (
                      <bdi>
                        {r.linked.map((n) => s.digits(n)).join(s.lang === 'fa' ? '، ' : ', ')}
                      </bdi>
                    )}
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

/** S61, R56: a new staff account; the answer is the one-time password page. */
export function AdminNewUserPage({ vm }: { vm: AdminNewUserVM }): ReactElement {
  const s = useStaff()
  const w = adminDict(s.lang)
  const n = w.newUser
  const roles = portalDict(s.lang).roles
  const f: StaffForm = {
    prefix: 'nu',
    values: vm.form.values,
    errors: vm.form.errors,
    messages: n.errors,
  }
  const role = val(f, 'role')
  const title = val(f, 'title')
  const radios = (
    field: 'role' | 'title',
    legend: string,
    options: readonly { value: string; label: string }[],
    chosen: string,
    hint?: string,
  ) => {
    const e = f.errors.some((x) => x.field === field)
    return (
      <fieldset
        className="field"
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
        <div className="choices choices--row">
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
      <p>
        <a href={portalPaths.admin.users(s.lang)}>{w.back}</a>
      </p>
      <h1>{n.title}</h1>
      <form className="form" method="post" action={portalPaths.admin.newUser(s.lang)} noValidate>
        <Csrf value={vm.chrome.csrf} />
        <input type="hidden" name="form_token" value={vm.form.token} />
        {vm.form.problem === null ? null : (
          <Notice danger role="alert" focus>
            <p>{n.problems[vm.form.problem]}</p>
          </Notice>
        )}
        <Summary f={f} />
        <div className="pairs">
          <Input f={f} field="name_fa" label={n.nameFa} maxLength={80} />
          <Input f={f} field="name_en" label={n.nameEn} maxLength={80} />
        </div>
        {radios(
          'role',
          n.role,
          (['admin', 'doctor', 'assistant'] as const).map((r) => ({ value: r, label: roles[r] })),
          role,
        )}
        {radios(
          'title',
          n.title2,
          (['doctor', 'optometrist'] as const).map((t) => ({ value: t, label: w.titles[t] })),
          title,
          n.titleHint,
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
        {vm.calendarsWithoutLogin.length === 0 ? null : (
          <div className="field">
            <label className="label" htmlFor="nu-doctor">
              {n.calendar}
            </label>
            <select className="input" id="nu-doctor" name="doctor" defaultValue={val(f, 'doctor')}>
              <option value="">{n.calendarNone}</option>
              {vm.calendarsWithoutLogin.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>
            <FieldErr f={f} field="doctor" />
          </div>
        )}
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

/** R58, BA-48: start acting as a user, with a reason (5 to 200 characters). */
export function AdminActPage({ vm }: { vm: AdminActVM }): ReactElement {
  const s = useStaff()
  const w = adminDict(s.lang)
  const a = w.act
  const f: StaffForm = {
    prefix: 'as',
    values: vm.form.values,
    errors: vm.form.errors,
    messages: a.errors,
  }
  const users = vm.users.filter((u) => u.role !== 'admin' && u.status !== 'disabled')
  const reasonErr = invalid(f, 'reason')
  return (
    <StaffFrame chrome={vm.chrome} tab="admin">
      <p>
        <a href={portalPaths.admin.users(s.lang)}>{w.back}</a>
      </p>
      <h1>{a.title}</h1>
      {vm.form.problem === null ? null : (
        <Notice danger role="alert" focus>
          <p>{a.problems[vm.form.problem]}</p>
        </Notice>
      )}
      {users.length === 0 ? (
        <p className="soft">{a.none}</p>
      ) : (
        <form className="form" method="post" action={portalPaths.admin.act(s.lang)} noValidate>
          <Csrf value={vm.chrome.csrf} />
          <Summary f={f} />
          <div className="field">
            <label className="label" htmlFor="as-login">
              {a.who}
            </label>
            <select
              className="input"
              id="as-login"
              name="login"
              required
              defaultValue={val(f, 'login')}
              {...invalid(f, 'login')}
            >
              <option value="">{a.choose}</option>
              {users.map((u) => (
                <option key={u.id} value={String(u.id)}>
                  {u.name} ({roleName(s, w, u)})
                </option>
              ))}
            </select>
            <FieldErr f={f} field="login" />
          </div>
          <div className="field">
            <label className="label" htmlFor="as-reason">
              {a.reason}
            </label>
            <textarea
              className="input"
              id="as-reason"
              name="reason"
              required
              minLength={5}
              maxLength={200}
              defaultValue={val(f, 'reason')}
              aria-invalid={reasonErr['aria-invalid']}
              aria-describedby={['as-reason-h', reasonErr['aria-describedby']]
                .filter(Boolean)
                .join(' ')}
            />
            <p className="counter" id="as-reason-h">
              {a.reasonHint}
            </p>
            <FieldErr f={f} field={'reason'} />
          </div>
          <div className="btn-row">
            <button className="btn" type="submit" data-sending={s.t.sending}>
              {a.start}
            </button>
            <a className="btn btn--line" href={portalPaths.admin.users(s.lang)}>
              {w.cancel}
            </a>
          </div>
        </form>
      )}
    </StaffFrame>
  )
}
