// cr-11-T177: marketing's words of 2027-01-01 (marketing.md, "Product strings"), where they stand.
// Bugs cr-11-sit7-functional-2-02, sit7-mobile-5, sit8-functional-2-01, sit8-functional-3-07.
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import type { OneTimePasswordVM, PortalBookVM } from '@clinic/shared'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStates } from '../src/fixtures/portal.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { galleryStates } from '../src/fixtures/states.js'
import { homeDict } from '../src/i18n/home.js'
import { dict } from '../src/i18n/index.js'
import { portalDict } from '../src/i18n/portal.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import type { WebRenderer } from '../src/renderer-core.js'
import { changedVm } from './support/changed-vm.js'
import { fixtureContent } from './support/content-fixture.js'

type CoreLang = 'fa' | 'en'
const config = testConfig('sample')
let renderer: WebRenderer

beforeAll(async () => {
  const tmp = () => mkdtempSync(join(tmpdir(), 'web-t177-'))
  const outDir = tmp()
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir,
    contentDir: fixtureContent(join(tmp(), 'content')),
    images: () => [THEATRE],
  })
  renderer = createRenderer(outDir)
})

const portal = (lang: CoreLang, id: string, r = renderer): string => {
  const state = portalStates().find((s) => s.id === id)
  if (state === undefined) throw new Error(`no gallery state ${id}`)
  return state.render(r, lang)
}
const h1 = (html: string) => /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1]

describe('bug cr-11-sit7-functional-2-02: the password page of a staff login says whose it is', () => {
  const owned = (owner?: string) =>
    changedVm(renderer, 'oneTimePassword', (vm: OneTimePasswordVM) =>
      owner === undefined ? vm : { ...vm, owner },
    )
  it.each(['portal-otp-staff', 'portal-otp-staff-reset'])('%s', (id) => {
    expect(h1(portal('en', id, owned('Sara Naderi')))).toBe('One-time password for Sara Naderi')
    expect(h1(portal('fa', id, owned('سارا نادری')))).toBe('رمز یک‌بارمصرف سارا نادری')
    for (const none of [undefined, '']) {
      expect(h1(portal('en', id, owned(none)))).toBe('One-time password')
      expect(h1(portal('fa', id, owned(none)))).toBe('رمز یک‌بارمصرف')
    }
  })
  it('the printed slip never says it', () => {
    const html = portal('en', 'portal-otp-staff', owned('Sara Naderi'))
    const slip = html.slice(html.indexOf('class="slip'))
    expect(slip).toContain('slip__code')
    expect(slip).not.toContain('Sara Naderi')
  })
})

describe('bug cr-11-sit8-functional-3-07 (MK-35): no "free" time inside, no "open" time outside', () => {
  const FREE = /no free time/i
  it('no English staff page and no page of the portal says it', () => {
    const drawn = [
      ...portalStaffStates(config, 'en').map((s) => ({ id: s.id, html: s.render(renderer) })),
      ...portalStates().map((s) => ({ id: s.id, html: s.render(renderer, 'en') })),
    ]
    expect(drawn.filter(({ html }) => FREE.test(html)).map(({ id }) => id)).toEqual([])
    const said = drawn.filter(({ html }) => html.includes('No open time')).map(({ id }) => id)
    for (const id of ['portal-staff-booking-month', 'portal-patient-book-time-two'])
      expect(said).toContain(id)
  })
  it.each([
    ['open', 'The optometrist has no open time at the moment. Call the office or request a call.'],
    ['off', 'The optometrist has no open time at the moment. Call the office.'],
  ])('the optometrist on the patient page, call requests %s', (call, words) => {
    const r = changedVm(renderer, 'book', (vm: PortalBookVM) => ({
      ...vm,
      form: {
        ...vm.form,
        problem: 'no_times',
        values: { ...vm.form.values, whom: 'optometrist', doctor: 'optometrist' },
      },
      switches: { ...vm.switches, call },
    }))
    expect(portal('en', 'portal-patient-book-routine-none', r)).toContain(words)
  })
  it('the public pages keep "free"', () => {
    const html = galleryStates(config).map((s) => s.render(renderer, 'en'))
    expect(html.some((x) => FREE.test(x))).toBe(true)
    expect(html.filter((x) => /no open time/i.test(x))).toEqual([])
    expect(dict('en').cant.optometristOnly).toContain('no free time')
  })
})

describe('the other sentences, word for word', () => {
  it('bug cr-11-sit7-mobile-5: a number with a digit too few or too many', () => {
    const words = {
      fa: 'شماره را بررسی کنید: شاید رقمی کم یا زیاد باشد.',
      en: 'Check the number: a digit may be missing or extra.',
      ar: 'تحقّق من الرقم: ربما تنقصه خانة أو تزيد عليه خانة.',
      tg: 'Рақамро санҷед: шояд як рақам кам ё зиёд бошад.',
    }
    for (const lang of ['fa', 'en', 'ar', 'tg'] as const)
      expect(JSON.stringify(dict(lang).forms.phone)).toContain(words[lang])
  })
  it('bug cr-11-sit8-functional-2-01: a visit linked without a check-in keeps its status', () => {
    expect(portalDict('fa').notices.linked).toBe('نوبت به پرونده وصل شد. وضعیت نوبت تغییری نکرد.')
    expect(portalDict('en').notices.linked).toBe(
      'The booking is linked to the record. Its status has not changed.',
    )
  })
  it('signed out, and the staff profile', () => {
    expect(portal('en', 'portal-signin-ended')).toContain(
      'You are no longer signed in. This happens, for example, after a while without activity. Please sign in again.',
    )
    expect(portal('fa', 'portal-signin-ended')).toContain(
      'دیگر وارد حساب نیستید. این مثلاً پس از مدتی بی‌کاری پیش می‌آید. دوباره وارد شوید.',
    )
    expect(portal('en', 'portal-profile-staff')).toContain(
      'If your name or email is not right, tell the admin.',
    )
    expect(homeDict('fa').profile.correctStaff).toBe(
      'اگر نام یا ایمیل شما درست نیست، به مدیر بگویید.',
    )
  })
})
