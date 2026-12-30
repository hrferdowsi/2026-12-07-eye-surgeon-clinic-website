// (cr-8-T6; cr-11-T37, cr-11-20, cr-11-23, cr-11-24) The chrome of every signed-in portal page
// (DS-114, DS-120, DS-121; mockups portal.*.html). In order: the skip link; the bar with the
// office's name (to the home of cards) and the profile pill, and nothing else (the first-password
// page has the other language and "sign out" there instead of the pill, DS-193); the acting tag
// while the admin acts as someone (no close control, its button a POST); the test line (R90); the
// sections of the role; the page with the one-shot notice (P12, role="status"); the idle warning's
// template for session.js (R55, WCAG 2.2.1). The menu is a native details, so it opens and signs
// out without script; session.js adds Escape and closing when the focus leaves.
import {
  paths,
  portalPaths,
  type CoreLang,
  type PortalChromeVM,
  type Role,
  type SiteConfig,
} from '@clinic/shared/core'
import type { ReactElement, ReactNode } from 'react'
import { digits, formatPhone, telHref } from '../format.js'
import { portalDict, type PortalDict, type PortalSection } from '../i18n/portal.js'
import { Icon, type IconName } from './icons.js'
import { Notice } from './notice.js'

export interface PortalCtx {
  config: SiteConfig
  lang: CoreLang
}

const OTHER: Record<CoreLang, CoreLang> = { fa: 'en', en: 'fa' }
export const otherLang = (lang: CoreLang): CoreLang => OTHER[lang]

/** A number in the page's digits (Persian digits on Persian pages, R2). */
export const num = (value: number | string, lang: CoreLang): string => digits(String(value), lang)

/** (cr-11-T7, R2a, DS-101) A code as one run of characters, read left to right; `.code` spaces it
 *  for the eye, so nothing but the code is selected or copied. */
export function Code({ children }: { children: string }): ReactElement {
  return (
    <bdi className="code" dir="ltr">
      {children}
    </bdi>
  )
}

/** A patient number as web/ shows it (P17): in the page's digits, one run. */
export function PatientNo({ value, lang }: { value: string; lang: CoreLang }): ReactElement {
  return <Code>{num(value, lang)}</Code>
}

/** A sign-in as it was typed: a patient number or an email (left to right). */
export function SignInName({ value, lang }: { value: string; lang: CoreLang }): ReactElement {
  return /^\d{7}$/.test(value) ? (
    <PatientNo value={value} lang={lang} />
  ) : (
    <bdi dir="ltr">{value}</bdi>
  )
}

/** The office number as a call link (BA-43): every account page that sends the reader to phone. */
export function OfficeTel({ ctx }: { ctx: PortalCtx }): ReactElement {
  return (
    <a href={telHref(ctx.config.office.phone)}>
      <bdi dir="ltr">{formatPhone(ctx.config.office.phone, ctx.lang)}</bdi>
    </a>
  )
}

/** The hidden CSRF field of every signed-in POST (P10). */
export function Csrf({ value }: { value: string }): ReactElement {
  return <input type="hidden" name="csrf" value={value} />
}

export function roleName(t: PortalDict, role: Role, title: PortalChromeVM['me']['title']): string {
  return role === 'doctor' && title === 'optometrist' ? t.titles.optometrist : t.roles[role]
}

/** A count beside a section or tab name (DS-76), its meaning in hidden text. */
export function Count({ n, lang }: { n: number; lang: CoreLang }): ReactElement {
  return (
    <span className="count">
      {num(n, lang)}
      <span className="vh"> {portalDict(lang).countHidden}</span>
    </span>
  )
}

interface SectionLink {
  key: PortalSection
  href: string
  count: number
}

/** (cr-11-T38, BA-106) The home of cards of whoever's view this is. */
export const homeOf = ({ lang, me }: Pick<PortalChromeVM, 'lang' | 'me'>): string =>
  me.role === 'patient'
    ? portalPaths.portal.home(lang)
    : me.role === 'admin'
      ? portalPaths.admin.home(lang)
      : portalPaths.staff.home(lang)

