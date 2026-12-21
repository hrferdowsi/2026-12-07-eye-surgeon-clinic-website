// S19, R35: the week's counts, Saturday to Friday.
import { instantOf, paths, type HeardFrom, type StaffWeekVM } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { dayLabel } from '../../format-time.js'
import { staffFa as t } from '../../i18n/staff.js'
import { Notice, StaffFrame, n, reasonName, type StaffCtx } from './parts.js'

const SIX_DAYS = 6 * 86_400_000

function Table({ rows }: { rows: [string, number][] }): ReactElement {
  return (
    <table className="hours">
      <tbody>
        {rows.map(([label, count]) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            <td>{n(count)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function StaffWeekPage({ ctx, vm }: { ctx: StaffCtx; vm: StaffWeekVM }): ReactElement {
  const start = instantOf(vm.weekStart)
  const end = new Date(Date.parse(start) + SIX_DAYS).toISOString()
  const range = `${dayLabel(start, 'fa')} تا ${dayLabel(end, 'fa')}`
  const share = vm.openTimes === 0 ? 0 : Math.round((vm.bookedTimes / vm.openTimes) * 100)
  const reasons = [...ctx.areas.map((a) => a.id), 'other']
    .filter((id) => (vm.byReason[id] ?? 0) > 0)
    .map((id): [string, number] => [reasonName(ctx, id), vm.byReason[id] ?? 0])
  const heard = [...(Object.keys(t.sources) as HeardFrom[]), 'none' as const]
    .filter((k) => (vm.byHeardFrom[k] ?? 0) > 0)
    .map((k): [string, number] => [
      k === 'none' ? t.week.notSaid : t.sources[k],
      vm.byHeardFrom[k] ?? 0,
    ])
  const regions = new Intl.DisplayNames(['fa'], { type: 'region' })
  const country = (c: string) => {
    if (!/^[A-Z]{2}$/.test(c)) return c
    try {
      return regions.of(c) ?? c
    } catch {
      return c
    }
  }
  return (
    <StaffFrame chrome={vm.chrome} tab="week">
      <div className="daybar">
        <h1>{t.week.heading(range)}</h1>
        <div className="btn-row">
          <a className="btn btn--line btn--s" href={paths.staff.weekOf(vm.previous)}>
            {t.week.previous}
          </a>
          {vm.next === null ? null : (
            <a className="btn btn--line btn--s" href={paths.staff.weekOf(vm.next)}>
              {t.week.next}
            </a>
          )}
        </div>
      </div>
      <dl className="stats">
        <div>
          <dt>{t.week.booked}</dt>
          <dd>{n(vm.bookings)}</dd>
        </div>
        <div>
          <dt>{t.week.ofOpen(n(vm.openTimes))}</dt>
          <dd>{`${n(share)}٪`}</dd>
        </div>
        <div>
          <dt>{t.week.requests}</dt>
          <dd>{n(vm.requests)}</dd>
        </div>
        <div>
          <dt>{t.week.noneFree}</dt>
          <dd>{n(vm.requestsNoneFree)}</dd>
        </div>
        <div>
          <dt>{t.week.cancelled}</dt>
          <dd>{n(vm.cancellations)}</dd>
        </div>
        <div>
          <dt>{t.week.abroad}</dt>
          <dd>{n(vm.bookingsAbroad)}</dd>
        </div>
      </dl>
      <div className="staff-split">
        <section className="stack-s" aria-labelledby="w-reason">
          <h2 id="w-reason" className="h-staff">
            {t.week.reason}
          </h2>
          {reasons.length === 0 ? null : <Table rows={reasons} />}
        </section>
        <section className="stack-s" aria-labelledby="w-heard">
          <h2 id="w-heard" className="h-staff">
            {t.week.heard}
          </h2>
          {heard.length === 0 ? null : <Table rows={heard} />}
          <p className="small soft">
            {t.week.langLine(
              {
                fa: n(vm.byLang.fa),
                en: n(vm.byLang.en),
                ar: n(vm.byLang.ar),
                tg: n(vm.byLang.tg),
              },
              n(vm.children),
              n(vm.adults),
            )}
          </p>
          {vm.requestsAbroad.length === 0 ? (
            <p className="small soft">{t.week.abroadNone}</p>
          ) : (
            <p className="small soft">
              {t.week.abroadLine}{' '}
              {vm.requestsAbroad
                .map((r) => t.week.abroadItem(country(r.country), n(r.total), n(r.answered)))
                .join('، ')}
              .
            </p>
          )}
        </section>
      </div>
      {vm.bookings === 0 && vm.requests === 0 && vm.cancellations === 0 ? (
        <Notice>
          <p>{t.week.empty}</p>
        </Notice>
      ) : null}
    </StaffFrame>
  )
}
