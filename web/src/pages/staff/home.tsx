// (cr-11-T38, R98, BA-106, DS-113; mockups portal.*.html#assistant, #doctor, #admin) The staff homes:
// the cards the server sends for the role, in its order (what waits first), each with the words of
// content/messages.md. A key whose page is not built yet is not drawn: `sealed`. The reminder of the
// online services (cr-11-T128) stands between the heading and the cards; the visits that must change
// (T131) are the first card.
import {
  portalPaths,
  type AdminHomeVM,
  type HomeCardVM,
  type HomeServicesVM,
  type NameVM,
  type NextVisitVM,
  type StaffHomeVM,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Card, Cards, HomeHead } from '../../components/cards.js'
import { homeDict } from '../../i18n/home.js'
import { daysDict } from '../../i18n/days.js'
import { switchesDict } from '../../i18n/switches.js'
import { StaffFrame } from './parts.js'
import { SwitchesReminder } from './switches.js'
import { useStaff, type StaffView } from './view.js'

const nameIn = (s: StaffView, n: NameVM): string =>
  (s.lang === 'en' && n.firstEn !== '' ? `${n.firstEn} ${n.lastEn}` : `${n.first} ${n.last}`).trim()

function StaffCard({
  c,
  next,
  inOffice,
  services,
}: {
  c: HomeCardVM
  next: readonly NextVisitVM[]
  inOffice: number | undefined
  services: HomeServicesVM | undefined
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
    // (cr-11-T128, BA-106) A doctor's only way to the list; the state in words, no number.
    case 'services': {
      const { state, title } = switchesDict(lang)
      const some = services !== undefined && services.off.length > 0
      return (
        <Card
          lang={lang}
          waits={some}
          href={portalPaths.staff.switches(lang)}
          icon="globe"
          name={title}
          line={!some ? state.on : services.allOff ? state.off : state.some}
        />
      )
    }
    // (cr-11-T126, R68a) Every doctor's own calendar.
    case 'my_days':
      return (
        <Card
          lang={lang}
          href={portalPaths.staff.days(lang)}
          icon="clock"
          {...switchesDict(lang).myDays}
        />
      )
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
      {vm.services === undefined ? null : <SwitchesReminder services={vm.services} />}
      <Cards>
        {/* (BA-146, DS-113; bug cr-11-sit4-mobile-2-1) The admin and the assistants: null for a
            doctor. The name says the number, so there is no disc. */}
        {vm.mustChange == null || vm.mustChange.count === 0 ? null : (
          <Card
            lang={s.lang}
            waits
            href={portalPaths.staff.daysOf(s.lang, vm.mustChange.first, 'office')}
            icon="warn"
            name={daysDict(s.lang).mustChange(s.n(vm.mustChange.count), vm.mustChange.count === 1)}
            line={`${s.dayOf(vm.mustChange.first)} · ${homeDict(s.lang).phonePatient}`}
          />
        )}
        {(vm.cards ?? []).map((c) => (
          <StaffCard key={c.key} c={c} next={next} inOffice={vm.inOffice} services={vm.services} />
        ))}
      </Cards>
    </StaffFrame>
  )
}
