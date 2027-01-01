// (cr-8-T6, T7, T8) The portal chrome, the account pages and the footer's sign-in link, from the
// fixtures: every PortalRenderer function exists; the chrome's order (DS-53, DS-59); the forms
// against openapi.yaml (P4: no password refilled); DS-56 order; DS-57's password; the budgets
// (standards section 10: HTML with its stylesheet 25 kB, scripts 5 kB, session.js 1 kB).
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliCompressSync, constants } from 'node:zlib'
import { PASSWORD_MIN, portalPaths, type CoreLang } from '@clinic/shared'
import { PATIENT_NUMBERS, PRODUCT_ROOT, portalScenario, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite, type BuildResult } from '../src/build/build.js'
import { minifyScript, readScript } from '../src/build/scripts.js'
import { FIXTURE_OTP, PORTAL_CSRF, portalChrome, portalStates } from '../src/fixtures/portal.js'
import { THEATRE } from '../src/images/manifest.js'
import { num, sectionsOf } from '../src/components/portal-chrome.js'
import { portalDict } from '../src/i18n/portal.js'
import { dict } from '../src/i18n/index.js'
import type { WebRenderer } from '../src/renderer-core.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-portal-'))
let renderer: WebRenderer
let outDir: string
let build: BuildResult
const pages = new Map<string, string>()
const LANGS: CoreLang[] = ['fa', 'en']

beforeAll(async () => {
  outDir = tmp()
  build = await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir,
    states: false,
    contentDir: fixtureContent(join(tmp(), 'content')),
    images: () => [THEATRE],
  })
  renderer = createRenderer(outDir)
  for (const lang of LANGS)
    for (const s of portalStates()) pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
})