/** The sections a role may open ("Who sees which control (cr-8)"; DS-60). */
export function sectionsOf(chrome: PortalChromeVM): SectionLink[] {
  const lang = chrome.lang
  const c = chrome.counts
  if (chrome.me.role === 'patient')
    return [
      { key: 'home', href: portalPaths.portal.home(lang), count: 0 },
      { key: 'visits', href: portalPaths.portal.visits(lang), count: 0 },
      // (cr-9-T4, DS-89, BA-70) the questions waiting on the open record, on every patient page
      { key: 'record', href: portalPaths.portal.record(lang), count: chrome.questionsWaiting ?? 0 },
      { key: 'details', href: portalPaths.portal.details(lang), count: 0 },
    ]
  const role = chrome.me.role
  const list: SectionLink[] = [
    { key: 'home', href: homeOf(chrome), count: 0 },
    { key: 'staffVisits', href: portalPaths.staff.today(lang), count: 0 },
    { key: 'patients', href: portalPaths.staff.find(lang), count: 0 },
    { key: 'messages', href: portalPaths.staff.messages(lang), count: c?.unread ?? 0 },
    // (cr-8 cycle 2, change request portal-account-states 3) The section opens the call
    // requests; its count is every request the role answers. A count the server leaves out is 0.
    {
      key: 'requests',
      href: portalPaths.staff.requests(lang),
      count: (c?.callRequests ?? 0) + (c?.changeRequests ?? 0) + (c?.adminRequests ?? 0),
    },
  ]
  if (role !== 'doctor')
    list.push({ key: 'hours', href: portalPaths.staff.doctors(lang), count: 0 })
  if (role === 'admin') list.push({ key: 'admin', href: portalPaths.admin.users(lang), count: 0 })
  return list
}

const SECTION_ICON: Record<PortalSection, IconName> = {
  home: 'home',
  visits: 'calendar',
  record: 'message',
  details: 'user',
  staffVisits: 'calendar',
  patients: 'people',
  messages: 'message',
  requests: 'inbox',
  hours: 'clock',
  admin: 'shield',
}

/** The way back above a page's heading (DS-128): one 44 px line, the arrow and the place's name. */
export function BackLink({ href, children }: { href: string; children: string }): ReactElement {
  return (
    <p>
      <a className="backlink" href={href}>
        <Icon name="back" />
        {children}
      </a>
    </p>
  )
}

/** The first letter of the person's own name, without «دکتر» or "Dr". */
export const initialOf = (name: string, lang: CoreLang): string =>
  num(name.replace(/^(دکتر|Dr\.?)\s+/, '').charAt(0), lang).toUpperCase()

/** (cr-11-T155, R107, BA-162, DS-193) The other language's own name. `lang` and `dir` are on the
 *  word, so a row of the menu keeps the page's direction and its icon stands under the others. */
function OtherWord({ lang }: { lang: CoreLang }): ReactElement {
  const other = otherLang(lang)
  return (
    <span lang={other} dir={other === 'fa' ? 'rtl' : 'ltr'}>
      {portalDict(other).langName}
    </span>
  )
}

/** The bar of the first-password page (P7, DS-193 e): no menu, because every other page leads back
 *  here; the page in the other language, then sign out. */
function MinimalLinks({ chrome, t }: { chrome: PortalChromeVM; t: PortalDict }): ReactElement {
  const other = otherLang(chrome.lang)
  return (
    <>
      <a
        className="ptop__lang"
        href={chrome.otherLangPath}
        lang={other}
        dir={other === 'fa' ? 'rtl' : 'ltr'}
        hrefLang={other}
      >
        {portalDict(other).langName}
      </a>
      <form className="ptop__out" method="post" action={portalPaths.signOut(chrome.lang)}>
        <Csrf value={chrome.csrf} />
        <button type="submit">{t.signOut}</button>
      </form>
    </>
  )
}

/** The profile pill and its menu (R99, BA-113). While the admin acts, the pill is still the
 *  admin's own name and role; the acting tag names the other person. */
