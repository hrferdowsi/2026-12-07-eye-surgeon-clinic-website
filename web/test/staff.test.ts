// W9: the staff pages from the fixtures: forms against the contract (openapi.yaml staff routes),
// R31's tags and links, a note holding markup rendered as text, D10's questions as pages.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Renderer } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { STAFF_CSRF, staffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-staff-'))
let renderer: Renderer
const pages = new Map<string, string>()

beforeAll(async () => {
  const outDir = tmp()
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir,
    states: false,
    contentDir: fixtureContent(join(tmp(), 'content')),
    images: () => [THEATRE],
  })
  renderer = createRenderer(outDir)
  for (const s of staffStates(testConfig('sample'))) pages.set(s.id, s.render(renderer))
})

const page = (id: string) => {
  const html = pages.get(`staff-${id}`)
  if (html === undefined) throw new Error(`no staff state ${id}`)
  return html
}
const body = (html: string) => html.slice(html.indexOf('<body'))
const forms = (html: string) =>
  [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/g)].map((m) => m[0])
const names = (form: string) =>
  // The name of a `details` groups the days of the booking's list and is not sent.
  [
    ...new Set(
      [...form.replace(/<details[^>]*>/g, '').matchAll(/\sname="([^"]+)"/g)].map((m) => m[1] ?? ''),
    ),
  ].sort()
const action = (form: string) => /action="([^"]+)"/.exec(form)?.[1] ?? ''

// openapi.yaml: the fields each staff POST takes (request bodies), by route pattern.
// (cr-11-T50, Q1, Q2) The name in two fields and the phone in three parts, with its hidden one.
const PERSON = ['first', 'last', 'first_en', 'last_en', 'tel', 'tel_cc', 'tel_country', 'tel_was']
const CONTRACT: [RegExp, string[]][] = [
  [/^\/staff\/sign-in\/$/, ['pass', 'user']],
  [/^\/staff\/sign-out\/$/, ['csrf']],
  [/^\/staff\/find\/$/, ['csrf', 'q']],
  // (cr-8, openapi "Staff paths of cr-1 to cr-7") StaffBookingForm gains `op` (cr-8-T45, DS-84).
  [
    /^\/staff\/bookings\/$/,
    [
      ...['age', 'child', 'csrf', ...PERSON, 'note', 'op', 'reason', 'request_id', 'slot'],
      // (openapi Q24, cr-11-T130; `doctor` cr-8-T17, `follow_up` cr-8-T36)
      ...['month', 'shown_month', 'doctor', 'follow_up'],
    ],
  ],
  [/^\/staff\/bookings\/\d+\/confirm\/$/, ['csrf']],
  [/^\/staff\/bookings\/\d+\/cancel\/$/, ['csrf', 'free']],
  [/^\/staff\/(bookings|requests)\/\d+\/edit\/$/, ['age', 'child', 'csrf', ...PERSON, 'note']],
  [/^\/staff\/(bookings|requests)\/\d+\/delete\/$/, ['csrf']],
  [/^\/staff\/requests\/\d+\/(called|closed)\/$/, ['csrf']],
  // (cr-8) ClosureForm gains `doctor`: empty closes the whole office (bug cr-8-T29-regression-2).
  [/^\/staff\/closures\/$/, ['back', 'csrf', 'date', 'doctor', 'from', 'note', 'span', 'to']],
  [/^\/staff\/closures\/\d+\/reopen\/$/, ['csrf']],
]