const page = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/portal-${id}`)
  if (html === undefined) throw new Error(`no portal state ${id}`)
  return html
}
const body = (html: string) => html.slice(html.indexOf('<body'))
const forms = (html: string) =>
  [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/g)].map((m) => m[0])
const names = (form: string) =>
  [...new Set([...form.matchAll(/\sname="([^"]+)"/g)].map((m) => m[1] ?? ''))].sort()
const br = (s: string) =>
  brotliCompressSync(Buffer.from(s), { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length
const at = (html: string, needle: string) => {
  const i = html.indexOf(needle)
  if (i < 0) throw new Error(`not found: ${needle}`)
  return i
}

describe('cr-8-T6: every PortalRenderer function', () => {
  it('exists and renders a whole page with the chrome and its heading (placeholders included)', () => {
    const chrome = portalChrome('en', 'admin')
    const groups = ['portal', 'staffPortal', 'admin'] as const
    // Pages built since take their whole view model and have their own tests (cr-8-T15a:
    // staff-new-record.test.ts; cr-8-T19: staff-day-checkin.test.ts); each is still a function here.
    const built = new Set(['newPatient', 'similar', 'link', 'doctors'])
    // (cr-8-T15b) The record: staff-record.test.ts.
    built.add('record')
    // (cr-8-T35) The versions page: staff-notes.test.ts. The Messages section and one thread:
    // staff-messages.test.ts.
    for (const name of ['versions', 'messages', 'thread']) built.add(name)
    // (cr-8-T27) The patient pages: portal-patient.test.ts.
    for (const name of ['home', 'visits', 'cancel', 'details', 'change', 'addPerson'])
      built.add(name)
    // (cr-8-T28) Booking and the confirmation: cr-8-t28-portal.test.ts. (`record` is above.)
    for (const name of ['book', 'bookDone']) built.add(name)
    // (cr-8-T36) Check-ups due: staff-visits.test.ts.
    built.add('followUps')
    // (cr-8-T40 part 1) The admin's users, new account and acting (admin.home shares the key
    // `home`): admin-pages.test.ts.
    for (const name of ['users', 'newUser', 'act']) built.add(name)
    // (cr-8-T40 part 2) The requests pages, merge, history and figures: admin-pages-2.test.ts.
    for (const name of ['adminRequests', 'changeRequests', 'merge', 'audit', 'figures'])
      built.add(name)
    const later = new Set([
      ...['home', 'suggest', 'linkLogin', 'newMessage', 'switches', 'switchConfirm'].map(
        (n) => `staffPortal.${n}`,
      ),
      ...['profile', 'erase', 'sealed', 'sealedRecord'].map((n) => `admin.${n}`),
    ])
    let count = 0
    for (const g of groups)
      for (const [name, fn] of Object.entries(renderer[g])) {
        // (cr-11 item 9) The functions cr-11 adds: cr-11-placeholders.test.ts.
        if (name === 'oneTimePassword' || later.has(`${g}.${name}`)) continue
        expect(typeof fn, name).toBe('function')
        if (built.has(name)) {
          count += 1
          continue
        }
        const html = (fn as (vm: unknown) => string)({ chrome })
        expect(html.startsWith('<!doctype html><html lang="en" dir="ltr">'), name).toBe(true)
        expect(html, name).toMatch(/<h1[^>]*>[^<]+<\/h1>/)
        expect(html, name).toContain('class="ptop on-dark"')
        count += 1
      }
    // 9 patient pages, 11 staff pages besides the one-time password, 7 admin pages.
    expect(count).toBe(27)
    for (const name of ['signIn', 'signUp', 'oneTimePassword', 'password'] as const)
      expect(typeof renderer.account[name]).toBe('function')
    expect(typeof renderer.staffPortal.oneTimePassword).toBe('function')
  })
})

describe('cr-8-T6: the portal pages', () => {
  it('are noindex, load no site.js or seen.js, and use the portal stylesheet whose hash is in the policy', () => {
    const portalCss = build.css.portal
    const hash = createHash('sha256').update(portalCss).digest('base64')
    expect(build.manifest.csp.styleHashes).toContain(hash)
    for (const [id, html] of pages) {
      expect(html, id).toContain('<meta name="robots" content="noindex"/>')
      expect(html, id).not.toMatch(/site\.[0-9a-f]+\.js/)
      // A staff page (cr-8-T35 on) uses the staff form script (W9); a patient or account page
      // does not.
      if (!html.includes('data-staff-main')) expect(html, id).not.toMatch(/forms\.[0-9a-f]+\.js/)
      expect(html, id).not.toContain('sessionStorage')
      expect(html, id).toContain(portalCss)
    }
  })

  it('a signed-in page loads session.js; the account pages load account.js; sign-in has no session.js', () => {
    expect(page('fa', 'chrome-patient')).toMatch(/<script src="[^"]*session\.[0-9a-f]+\.js" defer/)
    expect(page('fa', 'signin')).not.toContain('session.')
    expect(page('fa', 'signin')).toMatch(/account\.[0-9a-f]+\.js/)
    expect(page('en', 'password-first')).toMatch(/session\.[0-9a-f]+\.js/)
  })

  it('are in no sitemap and not in the service worker list', () => {
    const pub = join(outDir, 'public')
    const sitemap = readFileSync(join(pub, 'sitemap.xml'), 'utf8')
    const sw = readFileSync(join(pub, 'sw.js'), 'utf8')
    for (const path of ['/sign-in/', '/portal/', '/staff/', '/password/']) {
      expect(sitemap).not.toContain(path)
      expect(sw).not.toContain(`"${path}"`)
      expect(sw).not.toContain(`"/en${path}"`)
    }
  })
})

describe('cr-8-T6: the chrome (DS-53, DS-59)', () => {
  it('(DS-114, DS-120) order: skip link, bar (the office to the home, then the menu: name and role, profile, change password, sign-out POST), test line, sections, page', () => {
    for (const lang of LANGS) {
      const l = lang === 'fa' ? '' : '/en'
      const html = body(page(lang, 'chrome-assistant'))
      const order = [
        'class="skip" href="#main"',
        'class="ptop on-dark"',
        `class="ptop__home" href="${l}/staff/"`,
        '<details class="me"',
        `<small>${lang === 'fa' ? 'منشی' : 'Assistant'}</small>`,
        `href="${l}/staff/profile/"`,
        `href="${l}/password/"`,
        `action="${l}/sign-out/"`,
        'class="testline"',
        '<nav class="tabs"',
        '<main id="main"',
      ].map((s) => at(html, s))
      expect(order).toEqual(order.slice().sort((a, b) => a - b))
    }
  })

  it('sign-out and Stop are POST forms with the csrf value; the tag has no close control', () => {
    const html = body(page('en', 'chrome-acting'))
    const all = forms(html)
    const stop = all.filter((f) => f.includes('action="/en/session/act/stop/#home-h"'))
    const out = all.filter((f) => f.includes('action="/en/sign-out/"'))
    // First in the menu and in the tag; the idle warning has a sign-out of its own.
    expect(stop).toHaveLength(2)
    for (const f of [...stop, ...out]) {
      expect(f).toContain('method="post"')
      expect(names(f)).toEqual(['csrf'])
      expect(f).toContain(`value="${PORTAL_CSRF}"`)
    }
    const tag = /<div class="acting"[\s\S]*?<\/form>/.exec(html)?.[0] ?? ''
    expect(tag).toContain('role="region"')
    expect(tag).not.toMatch(/close|بستن|×|aria-label="Close"/i)
    expect(tag).toContain('Acting as Dr Ahmadali Ferdousi (Doctor)')
  })

  it('(DS-121) the acting tag is under the bar and above the test line; without acting there is none', () => {
    for (const lang of LANGS) {
      const html = body(page(lang, 'chrome-acting'))
      const tag = at(html, 'class="acting"')
      expect(tag).toBeGreaterThan(at(html, 'class="ptop on-dark"'))
      expect(tag).toBeLessThan(at(html, '</header>'))
      expect(tag).toBeLessThan(at(html, '<nav class="tabs"'))
    }
    expect(page('fa', 'chrome-assistant')).not.toContain('class="acting"')
  })

  it('sections by role (DS-60, DS-114), the home first: patient 4, doctor 5, assistant 6, admin 7; aria-current on the page', () => {
    const tabs = (html: string) =>
      [...(/<nav class="tabs[^"]*"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? '').matchAll(/<a /g)].length
    expect(tabs(page('fa', 'chrome-patient'))).toBe(4)
    expect(tabs(page('fa', 'chrome-optometrist'))).toBe(5)
    expect(tabs(page('fa', 'chrome-assistant'))).toBe(6)
    expect(tabs(page('fa', 'chrome-admin'))).toBe(7)
    expect(page('en', 'chrome-assistant')).toMatch(
      /href="\/en\/staff\/messages\/" aria-current="page"><svg[\s\S]*?<\/svg>Messages/,
    )
    expect(page('fa', 'chrome-optometrist')).toContain('بینایی‌سنج (اپتومتریست)')
  })

  it('(cr-8 cycle 2) the Requests section opens the call requests; its count adds the call, change and admin requests, a missing count being 0', () => {
    const requests = (chrome: ReturnType<typeof portalChrome>) =>
      sectionsOf(chrome).find((s) => s.key === 'requests')
    for (const lang of ['fa', 'en'] as const) {
      const base = portalChrome(lang, 'assistant')
      expect(requests(base)?.href).toBe(portalPaths.staff.requests(lang))
      // The fixture leaves callRequests out: changeRequests 2 + adminRequests 0.
      expect(requests(base)?.count).toBe(2)
      const all = portalChrome(lang, 'admin', {
        counts: {
          unread: 0,
          changeRequests: 2,
          adminRequests: 1,
          followUpsDue: 0,
          callRequests: 4,
        },
      })
      expect(requests(all)?.count).toBe(7)
      expect(requests(portalChrome(lang, 'assistant', { counts: null }))?.count).toBe(0)
    }
    expect(page('en', 'chrome-assistant')).toContain('href="/en/staff/requests/"')
    expect(page('fa', 'chrome-assistant')).not.toContain('href="/staff/admin-requests/"')
  })

  it('the test line only while the switch is on; the one-shot notice with role="status" (A6)', () => {
    expect(page('fa', 'chrome-patient')).toContain('class="testline"')
    expect(page('fa', 'chrome-optometrist')).not.toContain('class="testline"')
    expect(page('fa', 'chrome-patient-notice')).toMatch(
      // (cr-9-T4) the notice is the #done target: id and tabindex follow role
      /class="notice notice--ok" role="status"[^>]*>[\s\S]*?رمز تازهٔ شما ثبت شد\./,
    )
    expect(page('en', 'chrome-patient-notice')).toContain('Your new password is saved.')
  })

  it("a patient's menu shows the name and the role, not the sign-in number", () => {
    const pill = (lang: 'fa' | 'en') =>
      /<summary[\s\S]*?<\/summary>/.exec(page(lang, 'chrome-patient'))?.[0] ?? ''
    expect(pill('fa')).toContain('<small>بیمار</small>')
    expect(pill('en')).toContain('<small>Patient</small>')
    expect(pill('en')).not.toContain('2000011')
  })

  it('the idle warning is a template with the limit, the keep path and the csrf value', () => {
    const html = page('en', 'chrome-patient')
    expect(html).toMatch(
      /<template data-idle="1800" data-keep="\/session\/keep\/" data-csrf="[^"]+">/,
    )
    expect(html).toContain('Are you still there?')
    expect(page('fa', 'chrome-admin')).toContain('data-idle="7200"')
  })
})

describe('cr-8-T7: the account pages', () => {
  it('each POST form carries the contract fields (openapi.yaml SignInForm, SignUpForm, PasswordForm)', () => {
    const formAt = (html: string, action: string) =>
      forms(html).find((f) => f.includes(`action="${action}"`)) ?? ''
    expect(names(formAt(page('fa', 'signin'), '/sign-in/'))).toEqual(['pass', 'remember', 'user'])
    expect(names(formAt(page('en', 'signup'), '/en/sign-up/'))).toEqual([
      'company_site',
      'consent',
      'email',
      'first',
      'form_token',
      'last',
      'remember_country',
      'tel',
      'tel_cc',
      'tel_country',
      'tel_was',
    ])
    expect(names(formAt(page('fa', 'password-first'), '/password/'))).toEqual([
      'again',
      'csrf',
      'new',
    ])
    expect(names(formAt(page('en', 'password-change'), '/en/password/'))).toEqual([
      'again',
      'csrf',
      'current',
      'new',
    ])
    for (const [id, html] of pages)
      for (const f of forms(body(html))) expect(f, id).toContain('method="post"')
  })

  it('P4, 3.3.8: password inputs are never refilled, set autocomplete, and do not block paste', () => {
    for (const [id, html] of pages)
      for (const input of html.match(/<input[^>]*type="password"[^>]*>/g) ?? []) {
        expect(input, id).not.toMatch(/\svalue=/)
        expect(input, id).toMatch(/autoComplete="(current|new)-password"/i)
        expect(input, id).not.toMatch(/onpaste|onPaste/)
      }
    expect(page('fa', 'signin')).toMatch(/autoComplete="username"/i)
  })

  it('DS-123, MK-55: sign-in in order: heading, user with the slip hint, password, the tick with its hint, button; the help box with booking first, then the phone; then the new account', () => {
    for (const lang of LANGS) {
      const html = body(page(lang, 'signin'))
      const en = lang === 'fa' ? '' : '/en'
      const order = [
        at(html, '<h1>'),
        at(html, 'for="s-user"'),
        at(html, 'id="s-user-h"'),
        at(html, 'for="s-pass"'),
        at(html, 'name="remember"'),
        at(html, 'id="s-keep-h"'),
        at(html, 'type="submit"'),
        at(html, 'class="helpbox"'),
        at(html, `<a class="btn" href="${en}/booking/"`),
        html.indexOf('href="tel:', at(html, 'class="helpbox"')),
        at(html, `<a class="btn btn--line" href="${en}/sign-up/"`),
      ]
      expect(order.every((v, i) => i === 0 || v > (order[i - 1] ?? 0))).toBe(true)
      // BA-43: no reset form, no email link.
      expect(forms(html)).toHaveLength(1)
      expect(html).not.toMatch(/reset|بازیابی/i)
    }
  })

  it('DS-122, MK-54: the heading and the title are the new name', () => {
    expect(page('fa', 'signin')).toContain('<title>ورود به حساب | ')
    expect(page('en', 'signin')).toContain('<title>Sign in | ')
    expect(body(page('fa', 'signin'))).toContain('<h1>ورود به حساب</h1>')
    expect(body(page('en', 'signin'))).toContain('<h1>Sign in</h1>')
  })

  it('DS-123, DS-173, BA-151: the tick is off with the shared-device hint; with a remembered number the field is filled, the tick on, and the hint says how to stop it; a wrong try keeps both', () => {
    for (const lang of LANGS) {
      const a = portalDict(lang).account
      const tick = (id: string) =>
        /<input[^>]*name="remember"[^>]*>/.exec(page(lang, id))?.[0] ?? ''
      expect(tick('signin')).not.toContain('checked')
      expect(page(lang, 'signin')).toContain(a.rememberHint)
      for (const id of ['signin-remembered', 'signin-remembered-wrong']) {
        expect(tick(id), id).toContain('checked=""')
        expect(tick(id)).toContain('aria-describedby="s-keep-h"')
        expect(page(lang, id)).toContain(a.keptHint)
        expect(page(lang, id)).toContain(`value="${PATIENT_NUMBERS.mother}"`)
      }
    }
  })

  it('MK-55: the assistant and a one-time password are in no state of the page, the expired message excepted; "forget this number" nowhere', () => {
    for (const lang of LANGS)
      for (const id of [
        'signin',
        'signin-wrong',
        'signin-locked',
        'signin-ended',
        'signin-remembered',
        'signin-expired',
      ]) {
        const html = page(lang, id)
        expect(html, id).not.toMatch(/منشی|assistant|کارکنان|staff sign in/i)
        expect(html, id).not.toMatch(/فراموش کن|Forget this number/)
        if (id !== 'signin-expired') expect(html, id).not.toMatch(/یک‌بارمصرف|one-time/i)
      }
  })

  it('A1 to A4: one sentence each, a wrong try marks the password field, the paused button disabled', () => {
    expect(page('fa', 'signin-wrong')).toContain('نتوانستیم شما را وارد کنیم.')
    expect(page('fa', 'signin-wrong')).toMatch(/id="s-pass"[^>]*aria-invalid="true"/)
    expect(body(page('fa', 'signin'))).not.toContain('aria-invalid')
    expect(page('fa', 'signin-wrong')).toContain(`value="${PATIENT_NUMBERS.mother}"`)
    expect(page('en', 'signin-locked')).toMatch(
      /<button class="btn btn--wide" type="submit"[^>]*disabled/,
    )
    expect(page('en', 'signin-ended')).toMatch(/role="status"[\s\S]*You are no longer signed in\./)
    expect(page('fa', 'signin-expired')).toContain('این رمز یک‌بارمصرف دیگر کار نمی‌کند.')
  })

  it('A4 (openapi 1.8.1): the problem `expired` shows the one-time password message, in a role="alert" with the call link', () => {
    for (const lang of ['fa', 'en'] as const) {
      const vm = { lang, testNotice: true, problem: 'expired' as const, user: '' }
      const html = renderer.account.signIn(vm)
      expect(html).toContain(portalDict(lang).account.expired)
      expect(html).toMatch(/role="alert"[\s\S]*?href="tel:/)
      expect(html).not.toContain(portalDict(lang).account.wrong)
    }
  })

  it('A7, A8: an email of another login; neither phone nor email is one sentence for the group', () => {
    const taken = page('fa', 'signup-taken')
    expect(taken).toContain('این ایمیل را نمی‌توان به کار برد.')
    expect(taken).toMatch(/id="u-last"[^>]*aria-invalid="true"/)
    const neither = page('en', 'signup-neither')
    expect(neither.match(/Enter a mobile number or an email; one is enough\./g)).toHaveLength(2)
    expect(neither).toMatch(/id="u-tel"[^>]*aria-describedby="u-tel-h u-tel-s u-contact-e"/)
    expect(neither).toMatch(/id="u-mail"[^>]*aria-describedby="u-contact-e"/)
  })

  it('A5, A9: the password is gone; the ceiling', () => {
    expect(page('fa', 'signup-reused')).toContain('دیگر این‌جا نیست')
    expect(page('fa', 'signup-reused')).not.toContain(FIXTURE_OTP)
    expect(page('en', 'signup-failed')).toContain('A new account cannot be created here today.')
  })

  it('DS-57: the one-time password in one run (BA-94), left to right, in the sheet; no language link', () => {
    for (const lang of LANGS) {
      const html = page(lang, 'otp-signup')
      expect(html).toMatch(/<dd lang="en" data-otp="">k7mp4tqx9r<\/dd>/)
      expect(html).not.toMatch(/hrefLang=/)
    }
    expect(page('fa', 'otp-signup')).toContain('<bdi class="code" dir="ltr">۲۰۰۰۰۱۱</bdi>')
    // The sheet's style: 1.75rem monospace, left to right (DS-57: at least 1.5 times body size).
    expect(build.css.portal).toMatch(
      /\.otp dd \{\s*font:\s*700 1\.75rem\/1\.4 ui-monospace,[^}]*monospace;[^}]*direction: ltr;/,
    )
  })

  // The five moments of R51a; `otp-staff-reset` is the second page of the fifth.
  const MOMENTS = ['otp-signup', 'otp-desk', 'otp-reset', 'otp-own', 'otp-staff', 'otp-staff-reset']
  const slipOf = (html: string) =>
    /<div class="slip slip--sign-in">[\s\S]*?<\/ul><\/div>[\s\S]*?<\/ul><\/div><\/div>/.exec(
      html,
    )?.[0] ?? ''

  it('BA-142, DS-167, MK-90: each of the five moments has the slip, in both languages, the same whatever the language of the page, and a button that waits for the script', () => {
    for (const id of MOMENTS) {
      const slip = slipOf(page('fa', id))
      expect(slipOf(page('en', id)), id).toBe(slip)
      expect(slip.match(/k7mp4tqx9r/g), id).toHaveLength(2)
      const [fa = '', en = ''] = slip.split('<div lang="en" dir="ltr">')
      expect(fa).toContain('<div lang="fa" dir="rtl">')
      for (const word of [
        'مطب دکتر احمدعلی فردوسی',
        'برگهٔ ورود',
        '/sign-in</bdi>',
        'تا چهارشنبه ۹ دی ۱۴۰۵',
        'این رمز یک بار کار می‌کند. در اولین ورود، رمزی انتخاب کنید که فقط خودتان بدانید.',
        'تا آن وقت، هر کس این برگه را داشته باشد می‌تواند با آن وارد شود. آن را جای امنی نگه دارید.',
        'رمز کار نکرد؟ با مطب تماس بگیرید:',
      ])
        expect(fa, `${id}: ${word}`).toContain(word)
      for (const word of [
        'Office of Dr Ahmadali Ferdousi',
        'Sign-in slip',
        '/en/sign-in</bdi>',
        'Wednesday 30 December 2026',
        'This password works once. At your first sign-in, choose one that only you know.',
        'Until then, anyone who has this slip can sign in with it. Keep it safe.',
        'Password not working? Call the office:',
      ])
        expect(en, `${id}: ${word}`).toContain(word)
      for (const lang of LANGS)
        expect(page(lang, id), id).toMatch(/<button[^>]*data-print=""[^>]*hidden=""/)
    }
  })

  it('BA-142, R51a: no name, role, phone or email of the person on the slip', () => {
    for (const id of MOMENTS) {
      // The office's name holds "علی", a first name of the fixtures too.
      const slip = slipOf(page('en', id)).replace('مطب دکتر احمدعلی فردوسی', '')
      expect(slip, id).not.toBe('')
      for (const p of portalScenario.patients) {
        expect(slip, id).not.toContain(p.first)
        expect(slip, id).not.toContain(p.last)
      }
      expect(slip, id).not.toMatch(/@|Patient page|assistant|doctor2|منشی|پزشک/i)
      const staff = id.startsWith('otp-staff')
      expect(/200001[12]/.test(slip) && /۲۰۰۰۰۱[۱۲]/.test(slip), id).toBe(!staff)
      if (staff) expect(page('en', id).replaceAll('<wbr/>', '')).toContain('doctor2@example.com')
    }
  })

  it('MK-90: the warning above the button reads as content/messages.md on every page that shows one', () => {
    for (const id of MOMENTS) {
      expect(page('fa', id)).toContain(
        '<b>این رمز فقط همین یک بار نشان داده می‌شود.</b> پیش از بستن صفحه، آن را چاپ یا یادداشت کنید. با چاپگر عمومی یا مشترک چاپ نکنید.',
      )
      expect(page('en', id)).toContain(
        '<b>This password is shown only this once.</b> Print it or write it down before you close the page. Do not use a shared or public printer.',
      )
    }
  })

  it('DS-58: two different new passwords: the message beside the second field, tied to it', () => {
    const html = page('fa', 'password-first-mismatch')
    expect(html).toMatch(
      /id="p-again"[^>]*aria-invalid="true" aria-describedby="p-again-e"[^>]*\/><p class="error" id="p-again-e">[\s\S]*?دو رمز یکی نیستند\./,
    )
    // The first-password page shows no sections and no "change password" (P7).
    expect(html).not.toContain('<nav class="tabs')
    expect(html).not.toContain('>تغییر رمز</a>')
  })
})

describe('cr-11-T28: choosing a password (R53, DS-110, DS-119, Q7, Q8)', () => {
  const rules = (html: string) => /<ul class="rules"[\s\S]*?<\/ul>/.exec(html)?.[0] ?? ''
  it('DS-110: four rules under the new password from the start, unmet, tied to the field, the length from PASSWORD_MIN for every role', () => {
    for (const lang of LANGS)
      for (const id of ['password-first', 'password-change', 'password-change-errors']) {
        const html = page(lang, id)
        expect(rules(html).match(/<li /g), id).toHaveLength(4)
        expect(rules(html)).not.toContain('class="ok"')
        expect(html).toMatch(
          /id="p-new"[^>]*aria-describedby="p-new-length p-new-space p-new-personal p-new-common/,
        )
        expect(rules(html)).toContain(portalDict(lang).account.rule.length(num(PASSWORD_MIN, lang)))
        expect(html).toContain(portalDict(lang).account.ruleHint)
      }
    // Any other length comes out of the same words: none holds the number itself.
    for (const lang of LANGS) {
      expect(
        portalDict(lang)
          .account.rule.length('X')
          .replace(/128|۱۲۸/, ''),
      ).not.toMatch(/\d|[۰-۹]/)
      expect(portalDict(lang).errors.new?.too_short).not.toMatch(/\d|[۰-۹]/)
    }
  })

  it('Q7: each of the six refusals has its own sentence; `weak` has none', () => {
    for (const lang of LANGS) {
      const words = portalDict(lang).errors.new ?? {}
      const six = ['space', 'too_short', 'too_long', 'repeat', 'personal', 'common'] as const
      expect(new Set(six.map((k) => words[k])).size).toBe(6)
      expect(Object.values(words).every((x) => x !== '')).toBe(true)
      expect(Object.keys(words)).not.toContain('weak')
      for (const code of six) {
        const html = renderer.account.password({
          chrome: portalChrome(lang, 'mother'),
          first: true,
          staff: false,
          form: { token: '', values: {}, errors: [{ field: 'new', code }], problem: null },
        })
        expect(html).toMatch(
          /id="p-new"[^>]*aria-invalid="true" aria-describedby="p-new-length p-new-space p-new-personal p-new-common p-new-e"/,
        )
        const said = /<p class="error" id="p-new-e">[\s\S]*?<\/p>/.exec(html)?.[0] ?? ''
        expect(said).toContain((words[code] ?? '?').replace('{min}', num(PASSWORD_MIN, lang)))
        expect(said).not.toContain('{min}')
      }
    }
  })

  it('DS-119, Q8: the notice and the tick only when the record holds no agreement', () => {
    for (const lang of LANGS) {
      expect(page(lang, 'password-first')).not.toContain('name="agree"')
      expect(page(lang, 'password-change')).not.toContain('name="agree"')
      const html = page(lang, 'password-first-agree')
      expect(html).toMatch(/<input[^>]*name="agree"[^>]*value="on"|value="on"[^>]*name="agree"/)
      expect(html).not.toMatch(/name="agree"[^>]*checked/)
      expect(html).toContain(portalDict(lang).account.agreeNote)
      expect(html).toContain(portalDict(lang).account.consent)
      expect(at(html, 'name="agree"')).toBeLessThan(html.lastIndexOf('type="submit"'))
      expect(page(lang, 'password-first-refused')).toMatch(
        /id="p-agree"[^>]*aria-invalid="true" aria-describedby="p-agree-e"/,
      )
    }
  })
})

describe('cr-8-T8: the footer sign-in link (R50, BA-38, BA-39, DS-56)', () => {
  const built = (path: string) => readFileSync(join(outDir, 'public', path, 'index.html'), 'utf8')
  const site = (html: string) =>
    /<nav aria-label="[^"]*"><h2>[^<]*<\/h2><ul>((?:(?!<\/ul>)[\s\S])*)<\/ul><\/nav><\/div><p class="foot__base"/.exec(
      html,
    )?.[1] ?? ''
  it('fa and en link to their own sign-in, after "Check a booking" and before "Privacy"', () => {
    for (const [path, href, words] of [
      ['/fa/', '/sign-in/', 'ورود به حساب'],
      ['/en/', '/en/sign-in/', 'Sign in'],
      ['/office/', '/sign-in/', 'ورود به حساب'],
      ['/en/about/', '/en/sign-in/', 'Sign in'],
    ] as const) {
      const links = site(built(path))
      expect(links, path).toContain(`<a href="${href}">${words}</a>`)
      expect(links.indexOf('/check/'), path).toBeLessThan(links.indexOf('sign-in/'))
      expect(links.indexOf('sign-in/'), path).toBeLessThan(links.indexOf('/privacy/'))
    }
  })
  it('ar and tg link to the English sign-in and say it is in English', () => {
    // The words are content/messages.md's (cr-8, "Confirmed from the design"); the Arabic is
    // read from the dictionary, as the R2 scan keeps Arabic letters out of Persian files.
    for (const lang of ['ar', 'tg'] as const) {
      const words = dict(lang).nav.signIn
      expect(site(built(`/${lang}/`))).toContain(
        `<a href="/en/sign-in/" hrefLang="en">${words}</a>`,
      )
    }
    expect(dict('ar').nav.signIn.endsWith(')')).toBe(true)
    expect(dict('tg').nav.signIn).toBe('Воридшавӣ (бо забони англисӣ)')
  })
})

describe('cr-8-T6: budgets (standards section 10)', () => {
  it('every portal page: HTML with its stylesheet under 25 kB Brotli', () => {
    for (const [id, html] of pages) expect(br(html), id).toBeLessThan(25_000)
  })
  it('scripts on a portal page under 5 kB Brotli together; session.js under 1 kB', () => {
    const session = br(minifyScript(readScript('session.js')))
    const account = br(minifyScript(readScript('account.js')))
    expect(session).toBeLessThan(1_000)
    expect(session + account).toBeLessThan(5_000)
  })
})