function ProfileMenu({ chrome, t }: { chrome: PortalChromeVM; t: PortalDict }): ReactElement {
  const { lang, me, acting, csrf } = chrome
  const name = acting?.admin ?? me.name
  const role = acting === null ? roleName(t, me.role, me.title) : t.roles.admin
  // A login with no name on record is known by its sign-in number or email.
  const shown =
    name === me.signIn ? (
      <SignInName value={name} lang={lang} />
    ) : (
      <bdi className="me__n">{name}</bdi>
    )
  return (
    <details className="me" data-menu="">
      <summary>
        <span className="vh">
          {t.menu.label} {num(name, lang)} {role}
        </span>
        <span className="me__av" aria-hidden="true">
          {initialOf(name, lang)}
        </span>
        <span className="me__name" aria-hidden="true">
          <b>{shown}</b> <small>{role}</small>
        </span>
        <Icon name="down" />
      </summary>
      <div className="me__panel">
        <p className="me__head">
          <b>{shown}</b>
          <small>{role}</small>
        </p>
        {acting === null ? null : (
          <form method="post" action={`${portalPaths.actStop(lang)}#${HOME_HEADING}`}>
            <Csrf value={csrf} />
            <button className="me__stop" type="submit">
              <Icon name="close" />
              {t.menu.stop(acting.as)}
            </button>
          </form>
        )}
        <a
          href={
            me.role === 'patient'
              ? portalPaths.portal.profile(lang)
              : portalPaths.staff.profile(lang)
          }
        >
          <Icon name="user" />
          {t.menu.profile}
        </a>
        {/* (bug cr-8-sit3-regression-2; openapi P13, BA-48) No password link while acting: the
            page answers 403 then. */}
        {acting !== null ? null : (
          <a href={portalPaths.password(lang)}>
            <Icon name="key" />
            {t.changePassword}
          </a>
        )}
        <a className="me__lang" href={chrome.otherLangPath} hrefLang={otherLang(lang)}>
          <Icon name="globe" />
          <OtherWord lang={lang} />
        </a>
        {acting === null && me.role === 'admin' ? (
          <a href={portalPaths.admin.act(lang)}>
            <Icon name="swap" />
            {t.menu.act}
          </a>
        ) : null}
        <form className="me__out" method="post" action={portalPaths.signOut(lang)}>
          <Csrf value={csrf} />
          <button type="submit">
            <Icon name="out" />
            {t.signOut}
          </button>
        </form>
      </div>
    </details>
  )
}

/** Where a change of identity lands: the home's heading. "Act as" and "Stop" are posted with this
 *  fragment, the 303 keeps it, and the browser puts the focus on the heading, with or without
 *  script (bug cr-11-sit3-accessibility-3-1; design-spec "Keyboard order"). */
export const HOME_HEADING = 'home-h'

/** (R58, DS-121) The tag under the bar on every page while the admin acts as someone. */
function ActingTag({ chrome, t }: { chrome: PortalChromeVM; t: PortalDict }): ReactElement | null {
  const a = chrome.acting
  if (a === null) return null
  return (
    <div className="acting" role="region" aria-label={t.acting.region} data-acting="">
      <div className="wrap">
        <p>
          <Icon name="swap" />
          <span>{t.acting.text(a.as, roleName(t, a.role, chrome.me.title))}</span>
        </p>
        <form method="post" action={`${portalPaths.actStop(chrome.lang)}#${HOME_HEADING}`}>
          <Csrf value={chrome.csrf} />
          <button className="btn btn--s" type="submit">
            {t.acting.stop}
          </button>
        </form>
      </div>
    </div>
  )
}

/** The idle warning (R55, F10 #idle) as a template: session.js shows it two minutes before the
 *  limit. It holds every word, so the script holds none. */
function IdleTemplate({ chrome, t }: { chrome: PortalChromeVM; t: PortalDict }): ReactElement {
  return (
    <template
      data-idle={String(chrome.idleSeconds)}
      data-keep={portalPaths.sessionKeep()}
      data-csrf={chrome.csrf}
    >
      <dialog
        className="dialog"
        role="alertdialog"
        aria-labelledby="idle-h"
        aria-describedby="idle-p"
      >
        <h2 id="idle-h">{t.idle.heading}</h2>
        <p id="idle-p">{t.idle.text}</p>
        <div className="btn-row">
          <button className="btn" type="button" data-stay="">
            {t.idle.stay}
          </button>
          <form method="post" action={portalPaths.signOut(chrome.lang)}>
            <Csrf value={chrome.csrf} />
            <button className="btn btn--line" type="submit">
              {t.idle.signOut}
            </button>
          </form>
        </div>
      </dialog>
    </template>
  )
}

/** The one-shot notice after a successful POST (P12, A6); `text`, when given, is the page's own
 *  sentence in place of the generic one (cr-7's W13 on a staff page). */
function OneShot({
  chrome,
  t,
  text,
}: {
  chrome: PortalChromeVM
  t: PortalDict
  text: string | null
}): ReactElement | null {
  const words = text ?? (chrome.notice === null ? null : (t.notices[chrome.notice] ?? null))
  if (words === null) return null
  // (cr-9-T4, bug cr-8-accessibility-p2-1; design-spec "Keyboard order") A form whose page does
  // not change posts to its address with #done: the 303 keeps the fragment, so the answer lands
  // here with focus (tabindex -1) instead of on the body.
  return (
    <Notice
      line
      lang={chrome.lang}
      kind={text === null && chrome.notice === 'act_ended' ? 'information' : 'success'}
      role="status"
      id="done"
      target
    >
      {words}
    </Notice>
  )
}

