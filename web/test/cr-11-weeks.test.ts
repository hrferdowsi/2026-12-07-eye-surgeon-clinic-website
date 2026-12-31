// cr-11-T120: "Go to another date", the list of every bookable week (R20f, BA-150, DS-162, MK-92,
// MK-93; words of content/messages.md, "Going to a later date" and "Working days").
import type { DayVM, Lang, WeekVM } from '@clinic/shared'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Weeks } from '../src/components/weeks.js'

const slot = (value: string, startsAt: string, state: 'free' | 'taken') => ({
  value,
  startsAt,
  state,
})
const open: DayVM = {
  date: '2026-12-12',
  state: 'open',
  slots: [
    slot('2026-12-12T16:00', '2026-12-12T12:30:00Z', 'free'),
    slot('2026-12-12T16:15', '2026-12-12T12:45:00Z', 'taken'),
  ],
}
const full: DayVM = {
  date: '2026-12-14',
  state: 'none_free',
  slots: [slot('2026-12-14T16:00', '2026-12-14T12:30:00Z', 'taken')],
}
const closed: DayVM = { date: '2026-12-16', state: 'closed', slots: [], closedBy: 'doctor' }
const weeks: WeekVM[] = [{ days: [open, full] }, { days: [closed] }]
const draw = (lang: Lang, callOnly = false, inside = false) =>
  renderToStaticMarkup(
    createElement(Weeks, {
      weeks,
      lang,
      closedBy: (d) => `closed by ${d.closedBy ?? 'none'}`,
      callOnly,
      inside,
    }),
  )
const items = (html: string) =>
  [...html.matchAll(/<li>(<(?:a|span class="wk")[\s\S]*?)<\/li>/g)].map((m) => m[1] ?? '')

describe('cr-11-T120: the list of weeks', () => {
  it('BA-150: only a day with a free time is a link, to its week; full and closed say so in words', () => {
    const [a = '', b = '', c = ''] = items(draw('en'))
    expect(a).toContain('<a href="#week-1-h"><b>Saturday 12</b> <small>1 free</small>')
    expect(b).toContain('<b>Monday 14</b> <small>No free time</small>')
    expect(c).toContain('<b>Wednesday 16</b> <small>Closed')
    expect(c).toContain('closed by doctor')
    expect(b + c).not.toContain('<a ')
  })

  it('cr-11-T177, MK-35: on the patient page an English day has open times or none; Persian says one thing', () => {
    const [a = '', b = ''] = items(draw('en', false, true))
    expect(a).toContain('<small>1 open</small>')
    expect(b).toContain('<b>Monday 14</b> <small>No open time</small>')
    expect(draw('fa', false, true)).toBe(draw('fa'))
  })

  it('MK-92: the control, the headings and the last day, in each language', () => {
    const want: Record<Lang, [string, string, string]> = {
      fa: ['رفتن به تاریخ دیگر', 'شنبه ۲۱', 'آنلاین تا چهارشنبه ۲۵ آذر می‌توانید نوبت بگیرید.'],
      en: ['Go to another date', 'Saturday 12', 'You can book online up to Wednesday 16 December.'],
      ar: [
        'الانتقال إلى تار\u064Aخ آخر',
        'السبت 12',
        '\u064Aم\u0643ن\u0643 الحجز عبر الإنترنت حتى الأربعاء 16 د\u064Aسمبر.',
      ],
      tg: ['Гузаштан ба санаи дигар', 'Шанбе 12', 'Онлайн то'],
    }
    for (const lang of ['fa', 'en', 'ar', 'tg'] as const)
      for (const words of want[lang]) expect(draw(lang)).toContain(words)
  })

  it('no weeks, no control', () => {
    expect(
      renderToStaticMarkup(
        createElement(Weeks, { weeks: [], lang: 'fa', closedBy: () => '', callOnly: false }),
      ),
    ).toBe('')
  })
})
