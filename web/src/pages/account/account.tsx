// (cr-8-T7) The account pages (design-spec F10, S35 to S40; mockups account.fa.html and
// account.en.html; DS-56 to DS-58): sign-in, sign-up, the one-time password shown once (the
// patient's at sign-up, the staff version with its printed slip), and the first and the changed
// password. Every form is a POST that works without script (DS-55); passwords are never refilled
// (P4); password fields allow paste and a password manager (autocomplete; WCAG 3.3.8). The
// script-only parts, "show the password", "copy" and "print", are hidden until account.js shows
// them.
import {
  PASSWORD_MIN,
  PORTAL_LIMITS,
  paths,
  portalPaths,
  tehranDate,
  type CoreLang,
  type FieldError,
  type FieldName,
  type OneTimePasswordVM,
  type PasswordVM,
  type SignInVM,
  type SignUpVM,
} from '@clinic/shared/core'
import { Fragment, type ReactElement, type ReactNode } from 'react'
import { Icon } from '../../components/icons.js'
import { ErrorWords, type FormCtx } from '../../components/form-parts.js'
import { PhoneField, officePhone } from '../../components/phone-field.js'
import { EnglishName, NamePair } from '../../components/name-pair.js'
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
import { dict } from '../../i18n/index.js'
import { portalDict, type PortalDict } from '../../i18n/portal.js'
import { serviceOn } from '../../components/service.js'
import { Notice, Say } from '../../components/notice.js'
import { staffView } from '../staff/view.js'

function ErrorLine({ id, children }: { id: string; children: ReactNode }): ReactElement {
  return (
    <p className="error" id={id}>
      <Icon name="stop" />
      {children}
    </p>
  )
}

interface Errs {
  t: PortalDict
  lang: CoreLang
  errors: readonly FieldError[]
}
const errorOf = (e: Errs, field: FieldName) => e.errors.find((x) => x.field === field)
/** {min} is the length of PASSWORD_MIN (Q7), so no sentence holds the number itself. */
const errorText = (e: Errs, err: FieldError) =>
  (e.t.errors[err.field]?.[err.code] ?? '').replace('{min}', num(PASSWORD_MIN, e.lang))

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

/** (DS-110) The rules' lines; the field is described by each of them, not by their list, whose name
 *  would stand for all four. */
const RULES = ['length', 'space', 'personal', 'common'] as const

/** A password input: paste allowed, the autocomplete the field asks for, never refilled (P4). */
function PasswordField({
  id,
  name,
  label,
  autoComplete,
  rules,
  wrong = false,
  e,
  after,
}: {
  id: string
  name: FieldName
  label: string
  autoComplete: 'current-password' | 'new-password'
  /** (DS-110) The rules of a new password, described by the field. */
  rules?: ReactNode
  /** (DS-123, A1) A refused sign-in marks the field without saying which part was wrong. */
  wrong?: boolean
  e: Errs
  after?: ReactNode
}): ReactElement {
  const err = errorOf(e, name)
  const described = [
    rules === undefined ? '' : RULES.map((r) => `${id}-${r}`).join(' '),
    err === undefined ? '' : `${id}-e`,
  ]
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
        aria-invalid={err === undefined && !wrong ? undefined : true}
        aria-describedby={described === '' ? undefined : described}
      />
      {rules}
      {err === undefined ? null : <ErrorLine id={`${id}-e`}>{errorText(e, err)}</ErrorLine>}
      {after}
    </div>
  )
}

/** (cr-11-T28; R53, DS-110) The four rules, there before anything is typed and without script.
 *  account.js ticks a line as it is met: the length, no space, and the last two as far as the page
 *  can know them (its own reader's name and sign-in, the office's name; a repeated character, a
 *  plain run). The server decides (Q7). `data-own` holds only what the page already shows. */
