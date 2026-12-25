// (cr-8-T7) The account pages (design-spec F10, S35 to S40; mockups account.fa.html and
// account.en.html; DS-56 to DS-58): sign-in, sign-up, the one-time password shown once (the
// patient's at sign-up, the staff version with its printed slip), and the first and the changed
// password. Every form is a POST that works without script (DS-55); passwords are never refilled
// (P4); password fields allow paste and a password manager (autocomplete; WCAG 3.3.8). The
// script-only parts, "show the password", "copy" and "print", are hidden until account.js shows
// them.
import {
  PORTAL_LIMITS,
  paths,
  portalPaths,
  type FieldError,
  type FieldName,
  type OneTimePasswordVM,
  type PasswordVM,
  type SignInVM,
  type SignUpVM,
} from '@clinic/shared/core'
import type { ReactElement, ReactNode } from 'react'
import { Icon } from '../../components/icons.js'
import { formatPhone } from '../../format.js'
import {
  AccountFrame,
  Csrf,
  OfficeTel,
  PatientNo,
  PortalFrame,
  num,
  otherLang,
  type PortalCtx,
} from '../../components/portal-chrome.js'
import { portalDict, type PortalDict } from '../../i18n/portal.js'

/** A notice: danger with role="alert" for a refusal, plain with role="status" otherwise. */
function Say({
  danger = false,
  role,
  focus = false,
  children,
}: {
  danger?: boolean
  role?: 'alert' | 'status'
  /** The page's one message after a refused send: account.js puts focus on it. */
  focus?: boolean
  children: ReactNode
}): ReactElement {
  return (
    <div
      className={danger ? 'notice notice--danger' : 'notice'}
      role={role}
      tabIndex={focus ? -1 : undefined}
      data-focus={focus ? 'summary' : undefined}
    >
      <Icon name={danger ? 'alert' : 'info'} />
      <p>{children}</p>
    </div>
  )
}

function ErrorLine({ id, children }: { id: string; children: ReactNode }): ReactElement {
  return (
    <p className="error" id={id}>
      <Icon name="alert" />
      {children}
    </p>
  )
}

interface Errs {
  t: PortalDict
  errors: readonly FieldError[]
}
const errorOf = (e: Errs, field: FieldName) => e.errors.find((x) => x.field === field)
const errorText = (e: Errs, err: FieldError) => e.t.errors[err.field]?.[err.code] ?? ''

/** "Show the password as I type" (3.3.8): a tick account.js reveals; without script it is not
 *  shown (F10). `ids` are the password inputs it switches. */
function ShowPassword({ t, ids }: { t: PortalDict; ids: string[] }): ReactElement {
  return (
    <label className="choice choice--plain" hidden data-show-wrap="">
      <input type="checkbox" data-show={ids.join(' ')} />
      <span>{t.account.show}</span>
    </label>
  )
}

/** A password input: paste allowed, the autocomplete the field asks for, never refilled (P4). */
function PasswordField({
  id,
  name,
  label,
  autoComplete,
  hint,
  e,
  after,
}: {
  id: string
  name: FieldName
  label: string
  autoComplete: 'current-password' | 'new-password'
  hint?: string
  e: Errs
  after?: ReactNode
}): ReactElement {
  const err = errorOf(e, name)
  const described = [hint === undefined ? '' : `${id}-h`, err === undefined ? '' : `${id}-e`]
    .filter((s) => s !== '')
    .join(' ')
  return (
    <div className="field">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <input
        className="input input--tel"
        id={id}
        name={name}
        type="password"
        autoComplete={autoComplete}
        maxLength={256}
        required
        aria-invalid={err === undefined ? undefined : true}
        aria-describedby={described === '' ? undefined : described}
      />
      {hint === undefined ? null : (
        <p className="hint" id={`${id}-h`}>
          {hint}
        </p>
      )}
      {err === undefined ? null : <ErrorLine id={`${id}-e`}>{errorText(e, err)}</ErrorLine>}
      {after}
    </div>
  )
}

// ---------- Sign-in (S35, DS-56) ----------

