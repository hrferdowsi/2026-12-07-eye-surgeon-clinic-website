// Sign-in (R30), requests (S17, R31) and find (R36). (cr-8-T14a) Requests and find in the page's
// language and chrome; the cr-7 sign-in stays Persian until the portal's sign-in replaces it.
import {
  paths,
  type SiteConfig,
  type StaffFindVM,
  type StaffRequestsVM,
  type StaffSignInVM,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Icon } from '../../components/icons.js'
import { staffFa as t } from '../../i18n/staff.js'
import {
  BookingActions,
  BookingMain,
  Csrf,
  FieldErr,
  Notice,
  RequestRow,
  StaffFrame,
  invalid,
  val,
  type StaffCtx,
  type StaffForm,
} from './parts.js'
import { CallRow, PortalFindPage } from './find.js'
import { useStaff, type WithChrome } from './view.js'

export function StaffSignInPage({
  config,
  vm,
}: {
  config: SiteConfig
  vm: StaffSignInVM
}): ReactElement {
  return (
    <>
      <a className="skip" href="#main">
        {t.skip}
      </a>
      <header className="staff-top on-dark">
        <div className="wrap">
          <b>{t.office(config.doctor.name.fa)}</b>
          <span className="small">{t.staffPage}</span>
        </div>
      </header>
      <main id="main" className="wrap signin stack-l" tabIndex={-1}>
        <h1>{t.signIn.heading}</h1>
        <form className="form" method="post" action={paths.staff.signIn()}>
          {vm.problem === 'wrong' || vm.problem === 'locked' ? (
            <Notice kind="error" role="alert">
              <p>{vm.problem === 'wrong' ? t.signIn.wrong : t.signIn.locked}</p>
            </Notice>
          ) : null}
          {vm.problem === 'ended' ? (
            <Notice role="status">
              <p>{t.signIn.ended}</p>
            </Notice>
          ) : null}
          <div className="field">
            <label className="label" htmlFor="s-user">
              {t.signIn.user}
            </label>
            <input
              className="input input--tel"
              id="s-user"
              name="user"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={64}
              required
              defaultValue={vm.user}
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="s-pass">
              {t.signIn.pass}
            </label>
            <input
              className="input input--tel"
              id="s-pass"
              name="pass"
              type="password"
              autoComplete="current-password"
              maxLength={256}
              required
            />
          </div>
          <div className="btn-row">
            <button className="btn btn--wide" type="submit">
              <Icon name="lock" />
              {t.signIn.submit}
            </button>
          </div>
          <p className="small soft">{t.signIn.accounts}</p>
        </form>
      </main>
    </>
  )
}

export function StaffRequestsPage({
  ctx,
  vm,
}: {
  ctx: StaffCtx
  vm: WithChrome<StaffRequestsVM>
}): ReactElement {
  const s = useStaff()
  const { t, n } = s
  const Row = s.portal === null ? RequestRow : CallRow
  const page = (p: number) => s.path(p === 1 ? paths.staff.requests() : paths.staff.requestsPage(p))
  return (
    <StaffFrame chrome={vm.chrome} tab="requests">
      <div className="daybar">
        <h1>{t.requests.heading}</h1>
        {vm.pages > 1 ? (
          <p className="small soft">{t.requests.page(n(vm.page), n(vm.pages))}</p>
        ) : null}
      </div>
      {vm.items.length === 0 ? (
        <Notice>
          <p>{t.requests.empty(n(ctx.config.booking.retention_months))}</p>
        </Notice>
      ) : (
        <ol className="rows">
          {vm.items.map((r) => (
            <Row key={r.id} ctx={ctx} r={r} csrf={vm.chrome.csrf} />
          ))}
        </ol>
      )}
      {vm.pages > 1 ? (
        <nav className="btn-row pager" aria-label={t.requests.page(n(vm.page), n(vm.pages))}>
          {vm.page > 1 ? (
            <a className="btn btn--line btn--s" href={page(vm.page - 1)}>
              {t.requests.previous}
            </a>
          ) : null}
          {vm.page < vm.pages ? (
            <a className="btn btn--line btn--s" href={page(vm.page + 1)}>
              {t.requests.next}
            </a>
          ) : null}
        </nav>
      ) : null}
    </StaffFrame>
  )
}

export function StaffFindPage({
  ctx,
  vm,
}: {
  ctx: StaffCtx
  vm: WithChrome<StaffFindVM>
}): ReactElement {
  const s = useStaff()
  const { t } = s
  // (cr-8-T14b) In the portal chrome the search finds patients too (find.tsx).
  if (s.portal !== null) return <PortalFindPage ctx={ctx} vm={vm} />
  const f: StaffForm = {
    prefix: 'f',
    values: vm.form.values,
    errors: vm.form.errors,
    messages: { q: t.find.errors },
  }
  const none = vm.searched && vm.bookings.length === 0 && vm.requests.length === 0
  return (
    <StaffFrame chrome={vm.chrome} tab="day">
      <div className="daybar">
        <h1>{t.find.heading}</h1>
      </div>
      <form className="field find" role="search" method="post" action={s.path(paths.staff.find())}>
        <Csrf value={vm.chrome.csrf} />
        <label className="label small" htmlFor="f-q">
          {t.day.findLabel}
        </label>
        <div className="find__row">
          <input
            className="input"
            id="f-q"
            name="q"
            type="search"
            inputMode="search"
            autoComplete="off"
            maxLength={40}
            required
            defaultValue={val(f, 'q')}
            {...invalid(f, 'q')}
          />
          <button className="btn btn--line" type="submit">
            {t.day.find}
          </button>
        </div>
        <FieldErr f={f} field="q" />
      </form>
      {none ? (
        <Notice role="status">
          <p>{t.find.none}</p>
        </Notice>
      ) : null}
      {vm.bookings.length === 0 ? null : (
        <section aria-labelledby="find-b" className="stack-s">
          <h2 id="find-b" className="h-staff">
            {t.find.bookings}
          </h2>
          <ol className="rows">
            {vm.bookings.map((b) => (
              <li key={b.id} className={b.status === 'cancelled' ? 'row row--cancelled' : 'row'}>
                <span className="row__time">{s.time(b.startsAt)}</span>
                <BookingMain ctx={ctx} b={b} withDay />
                <BookingActions b={b} csrf={vm.chrome.csrf} />
              </li>
            ))}
          </ol>
        </section>
      )}
      {vm.requests.length === 0 ? null : (
        <section aria-labelledby="find-r" className="stack-s">
          <h2 id="find-r" className="h-staff">
            {t.find.requests}
          </h2>
          <ol className="rows">
            {vm.requests.map((r) => (
              <RequestRow key={r.id} ctx={ctx} r={r} csrf={vm.chrome.csrf} />
            ))}
          </ol>
        </section>
      )}
    </StaffFrame>
  )
}