describe('staff pages', () => {
  it('every staff view renders a whole Persian document, never indexed, on the staff stylesheet', () => {
    expect(pages.size).toBeGreaterThanOrEqual(25)
    for (const [id, html] of pages) {
      expect(html, id).toMatch(/^<!doctype html><html lang="fa" dir="rtl">/)
      expect(html, id).toContain('<meta name="robots" content="noindex"/>')
      expect(html, id).toContain('<body class="staff">')
      expect(html, id).not.toContain('hreflang')
    }
  })

  it('every form is method=post with the contract’s field names and, but sign-in, the hidden csrf field', () => {
    let seen = 0
    for (const [id, html] of pages)
      for (const form of forms(body(html))) {
        seen++
        expect(form, id).toMatch(/^<form\b[^>]*\smethod="post"/)
        const to = action(form)
        const rule = CONTRACT.find(([re]) => re.test(to))
        expect(rule, `${id}: ${to}`).toBeDefined()
        for (const name of names(form)) expect(rule?.[1], `${id}: ${to} ${name}`).toContain(name)
        if (!to.endsWith('/sign-in/'))
          expect(form, `${id}: ${to}`).toContain(
            `<input type="hidden" name="csrf" value="${STAFF_CSRF}"/>`,
          )
      }
    expect(seen).toBeGreaterThan(40)
  })

  it('a note holding <script> renders as text', () => {
    const html = body(page('day'))
    expect(html).not.toMatch(/<script>document/)
    expect(html).toContain('&lt;script&gt;document.title=&quot;x&quot;&lt;/script&gt;')
    expect(html.match(/<script\b/g) ?? []).toHaveLength(0)
  })

  it('R31, MK-58: "تأیید نشده" on an unconfirmed booking, "انگلیسی" on an English one, the abroad mark, tel: links', () => {
    const day = page('day')
    expect(day).toContain('<span class="tag tag--new">تأیید نشده</span>')
    expect(day).toContain('<b>انگلیسی</b>')
    expect(day).toContain('<span class="tag">از خارج از ایران</span>')
    expect(day).toContain('href="tel:+989120000011"')
    expect(day).toContain('href="tel:+96890000011"')
  })

  it('R31: a request from abroad names the country and the way in Persian and has no "تماس تا" day', () => {
    const html = page('requests')
    const rows = [...html.matchAll(/<li class="row">[\s\S]*?<\/li>/g)].map((m) => m[0])
    const abroad = rows.find((r) => r.includes('عمان'))
    expect(abroad).toBeDefined()
    expect(abroad).toContain('راه تماس: تلفن')
    expect(abroad).not.toContain('تماس تا')
    expect(rows[0]).toContain('تماس تا:')
    const other = rows.find((r) => r.includes('Atlantis'))
    expect(other).toContain('راه تماس: ایمیل')
  })

  it('R32, D10: the cancel question is a page with the safe choice beside the destructive one', () => {
    const html = page('cancel')
    expect(html).toContain('data-dialog=""')
    expect(html).toMatch(
      /class="btn"[^>]*>لغو نوبت<\/button><a class="btn btn--line" href="\/staff\/day\/2026-12-12\/" data-dialog-close="">نوبت بماند<\/a>/,
    )
    expect(html).toContain('پیامی برای بیمار فرستاده نمی‌شود.')
    const open = /<input[^>]*value="open"[^>]*>/.exec(html)?.[0] ?? ''
    expect(open).toContain('checked=""')
    expect(page('cancel-abroad')).toContain('این شماره از خارج از ایران است.')
  })

  it('R37, D10: the delete questions name the patient and say it cannot be undone', () => {
    expect(page('delete-booking')).toContain('مشخصات مریم نمونه پاک شود؟')
    expect(page('delete-booking')).toContain('این کار برگشت ندارد.')
    expect(page('delete-request')).toContain('href="/staff/requests/"')
  })

  it('S25: a booking from a free row carries its time; the taken state keeps what was typed', () => {
    expect(page('booking-new')).toMatch(
      /<input type="hidden" name="slot" value="\d{4}-\d\d-\d\dT\d\d:\d\d"\/>/,
    )
    const taken = page('booking-taken')
    expect(taken).toContain('این ساعت چند لحظه پیش گرفته شد. ساعت دیگری انتخاب کنید.')
    expect(taken).toMatch(/name="first"[^>]*value="مریم"/)
    expect(taken).toMatch(/name="last"[^>]*value="نمونه"/)
    expect(page('booking-request')).toContain('<input type="hidden" name="request_id" value="1"/>')
  })

  it('the empty and refused states say what the design says', () => {
    expect(page('requests-empty')).toContain('درخواست تازه‌ای نیست.')
    expect(page('closures-empty')).toContain('هیچ روز یا ساعتی بسته نیست.')
    expect(page('find-none')).toContain('نوبتی با این کد یا شماره پیدا نشد.')
    expect(page('signin-wrong')).toContain('نام کاربری یا گذرواژه درست نیست.')
    expect(page('signin-ended')).toContain('برای ادامه دوباره وارد شوید.')
    expect(page('closures')).toContain('در این بازه ۱ نوبت هست.')
  })

  it('W13: the notice after a correction or deletion is a status above the list; none when done is null', () => {
    const notice = (html: string) =>
      /<div class="notice notice--ok" role="status">[\s\S]*?<\/div><\/div>/.exec(body(html))?.[0] ??
      ''
    expect(notice(page('day-corrected'))).toContain('اصلاح ثبت شد.')
    expect(notice(page('day-deleted'))).toContain('نوبت و مشخصات بیمار پاک شد.')
    expect(notice(page('requests-deleted'))).toContain('درخواست و مشخصات بیمار پاک شد.')
    const after = body(page('day-deleted'))
    expect(after.indexOf('پاک شد.')).toBeLessThan(after.indexOf('class="rows'))
    for (const id of ['day', 'requests'])
      expect(body(page(id))).not.toMatch(/اصلاح ثبت شد|مشخصات بیمار پاک شد/)
  })

  it('W13: «بستن این ساعت» sends back=day with its one time', () => {
    const close = forms(body(page('day'))).filter((f) => action(f) === '/staff/closures/')
    expect(close.length).toBeGreaterThan(0)
    for (const f of close) {
      expect(f).toContain('<input type="hidden" name="back" value="day"/>')
      expect(f).toContain('name="span" value="hours"')
    }
  })

  it('bug cr-8-sit1-accessibility-2: when a choice question is the error, its radios carry aria-invalid and its fieldset points at the message', () => {
    const radios = (html: string, name: string) =>
      [...body(html).matchAll(new RegExp(`<input type="radio"[^>]*name="${name}"[^>]*>`, 'g'))].map(
        (m) => m[0],
      )
    const child = radios(page('edit-child-invalid'), 'child')
    expect(child).toHaveLength(2)
    for (const r of child) expect(r).toContain('aria-invalid="true"')
    expect(body(page('edit-child-invalid'))).toMatch(
      /<fieldset class="field" id="[a-z]+-child" tabindex="-1" aria-describedby="[a-z]+-child-e"/,
    )
    // Not when another field is the error.
    for (const r of radios(page('edit-invalid'), 'child')) expect(r).not.toContain('aria-invalid')
    for (const r of radios(page('closures-invalid'), 'span'))
      expect(r).not.toContain('aria-invalid')
    expect(page('edit-child-invalid')).toContain('data-focus="summary"')
  })

  it('no Arabic yeh or kaf in the staff words', () => {
    for (const [id, html] of pages) expect(body(html), id).not.toMatch(/[\u064A\u0643]/)
  })
})