export function SignInPage({ ctx, vm }: { ctx: PortalCtx; vm: SignInVM }): ReactElement {
  const { lang } = ctx
  const t = portalDict(lang)
  const a = t.account
  const locked = vm.problem === 'locked'
  return (
    <AccountFrame
      ctx={ctx}
      testNotice={vm.testNotice}
      otherPath={portalPaths.signIn(otherLang(lang))}
    >
      <div className="signin stack-l">
        <h1>{a.signInHeading}</h1>
        <form
          className="form"
          method="post"
          action={portalPaths.signIn(lang)}
          noValidate
          data-account=""
        >
          {vm.problem === 'ended' ? (
            <p className="notice" role="status">
              <Icon name="info" />
              <span>{a.ended}</span>
            </p>
          ) : vm.problem === null ? null : (
            // (bug cr-8-sit2-accessibility-2) The refusal is the page's error summary: focus
            // goes to it, as on sign-up.
            <Say danger role="alert" focus>
              {vm.problem === 'locked'
                ? a.locked
                : vm.problem === 'expired' || vm.problem === 'token_reused'
                  ? a.expired
                  : a.wrong}{' '}
              <OfficeTel ctx={ctx} />
            </Say>
          )}
          <div className="field">
            <label className="label" htmlFor="s-user">
              {a.user}
            </label>
            <input
              className="input input--tel"
              id="s-user"
              name="user"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              inputMode="email"
              dir="ltr"
              maxLength={254}
              required
              defaultValue={vm.user}
              aria-describedby="s-user-h"
            />
            <p className="hint" id="s-user-h">
              {a.userHint}
            </p>
          </div>
          <PasswordField
            id="s-pass"
            name="pass"
            label={a.pass}
            autoComplete="current-password"
            e={{ t, errors: [] }}
            after={<ShowPassword t={t} ids={['s-pass']} />}
          />
          <div className="btn-row">
            <button
              className="btn btn--wide"
              type="submit"
              data-sending={a.sending}
              disabled={locked}
            >
              <Icon name="lock" />
              {a.submit}
            </button>
          </div>
          <p>
            {a.forgot} <OfficeTel ctx={ctx} />
          </p>
          <OfflineNotice t={t} />
        </form>
        <section className="stack signin__new" aria-labelledby="su-h">
          <h2 id="su-h">{a.noAccount}</h2>
          <div className="btn-row">
            <a className="btn btn--line" href={portalPaths.signUp(lang)}>
              {a.create}
            </a>
          </div>
          <p className="small soft">
            {a.noAccountNeeded} <a href={paths.booking(lang)}>{a.bookPlain}</a>
          </p>
        </section>
      </div>
    </AccountFrame>
  )
}

/** A11: the words account.js shows when a form is sent offline. */
function OfflineNotice({ t }: { t: PortalDict }): ReactElement {
  return (
    <template data-notice="offline">
      <div className="notice notice--danger" role="alert">
        <Icon name="alert" />
        <p>{t.failed.offline}</p>
      </div>
    </template>
  )
}

// ---------- Sign-up (S36, R52) ----------

function TextInput({
  id,
  name,
  label,
  e,
  value,
  type = 'text',
  autoComplete,
  hint,
  describedBy,
  small = false,
  required = false,
  ltr = false,
}: {
  id: string
  name: FieldName
  label: string
  e: Errs
  value: string
  type?: 'text' | 'tel' | 'email'
  autoComplete: string
  hint?: string
  /** An error shown elsewhere (the contact group's one line, A8). */
  describedBy?: string
  small?: boolean
  required?: boolean
  ltr?: boolean
}): ReactElement {
  const err = describedBy === undefined ? errorOf(e, name) : undefined
  const invalid = err !== undefined || describedBy !== undefined
  const described = [
    hint === undefined ? '' : `${id}-h`,
    err === undefined ? '' : `${id}-e`,
    describedBy ?? '',
  ]
    .filter((s) => s !== '')
    .join(' ')
  return (
    <div className="field">
      <label className={small ? 'label small' : 'label'} htmlFor={id}>
        {label}
      </label>
      <input
        className={ltr ? 'input input--tel' : 'input'}
        id={id}
        name={name}
        type={type}
        autoComplete={autoComplete}
        {...(type === 'tel' ? { inputMode: 'tel' as const } : {})}
        {...(type === 'email'
          ? { inputMode: 'email' as const, autoCapitalize: 'none', spellCheck: false }
          : {})}
        dir={ltr ? 'ltr' : undefined}
        maxLength={type === 'email' ? 254 : PORTAL_LIMITS.nameMax}
        required={required}
        defaultValue={value}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={described === '' ? undefined : described}
      />
      {hint === undefined ? null : (
        <p className="hint" id={`${id}-h`}>
          {hint}
        </p>
      )}
      {err === undefined ? null : <ErrorLine id={`${id}-e`}>{errorText(e, err)}</ErrorLine>}
    </div>
  )
}