function Rules({
  ctx,
  id,
  own,
}: {
  ctx: PortalCtx
  id: string
  own: readonly string[]
}): ReactElement {
  const a = portalDict(ctx.lang).account
  const line = (kind: (typeof RULES)[number], words: string, data: Record<string, string> = {}) => (
    <li id={`${id}-${kind}`} data-rule={kind} {...data}>
      <Icon name="check" />
      <span>
        {words}
        <span className="vh" data-met="" hidden>
          {`: ${a.ruleMet}`}
        </span>
      </span>
    </li>
  )
  return (
    <>
      <ul className="rules" data-for={id} aria-label={a.rules}>
        {line('length', a.rule.length(num(PASSWORD_MIN, ctx.lang)), {
          'data-min': String(PASSWORD_MIN),
        })}
        {line('space', a.rule.space)}
        {line('personal', a.rule.personal, {
          'data-own': own.join(' ').toLowerCase(),
        })}
        {line('common', a.rule.common)}
      </ul>
      <p className="hint">{a.ruleHint}</p>
    </>
  )
}

// ---------- Sign-in (S35, DS-56) ----------

export function SignInPage({ ctx, vm }: { ctx: PortalCtx; vm: SignInVM }): ReactElement {
  const { lang } = ctx
  const t = portalDict(lang)
  const a = t.account
  const locked = vm.problem === 'locked'
  const expired = vm.problem === 'expired' || vm.problem === 'token_reused'
  const kept = vm.remembered ?? null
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
            <Notice line lang={lang} role="status">
              {a.ended}
            </Notice>
          ) : vm.problem === null ? null : (
            // (bug cr-8-sit2-accessibility-2) The refusal is the page's error summary: focus
            // goes to it, as on sign-up, without the script too (cr-11-sit7-accessibility-2).
            // eslint-disable-next-line jsx-a11y/no-autofocus -- the design moves focus to the refusal
            <Notice line lang={lang} kind="error" role="alert" focus="summary" autoFocus>
              {vm.problem === 'locked' ? a.locked : expired ? a.expired : a.wrong}
              {expired ? (
                <>
                  {' '}
                  <OfficeTel ctx={ctx} />
                </>
              ) : null}
            </Notice>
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
              defaultValue={vm.user === '' ? (kept ?? '') : vm.user}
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
            wrong={vm.problem === 'wrong'}
            e={{ t, lang, errors: [] }}
            after={<ShowPassword t={t} ids={['s-pass']} />}
          />
          <Remember t={t} lang={lang} kept={kept !== null} />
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
          <OfflineNotice t={t} lang={lang} />
        </form>
        <section className="helpbox" aria-labelledby="hb-h">
          <h2 id="hb-h">{a.helpHeading}</h2>
          {/* (cr-11-T123, BA-148) "You can still book": only while the public booking is on */}
          {serviceOn(vm, 'booking') ? (
            <>
              <p>{a.helpText}</p>
              <div className="btn-row">
                <a className="btn" href={paths.booking(lang)}>
                  <Icon name="calendar" />
                  {a.helpBook}
                </a>
              </div>
            </>
          ) : (
            <p>
              {`${dict(lang).bookingOff.text}: `}
              <OfficeTel ctx={ctx} />
            </p>
          )}
          <p className="small soft">
            {a.helpPassword} <OfficeTel ctx={ctx} />
          </p>
        </section>
        <section className="stack signin__new" aria-labelledby="su-h">
          <h2 id="su-h">{a.noAccount}</h2>
          <div className="btn-row">
            <a className="btn btn--line" href={portalPaths.signUp(lang)}>
              {a.create}
            </a>
          </div>
        </section>
      </div>
    </AccountFrame>
  )
}

/** (cr-11-T27; R101, DS-123, DS-173) Remember the patient number on this device: off at first; on,
 *  with the way to stop it, while the device holds one. Sent without the tick, the server forgets
 *  the number. */
function Remember({
  t,
  lang,
  kept,
}: {
  t: PortalDict
  lang: CoreLang
  kept: boolean
}): ReactElement {
  const a = t.account
  return (
    <div className="remember">
      <label className="choice choice--plain">
        <input
          type="checkbox"
          name="remember"
          value="on"
          id="s-keep"
          defaultChecked={kept}
          aria-describedby="s-keep-h"
        />
        <span>{a.remember}</span>
      </label>
      <p className="hint" id="s-keep-h">
        {kept ? a.keptHint : a.rememberHint}
      </p>
      {/* (cr-11-T121, BA-151) account.js empties the field and says so here as the tick goes off. */}
      {kept ? (
        <div role="status" data-forget="s-user">
          <template>
            <Say lang={lang} kind="success">
              {a.forgotten}
            </Say>
          </template>
        </div>
      ) : null}
    </div>
  )
}