export function PortalFrame({
  ctx,
  chrome,
  section,
  minimal = false,
  subnav = null,
  staffMain = false,
  notice = null,
  children,
}: {
  ctx: PortalCtx
  chrome: PortalChromeVM
  /** The current section (aria-current), or null on a page of none. */
  section: PortalSection | null
  /** The first-password page (P7): no sections and no menu; the language and "sign out" in the bar. */
  minimal?: boolean
  /** (cr-8-T14a) The tabs inside the section, under its row (staff.fa.html#requests, #hours). */
  subnav?: ReactNode
  /** (cr-8-T14a) A cr-7 staff page: forms.js puts its notices in this main region. */
  staffMain?: boolean
  /** (cr-8-T14a) The page's own one-shot sentence, shown in place of the generic notice. */
  notice?: string | null
  children: ReactNode
}): ReactElement {
  const { config, lang } = ctx
  const t = portalDict(lang)
  const patient = chrome.me.role === 'patient'
  const office = (
    <>
      <Icon name="home" />
      <span>
        <span className="ptop__of">{t.officeOf} </span>
        {config.doctor.name[lang]}
      </span>
    </>
  )
  return (
    <>
      <a className="skip" href="#main">
        {t.skip}
      </a>
      {/* (bug cr-11-sit1-accessibility-4) The bar, the acting tag and the test line are one
          landmark, so that a reader who moves by landmarks meets all three. */}
      <header>
        <div className="ptop on-dark">
          <div className="wrap">
            {minimal ? (
              <span className="ptop__home ptop__home--cut">{office}</span>
            ) : (
              <a className="ptop__home" href={homeOf(chrome)}>
                {office}
              </a>
            )}
            {minimal ? (
              <MinimalLinks chrome={chrome} t={t} />
            ) : (
              <ProfileMenu chrome={chrome} t={t} />
            )}
          </div>
        </div>
        <ActingTag chrome={chrome} t={t} />
        {chrome.testNotice ? <p className="testline">{config.portal.test_line[lang]}</p> : null}
      </header>
      {minimal ? null : (
        <nav className="tabs" aria-label={patient ? t.navPatient : t.navStaff}>
          {sectionsOf(chrome).map((s) => (
            <a key={s.key} href={s.href} aria-current={s.key === section ? 'page' : undefined}>
              <Icon name={SECTION_ICON[s.key]} />
              {t.sections[s.key]}
              {s.count > 0 ? <Count n={s.count} lang={lang} /> : null}
            </a>
          ))}
        </nav>
      )}
      {minimal ? null : subnav}
      <main
        id="main"
        className={staffMain ? 'wrap staff-main' : 'wrap portal-main'}
        tabIndex={-1}
        data-staff-main={staffMain ? '' : undefined}
      >
        <OneShot chrome={chrome} t={t} text={notice} />
        {children}
      </main>
      <IdleTemplate chrome={chrome} t={t} />
    </>
  )
}

/** The header of an account page with no session (sign-in, sign-up, the sign-up password):
 *  the doctor's name to the home page and the same page in the other language. */
export function AccountFrame({
  ctx,
  testNotice,
  otherPath,
  extra,
  children,
}: {
  ctx: PortalCtx
  testNotice: boolean
  /** The same page in the other language; null on a once-only page (P12). */
  otherPath: string | null
  /** A link beside the language link (sign-up: back to sign-in). */
  extra?: ReactNode
  children: ReactNode
}): ReactElement {
  const { config, lang } = ctx
  const t = portalDict(lang)
  const other = otherLang(lang)
  return (
    <>
      <a className="skip" href="#main">
        {t.skip}
      </a>
      <header>
        <div className="staff-top on-dark">
          <div className="wrap">
            {otherPath === null ? (
              <b>{config.doctor.name[lang]}</b>
            ) : (
              <a className="staff-top__home" href={paths.home(lang)}>
                {config.doctor.name[lang]}
              </a>
            )}
            {otherPath === null && extra === undefined ? null : (
              <span className="staff-top__me">
                {extra}
                {otherPath === null ? null : (
                  <a href={otherPath} lang={other} hrefLang={other}>
                    {portalDict(other).langName}
                  </a>
                )}
              </span>
            )}
          </div>
        </div>
        {testNotice ? <p className="testline">{config.portal.test_line[lang]}</p> : null}
      </header>
      <main id="main" className="wrap portal-main" tabIndex={-1}>
        {children}
      </main>
    </>
  )
}