const FIELD_ID: Partial<Record<FieldName, string>> = {
  first: 'u-first',
  last: 'u-last',
  tel: 'u-tel',
  email: 'u-mail',
  consent: 'u-consent',
}

export function SignUpPage({ ctx, vm }: { ctx: PortalCtx; vm: SignUpVM }): ReactElement {
  const { lang } = ctx
  const t = portalDict(lang)
  const a = t.account
  const f = vm.form
  const e: Errs = { t, errors: f.errors }
  const val = (k: FieldName) => {
    const v = f.values[k]
    return typeof v === 'string' ? v : ''
  }
  // A8: neither given is one sentence for the group, not one per field.
  const neither = errorOf(e, 'tel')?.code === 'required' && errorOf(e, 'email')?.code === 'required'
  const summary = f.errors.filter((x) => !(neither && x.field === 'email'))
  const consentErr = errorOf(e, 'consent')
  return (
    <AccountFrame
      ctx={ctx}
      testNotice={vm.testNotice}
      otherPath={portalPaths.signUp(otherLang(lang))}
      extra={<a href={portalPaths.signIn(lang)}>{a.signInLink}</a>}
    >
      <div className="stack-l narrow-form">
        <h1>{a.signUpHeading}</h1>
        {f.problem === 'failed' ? (
          <Say danger role="alert">
            {a.signUpFailed} <OfficeTel ctx={ctx} />
          </Say>
        ) : null}
        {f.problem === 'token_reused' ? (
          <Say role="status">
            {a.tokenReused} <OfficeTel ctx={ctx} />{' '}
            <a href={portalPaths.signIn(lang)}>{a.signInLink}</a>
          </Say>
        ) : null}
        <form
          className="form"
          method="post"
          action={portalPaths.signUp(lang)}
          noValidate
          data-account=""
        >
          {summary.length === 0 ? null : (
            <div className="errsum" role="alert" tabIndex={-1} data-focus="">
              <h2>{a.summary(num(summary.length, lang))}</h2>
              <ul>
                {summary.map((x) => (
                  <li key={x.field}>
                    <a href={`#${FIELD_ID[x.field] ?? ''}`}>{errorText(e, x)}</a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <input type="hidden" name="form_token" value={f.token} />
          <div className="trap" aria-hidden="true">
            <input
              type="text"
              name="company_site"
              tabIndex={-1}
              autoComplete="off"
              defaultValue=""
            />
          </div>
          <div className="pairs">
            <TextInput
              id="u-first"
              name="first"
              label={a.first}
              e={e}
              value={val('first')}
              autoComplete="given-name"
              required
            />
            <TextInput
              id="u-last"
              name="last"
              label={a.last}
              e={e}
              value={val('last')}
              autoComplete="family-name"
              required
            />
          </div>
          <fieldset className="field">
            <legend className="label">
              {a.contactLegend} <span className="optional">{a.contactOptional}</span>
            </legend>
            <TextInput
              id="u-tel"
              name="tel"
              label={a.tel}
              e={e}
              value={val('tel')}
              type="tel"
              autoComplete="tel"
              hint={a.telHint}
              small
              ltr
              {...(neither ? { describedBy: 'u-contact-e' } : {})}
            />
            <TextInput
              id="u-mail"
              name="email"
              label={a.email}
              e={e}
              value={val('email')}
              type="email"
              autoComplete="email"
              small
              ltr
              {...(neither ? { describedBy: 'u-contact-e' } : {})}
            />
            {neither ? (
              <ErrorLine id="u-contact-e">{t.errors.tel?.required ?? ''}</ErrorLine>
            ) : null}
          </fieldset>
          <div className="stack-s">
            <p className="privacy-note">
              {a.privacy} <a href={paths.privacy(lang)}>{a.privacyLink}</a>
            </p>
            <label className="choice choice--plain">
              <input
                type="checkbox"
                name="consent"
                id="u-consent"
                value="on"
                required
                defaultChecked={val('consent') === 'on'}
                aria-invalid={consentErr === undefined ? undefined : true}
                aria-describedby={consentErr === undefined ? undefined : 'u-consent-e'}
              />
              <span>{a.consent}</span>
            </label>
            {consentErr === undefined ? null : (
              <ErrorLine id="u-consent-e">{errorText(e, consentErr)}</ErrorLine>
            )}
          </div>
          <div className="btn-row">
            <button
              className="btn btn--wide"
              type="submit"
              data-sending={a.signUpSubmit}
              disabled={f.problem === 'failed' ? true : undefined}
            >
              {a.signUpSubmit}
            </button>
          </div>
          <p className="small soft">{a.signUpAfter}</p>
          <OfflineNotice t={t} />
        </form>
      </div>
    </AccountFrame>
  )
}

// ---------- The one-time password, shown once (S37, R51, DS-57) ----------

/** "k7mp4tqx9r" as "k7mp4 tqx9r": two groups of five, the space not part of the password. */
export const groupOtp = (password: string): string =>
  password.length === 10 ? `${password.slice(0, 5)} ${password.slice(5)}` : password

/** (bug cr-8-sit2-functional-2) A staff login's password: a new staff login (`staff`), or a
 *  reissue (`reset`) whose sign-in is an email, not a seven-digit patient number (R50, R56). */
export const isStaffLogin = (vm: Pick<OneTimePasswordVM, 'kind' | 'signIn'>): boolean =>
  vm.kind === 'staff' || (vm.kind === 'reset' && !/^\d{7}$/.test(vm.signIn))

function OtpSheet({
  ctx,
  vm,
  staff,
}: {
  ctx: PortalCtx
  vm: OneTimePasswordVM
  staff: boolean
}): ReactElement {
  const t = portalDict(ctx.lang)
  const a = t.account
  const staffLogin = isStaffLogin(vm)
  return (
    <div className="otp noprint" role="group" aria-labelledby="otp-h">
      <p id="otp-h" className="notice notice--key">
        <Icon name="alert" />
        <span>
          <b>{a.once}</b> {staff ? (staffLogin ? a.giveItStaff : a.giveIt) : a.onceRest}
        </span>
      </p>
      <dl>
        <div>
          <dt>{staffLogin ? a.signInName : a.number}</dt>
          <dd data-otp-number="">
            {staffLogin ? (
              <bdi dir="ltr">{vm.signIn}</bdi>
            ) : (
              <PatientNo value={vm.signIn} lang={ctx.lang} />
            )}
          </dd>
        </div>
        <div>
          <dt>{a.otp}</dt>
          <dd lang="en" data-otp="">
            {groupOtp(vm.password)}
          </dd>
        </div>
      </dl>
      <p className="small">
        {a.otpUse} {a.otpDays} {a.otpSpace}
      </p>
      <div className="btn-row noprint">
        <button
          className="btn btn--line btn--s"
          type="button"
          data-copy={vm.password}
          data-copied={a.copied}
          hidden
        >
          {a.copy}
        </button>
        {staff ? (
          <button className="btn btn--line btn--s" type="button" data-print="" hidden>
            {a.print}
          </button>
        ) : null}
      </div>
      <p className="vh" role="status" data-copy-status="" />
    </div>
  )
}

/** The printed sign-in slip (DS-57): address, number, password, the first-sign-in sentence and
 *  the office phone, in both languages, and no name. Only it prints. */
function Slip({ ctx, vm }: { ctx: PortalCtx; vm: OneTimePasswordVM }): ReactElement {
  const host = new URL(ctx.config.site.url).host
  const staffLogin = isStaffLogin(vm)
  const block = (lang: 'fa' | 'en') => {
    const s = portalDict(lang).account.slip
    return (
      <div lang={lang} dir={lang === 'fa' ? 'rtl' : 'ltr'} className="slip__lang">
        <p>
          {staffLogin ? s.pageStaff : s.page}{' '}
          <bdi dir="ltr">
            {host}
            {portalPaths.signIn(lang)}
          </bdi>
        </p>
        <p>
          {staffLogin ? `${portalDict(lang).account.signInName}:` : s.number}{' '}
          <bdi dir="ltr">
            {staffLogin ? vm.signIn : <PatientNo value={vm.signIn} lang={lang} />}
          </bdi>
        </p>
        <p>
          {s.otp} <bdi dir="ltr">{groupOtp(vm.password)}</bdi>
        </p>
        <p>{s.first}</p>
        <p>
          {s.phone} <bdi dir="ltr">{formatPhone(ctx.config.office.phone, lang)}</bdi>
        </p>
      </div>
    )
  }
  return (
    <div className="slip slip-only">
      {block('fa')}
      {block('en')}
    </div>
  )
}

export function OneTimePasswordPage({
  ctx,
  vm,
}: {
  ctx: PortalCtx
  vm: OneTimePasswordVM
}): ReactElement {
  const t = portalDict(ctx.lang)
  const a = t.account
  if (vm.chrome === null)
    return (
      <AccountFrame ctx={ctx} testNotice={false} otherPath={null}>
        <div className="stack-l">
          <h1 tabIndex={-1} data-focus="">
            {a.otpHeading}
          </h1>
          <OtpSheet ctx={ctx} vm={vm} staff={false} />
          <div className="btn-row">
            <a className="btn" href={portalPaths.signIn(ctx.lang)}>
              {a.written}
            </a>
          </div>
        </div>
      </AccountFrame>
    )
  return (
    <PortalFrame ctx={ctx} chrome={vm.chrome} section="patients" search={false}>
      <div className="stack-l">
        <h1 tabIndex={-1} data-focus="" className="noprint">
          {a.otpHeadingStaff}
        </h1>
        <OtpSheet ctx={ctx} vm={vm} staff />
        <Slip ctx={ctx} vm={vm} />
        {vm.back === null ? null : (
          <div className="btn-row noprint">
            <a className="btn btn--line" href={vm.back}>
              {a.back}
            </a>
          </div>
        )}
      </div>
    </PortalFrame>
  )
}

// ---------- First password and change of password (S38, S39, R51, R53, DS-58) ----------

export function PasswordPage({ ctx, vm }: { ctx: PortalCtx; vm: PasswordVM }): ReactElement {
  const { lang } = ctx
  const t = portalDict(lang)
  const a = t.account
  const e: Errs = { t, errors: vm.form.errors }
  const min = vm.staff ? PORTAL_LIMITS.staffPasswordMin : PORTAL_LIMITS.patientPasswordMin
  const hint = vm.staff ? a.staffHint(num(min, lang)) : a.hint(num(min, lang))
  const ids = vm.first ? ['p-new', 'p-again'] : ['p-current', 'p-new', 'p-again']
  const home =
    vm.chrome.me.role === 'patient' ? portalPaths.portal.home(lang) : portalPaths.staff.home(lang)
  return (
    <PortalFrame ctx={ctx} chrome={vm.chrome} section={null} minimal={vm.first}>
      <div className="stack-l">
        <h1>{vm.first ? a.firstHeading : a.changeHeading}</h1>
        {vm.first ? <p className="lead narrow">{a.firstLead}</p> : null}
        <form
          className="form"
          method="post"
          action={portalPaths.password(lang)}
          noValidate
          data-account=""
        >
          {vm.form.problem === 'locked' ? (
            <Say danger role="alert">
              {a.lockedPassword}
            </Say>
          ) : null}
          <Csrf value={vm.chrome.csrf} />
          {vm.first ? null : (
            <PasswordField
              id="p-current"
              name="current"
              label={a.current}
              autoComplete="current-password"
              e={e}
            />
          )}
          <PasswordField
            id="p-new"
            name="new"
            label={a.newPass}
            autoComplete="new-password"
            hint={hint}
            e={e}
          />
          <PasswordField
            id="p-again"
            name="again"
            label={a.again}
            autoComplete="new-password"
            e={e}
            after={<ShowPassword t={t} ids={ids} />}
          />
          {vm.first ? null : <p className="small soft">{a.otherDevices}</p>}
          <div className="btn-row">
            <button
              className={vm.first ? 'btn btn--wide' : 'btn'}
              type="submit"
              data-sending={a.save}
              disabled={vm.form.problem === 'locked' ? true : undefined}
            >
              {a.save}
            </button>
            {vm.first ? null : (
              <a className="btn btn--line" href={home}>
                {a.cancel}
              </a>
            )}
          </div>
          <OfflineNotice t={t} />
        </form>
      </div>
    </PortalFrame>
  )
}