/** A11: the words account.js shows when a form is sent offline. */
function OfflineNotice({ t, lang }: { t: PortalDict; lang: CoreLang }): ReactElement {
  return (
    <template data-notice="offline">
      <Notice lang={lang} kind="error" role="alert">
        <p>{t.failed.offline}</p>
      </Notice>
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
  first_en: 'u-first_en',
  last_en: 'u-last_en',
  tel_country: 'u-tel_country',
  tel_cc: 'u-tel_cc',
  tel: 'u-tel',
  email: 'u-mail',
  consent: 'u-consent',
}

export function SignUpPage({ ctx, vm }: { ctx: PortalCtx; vm: SignUpVM }): ReactElement {
  const { lang } = ctx
  const t = portalDict(lang)
  const a = t.account
  const f = vm.form
  const e: Errs = { t, lang, errors: f.errors }
  const val = (k: FieldName) => {
    const v = f.values[k]
    return typeof v === 'string' ? v : ''
  }
  const names: FormCtx = {
    lang,
    form: 'signup',
    prefix: 'u',
    values: f.values,
    errors: f.errors,
    phone: officePhone(ctx.config, lang),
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
          // (bug cr-11-sit10-accessibility-3-4) as the summary
          // eslint-disable-next-line jsx-a11y/no-autofocus -- the design moves focus to the refusal
          <Notice line lang={lang} kind="error" role="alert" focus="summary" autoFocus>
            {a.signUpFailed} <OfficeTel ctx={ctx} />
          </Notice>
        ) : null}
        {f.problem === 'token_reused' ? (
          // eslint-disable-next-line jsx-a11y/no-autofocus -- it is the answer to the send
          <Notice line lang={lang} role="status" focus="summary" autoFocus>
            {a.tokenReused} <OfficeTel ctx={ctx} />{' '}
            <a href={portalPaths.signIn(lang)}>{a.signInLink}</a>
          </Notice>
        ) : null}
        <form
          className="form"
          method="post"
          action={portalPaths.signUp(lang)}
          noValidate
          data-account=""
        >
          {summary.length === 0 ? null : (
            // (bug cr-11-sit7-accessibility-2) without the script too
            // eslint-disable-next-line jsx-a11y/no-autofocus -- the design moves focus to the summary
            <div className="errsum" role="alert" tabIndex={-1} data-focus="" autoFocus>
              <h2>{a.summary(num(summary.length, lang))}</h2>
              <ul>
                {summary.map((x) => (
                  <li key={x.field}>
                    <a href={`#${FIELD_ID[x.field] ?? ''}`}>
                      {/* the phone's refusals are its own words, on every form the same */}
                      {!neither && x.field.startsWith('tel') ? (
                        <ErrorWords f={names} e={x} />
                      ) : (
                        errorText(e, x)
                      )}
                    </a>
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
          <NamePair f={names} whose="own" />
          <fieldset className="field">
            <legend className="label">
              {a.contactLegend} <span className="optional">{a.contactOptional}</span>
            </legend>
            <PhoneField
              f={neither ? { ...names, errors: [] } : names}
              config={ctx.config}
              opens={vm.phoneCountry}
              mark={dict(lang).forms.booking.optional}
              optional
              keep
              describe={neither ? 'u-contact-e' : undefined}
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
          <EnglishName f={names} />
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
          <OfflineNotice t={t} lang={lang} />
        </form>
      </div>
    </AccountFrame>
  )
}

// ---------- The one-time password, shown once (S37, R51, DS-57) ----------

/** (bug cr-8-sit2-functional-2) A staff login's password: a new staff login (`staff`), or a
 *  reissue (`reset`) whose sign-in is an email, not a seven-digit patient number (R50, R56). */
export const isStaffLogin = (vm: Pick<OneTimePasswordVM, 'kind' | 'signIn'>): boolean =>
  vm.kind === 'staff' || (vm.kind === 'reset' && !/^\d{7}$/.test(vm.signIn))

/** (bug cr-11-sit7-functional-2-01) An email that may go on to a next line after "@" and before a dot,
 *  and nowhere else while its parts fit. The text itself is unchanged. */
function breakable(email: string): ReactNode {
  return email.split(/(?<=@)|(?=\.)/).map((part, i) => (
    <Fragment key={i}>
      {i === 0 ? null : <wbr />}
      {part}
    </Fragment>
  ))
}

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
    <div className="otp" role="group" aria-labelledby="otp-h">
      <Notice line lang={ctx.lang} kind="warning" id="otp-h">
        <b>{a.once}</b> {a.onceRest}
      </Notice>
      <dl>
        <div>
          <dt>{staffLogin ? a.signInName : a.number}</dt>
          <dd data-otp-number="">
            {staffLogin ? (
              <bdi className="otp__mail" dir="ltr">
                {breakable(vm.signIn)}
              </bdi>
            ) : (
              <PatientNo value={vm.signIn} lang={ctx.lang} />
            )}
          </dd>
        </div>
        <div>
          <dt>{a.otp}</dt>
          <dd lang="en" data-otp="">
            {vm.password}
          </dd>
        </div>
      </dl>
      <p className="small">
        {a.otpUse} {a.otpDays}
      </p>
      <p className="small">{staff ? (staffLogin ? a.giveItStaff : a.giveIt) : a.saveNumber}</p>
      <div className="btn-row">
        <button className="btn btn--line btn--s" type="button" data-print="" hidden>
          {a.print}
        </button>
        <button
          className="btn btn--line btn--s"
          type="button"
          data-copy={vm.password}
          data-copied={a.copied}
          hidden
        >
          {a.copy}
        </button>
      </div>
      <p className="vh" role="status" data-copy-status="" />
    </div>
  )
}

/** (cr-11-T132; R51a, BA-142, DS-167, MK-90) The sign-in slip: Persian above, English below, on one
 *  sheet that only prints, the same from the button and from the browser's own print. It never says
 *  whose it is: no name, role, phone or email. A staff login signs in with an email, so its slip says
 *  which one without giving it. */
function SignInSlip({ ctx, vm }: { ctx: PortalCtx; vm: OneTimePasswordVM }): ReactElement {
  const { config } = ctx
  const host = new URL(config.site.url).host
  const staffLogin = isStaffLogin(vm)
  const block = (lang: CoreLang) => {
    const a = portalDict(lang).account
    const s = a.slip
    return (
      <div lang={lang} dir={lang === 'fa' ? 'rtl' : 'ltr'}>
        <p className="slip__top">{dict(lang).forms.done.slip.top(config.doctor.name[lang])}</p>
        <h2>{s.heading}</h2>
        <dl>
          <div>
            <dt>{s.page}</dt>
            <dd>
              <bdi dir="ltr">
                {host}
                {portalPaths.signIn(lang).replace(/\/$/, '')}
              </bdi>
            </dd>
          </div>
          <div>
            <dt>{staffLogin ? a.signInName : a.number}</dt>
            <dd>{staffLogin ? s.ownEmail : <PatientNo value={vm.signIn} lang={lang} />}</dd>
          </div>
          <div>
            <dt>{a.otp}</dt>
            <dd>
              <bdi className="slip__code" dir="ltr" lang="en">
                {vm.password}
              </bdi>
            </dd>
          </div>
          <div>
            <dt>{s.useBy}</dt>
            <dd>{s.until(staffView(config, lang, null).dayWithYear(tehranDate(vm.expiresAt)))}</dd>
          </div>
        </dl>
        <ul>
          <li>{s.once}</li>
          <li>{s.keep}</li>
          <li>{staffLogin ? s.tearStaff : s.tear}</li>
          <li>
            {s.help} <bdi dir="ltr">{formatPhone(config.office.phone, lang)}</bdi>
          </li>
        </ul>
      </div>
    )
  }
  return (
    <div className="slip slip--sign-in">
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
          {/* (bug cr-11-sit9-accessibility-2-1) without the script too */}
          {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the design moves focus to it */}
          <h1 tabIndex={-1} data-focus="" autoFocus>
            {a.otpHeading}
          </h1>
          <OtpSheet ctx={ctx} vm={vm} staff={false} />
          <div className="btn-row">
            <a className="btn" href={portalPaths.signIn(ctx.lang)}>
              {a.written}
            </a>
          </div>
        </div>
        <SignInSlip ctx={ctx} vm={vm} />
      </AccountFrame>
    )
  return (
    <PortalFrame ctx={ctx} chrome={vm.chrome} section={isStaffLogin(vm) ? 'admin' : 'patients'}>
      <div className="stack-l">
        {/* (bug cr-11-sit9-accessibility-2-1) without the script too */}
        {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the design moves focus to it */}
        <h1 tabIndex={-1} data-focus="" autoFocus>
          {(vm.owner ?? '') === '' ? a.otpHeadingStaff : a.otpHeadingOwner(vm.owner ?? '')}
        </h1>
        <OtpSheet ctx={ctx} vm={vm} staff />
        {vm.back === null ? null : (
          <div className="btn-row">
            <a className="btn btn--line" href={vm.back}>
              {a.back}
            </a>
          </div>
        )}
      </div>
      <SignInSlip ctx={ctx} vm={vm} />
    </PortalFrame>
  )
}

// ---------- First password and change of password (S38, S39, R51, R53, DS-58) ----------

const PASSWORD_ID: Partial<Record<FieldName, string>> = {
  current: 'p-current',
  new: 'p-new',
  again: 'p-again',
  agree: 'p-agree',
}

export function PasswordPage({ ctx, vm }: { ctx: PortalCtx; vm: PasswordVM }): ReactElement {
  const { lang } = ctx
  const t = portalDict(lang)
  const a = t.account
  const e: Errs = { t, lang, errors: vm.form.errors }
  const { me } = vm.chrome
  const doctor = ctx.config.doctor.name
  // The words of a name, and the sign-in: a number whole, an email's first part.
  const own = [me.name, me.signIn.replace(/@.*$/, ''), doctor.fa, doctor.en]
  const ask = vm.askAgreement === true
  const agreeErr = errorOf(e, 'agree')
  const refusals = vm.form.errors.filter((x) => PASSWORD_ID[x.field] !== undefined)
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
            // (bug cr-11-sit7-accessibility-2) as on sign-in
            // eslint-disable-next-line jsx-a11y/no-autofocus -- the design moves focus to the refusal
            <Notice line lang={lang} kind="error" role="alert" focus="summary" autoFocus>
              {a.lockedPassword}
            </Notice>
          ) : null}
          {refusals.length === 0 ? null : (
            // (bug cr-11-sit7-accessibility-2) as on sign-up
            <div
              className="errsum"
              role="alert"
              tabIndex={-1}
              data-focus=""
              // eslint-disable-next-line jsx-a11y/no-autofocus -- the design moves focus to the summary
              autoFocus={vm.form.problem !== 'locked'}
            >
              <h2>{a.summary(num(refusals.length, lang))}</h2>
              <ul>
                {refusals.map((x) => (
                  <li key={x.field}>
                    <a href={`#${PASSWORD_ID[x.field] ?? ''}`}>{errorText(e, x)}</a>
                  </li>
                ))}
              </ul>
            </div>
          )}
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
            rules={<Rules ctx={ctx} id="p-new" own={own} />}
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
          {/* (Q8, DS-119) Once, for a patient whose record holds no agreement. */}
          {ask ? (
            <div className="stack-s agree">
              <p className="small">
                {a.agreeNote} <a href={paths.privacy(lang)}>{a.privacyLink}</a>
              </p>
              <label className="choice choice--plain">
                <input
                  type="checkbox"
                  name="agree"
                  id="p-agree"
                  value="on"
                  required
                  defaultChecked={vm.form.values.agree === 'on'}
                  aria-invalid={agreeErr === undefined ? undefined : true}
                  aria-describedby={agreeErr === undefined ? undefined : 'p-agree-e'}
                />
                <span>{a.consent}</span>
              </label>
              {agreeErr === undefined ? null : (
                <ErrorLine id="p-agree-e">{errorText(e, agreeErr)}</ErrorLine>
              )}
            </div>
          ) : null}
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
          <OfflineNotice t={t} lang={lang} />
        </form>
      </div>
    </PortalFrame>
  )
}
