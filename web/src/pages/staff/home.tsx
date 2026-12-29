// (cr-11-T38, R98, BA-106, DS-113; mockups portal.*.html#assistant, #doctor, #admin) The staff homes:
// the cards the server sends for the role, in its order (what waits first), each with the words of
// content/messages.md. A key whose page is not built yet is not drawn: `services` (T128), `my_days`
// (T126) and `sealed`. The reminder of the online services (T128) and the visits that must change
// (T131) go between the heading and the cards.
import {
  portalPaths,
  type AdminHomeVM,
  type HomeCardVM,
  type NameVM,
  type NextVisitVM,
  type StaffHomeVM,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Card, Cards, HomeHead } from '../../components/cards.js'
import { homeDict } from '../../i18n/home.js'
import { StaffFrame } from './parts.js'
import { useStaff, type StaffView } from './view.js'

const nameIn = (s: StaffView, n: NameVM): string =>
  (s.lang === 'en' && n.firstEn !== '' ? `${n.firstEn} ${n.lastEn}` : `${n.first} ${n.last}`).trim()

function StaffCard({
  c,
  next,
  inOffice,
}: {
  c: HomeCardVM
  next: readonly NextVisitVM[]
  inOffice: number | undefined
}): ReactElement | null {
  const s = useStaff()
  const { lang } = s
  const w = homeDict(lang)
  const count = c.count ?? 0
  const waits = count > 0
  const n = s.n(count)
  const counted = (t: { line: (n: string) => string; none: string }) => (waits ? t.line(n) : t.none)
  const base = { lang, waits, count }
  switch (c.key) {
    case 'visits':
      return (
        <Card
          lang={lang}
          waits={waits}
          wide={next.length > 1}
          href={portalPaths.staff.today(lang)}
          icon="calendar"
          name={w.visits.name}
          line={
            <>
              {waits
                ? w.visits.line(n, inOffice === undefined ? undefined : s.n(inOffice))
                : w.visits.none}
              {next.length === 0 ? null : (
                <>
                  {' · '}
                  {w.visits.next}{' '}
                  {next.map((v, i) => (
                    <span key={v.bookingId}>
                      {i === 0 ? null : s.t.sep}
                      {s.time(v.startsAt)} <bdi>{nameIn(s, v.name)}</bdi>
                    </span>
                  ))}
                </>
              )}
            </>
          }
        />
      )
    case 'patients':
      return (
        <Card
          lang={lang}
          href={portalPaths.staff.find(lang)}
          icon="people"
          name={w.patients.name}
          line={s.acts ? w.patients.line : w.patients.lineDoctor}
        />
      )
    case 'messages':
      return (
        <Card
          {...base}
          href={portalPaths.staff.messages(lang)}
          icon="message"
          name={w.messages.name}
          line={counted(w.messages)}
        />
      )
    case 'requests':
      return (
        <Card
          {...base}
          href={portalPaths.staff.requests(lang)}
          icon="inbox"
          name={w.requests.name}
          line={counted(w.requests)}
        />
      )
    case 'my_requests':
      return (
        <Card
          {...base}
          href={portalPaths.staff.adminRequests(lang)}
          icon="inbox"
          name={w.myRequests.name}
          line={counted(w.myRequests)}
        />
      )
    case 'follow_ups':
      return (
        <Card
          {...base}
          href={portalPaths.staff.followUps(lang)}
          icon="repeat"
          name={w.followUps.name}
          line={counted(w.followUps)}
        />
      )
    case 'hours':
      return <Card lang={lang} href={portalPaths.staff.doctors(lang)} icon="clock" {...w.hours} />
    case 'users':
      return <Card lang={lang} href={portalPaths.admin.users(lang)} icon="key" {...w.users} />
    case 'act':
      return <Card lang={lang} href={portalPaths.admin.act(lang)} icon="swap" {...w.act} />
    case 'reports':
      return <Card lang={lang} href={portalPaths.admin.figures(lang)} icon="bars" {...w.reports} />
    case 'history':
      return <Card lang={lang} href={portalPaths.admin.audit(lang)} icon="history" {...w.history} />
    default:
      return null
  }
}

/** The home of the doctor, the optometrist, the assistant and the admin. */
export function StaffHomePage({ vm }: { vm: StaffHomeVM | AdminHomeVM }): ReactElement {
  const s = useStaff()
  const next = 'nextVisits' in vm ? vm.nextVisits : []
  return (
    <StaffFrame chrome={vm.chrome} tab="home">
      {/* (1.27.6) The date and the number in the office, when the server sends them. */}
      <HomeHead
        title={homeDict(s.lang).title}
        {...(vm.today === undefined ? {} : { line: s.dayWithYear(vm.today) })}
      />
      <Cards>
        {(vm.cards ?? []).map((c) => (
          <StaffCard key={c.key} c={c} next={next} inOffice={vm.inOffice} />
        ))}
      </Cards>
    </StaffFrame>
  )
}
