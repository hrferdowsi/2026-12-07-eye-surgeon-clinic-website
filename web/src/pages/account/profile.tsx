// (cr-11-T38, R99, BA-113, DS-120; mockups portal.*.html#profile) The signed-in person's own profile:
// the name in both scripts, a patient's sign-in number and email, or the email a staff member signs in
// with (R56), role and title, last sign-in, and "change password". No id is in the address. Staff ask
// the admin to correct theirs; a patient's page leads to their details (R82). While the admin acts,
// the password link is absent, as in the menu (P13).
import {
  nameFor,
  portalPaths,
  tehranDate,
  typedBeside,
  type ProfileFactsVM,
  type ProfileVM,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Icon } from '../../components/icons.js'
import {
  BackLink,
  homeOf,
  initialOf,
  PortalFrame,
  roleName,
  SignInName,
  type PortalCtx,
} from '../../components/portal-chrome.js'
import { homeDict } from '../../i18n/home.js'
import { portalDict } from '../../i18n/portal.js'
import { staffView, type StaffView } from '../staff/view.js'

/** The name in the page's language and in the other one; the sign-in when neither is recorded. */
export function profileNames(p: ProfileFactsVM, lang: 'fa' | 'en') {
  const names = { ...p.nameFa, firstEn: p.nameEn.first, lastEn: p.nameEn.last }
  const fa = nameFor('fa', names)
  // (Q25) The English spelling only when it is whole.
  const en = typedBeside('en', names) === '' && fa !== '' ? '' : nameFor('en', names)
  const [own, other] = lang === 'fa' ? [fa, en] : [en, fa]
  if (own !== '')
    return { own, other, otherLang: lang === 'fa' ? ('en' as const) : ('fa' as const) }
  return { own: other, other: '', otherLang: lang }
}

/** "۱۸ آذر ۱۴۰۵، ۲۱:۳۸" */
export const dayAndTime = (v: StaffView, at: string): string =>
  `${v.date(tehranDate(at))}${v.t.sep}${v.time(at)}`

export function ProfilePage({ ctx, vm }: { ctx: PortalCtx; vm: ProfileVM }): ReactElement {
  const { lang } = ctx
  const { chrome, profile: p } = vm
  const t = portalDict(lang)
  const h = homeDict(lang)
  const w = h.profile
  const v = staffView(ctx.config, lang, chrome)
  const names = profileNames(p, lang)
  const role = roleName(t, p.role, p.title)
  const patient = p.role === 'patient'
  return (
    <PortalFrame ctx={ctx} chrome={chrome} section={null}>
      <div className="stack">
        <BackLink href={homeOf(chrome)}>{h.title}</BackLink>
        <h1>{w.title}</h1>
      </div>
      <div className="profile">
        <div className="profile__who">
          <span className="me__av" aria-hidden="true">
            {initialOf(names.own === '' ? p.signIn : names.own, lang)}
          </span>
          <p>
            <b>
              {names.own === '' ? (
                <SignInName value={p.signIn} lang={lang} />
              ) : (
                <bdi>{names.own}</bdi>
              )}
            </b>
            <span className="soft">
              {names.other === '' ? null : (
                <>
                  <bdi lang={names.otherLang}>{names.other}</bdi>
                  {' · '}
                </>
              )}
              {role}
            </span>
          </p>
        </div>
        <dl className="kv">
          {patient ? (
            <>
              <dt>{w.number}</dt>
              <dd>
                <SignInName value={p.signIn} lang={lang} />
              </dd>
            </>
          ) : null}
          <dt>{patient ? w.email : w.signInEmail}</dt>
          <dd>{p.email === '' ? w.none : <bdi dir="ltr">{p.email}</bdi>}</dd>
          <dt>{w.role}</dt>
          <dd>{role}</dd>
          <dt>{w.last}</dt>
          <dd>{p.lastSignInAt === null ? w.never : dayAndTime(v, p.lastSignInAt)}</dd>
          <dt>{w.created}</dt>
          <dd>{v.date(tehranDate(p.createdAt))}</dd>
        </dl>
        {chrome.acting === null ? (
          <div className="btn-row">
            <a className="btn btn--line" href={portalPaths.password(lang)}>
              <Icon name="key" />
              {t.changePassword}
            </a>
          </div>
        ) : null}
        {patient ? (
          <p className="small soft">
            {w.correctPatient} <a href={portalPaths.portal.details(lang)}>{w.correctLink}</a>
          </p>
        ) : p.role === 'admin' ? null : (
          <p className="small soft">{w.correctStaff}</p>
        )}
      </div>
    </PortalFrame>
  )
}
