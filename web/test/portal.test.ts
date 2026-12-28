// (cr-8-T6, T7, T8) The portal chrome, the account pages and the footer's sign-in link, from the
// fixtures: every PortalRenderer function exists; the chrome's order (DS-53, DS-59); the forms
// against openapi.yaml (P4: no password refilled); DS-56 order; DS-57's password; the budgets
// (standards section 10: HTML with its stylesheet 25 kB, scripts 5 kB, session.js 1 kB).
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliCompressSync, constants } from 'node:zlib'
import { portalPaths, type CoreLang, type PortalRenderer, type Renderer } from '@clinic/shared'
import { PATIENT_NUMBERS, PRODUCT_ROOT, portalScenario, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite, type BuildResult } from '../src/build/build.js'
import { minifyScript, readScript } from '../src/build/scripts.js'
import { FIXTURE_OTP, PORTAL_CSRF, portalChrome, portalStates } from '../src/fixtures/portal.js'
import { THEATRE } from '../src/images/manifest.js'
import { sectionsOf } from '../src/components/portal-chrome.js'
import { portalDict } from '../src/i18n/portal.js'
import { dict } from '../src/i18n/index.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-portal-'))
let renderer: Renderer & PortalRenderer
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
        expect(html, name).toContain('class="staff-top on-dark"')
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
    expect(build.manifest.csp.styleHashes).toHaveLength(3)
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
  it('order: skip link, header (office, who and role, other language, change password, sign-out POST), test line, sections, page', () => {
    for (const lang of LANGS) {
      const html = body(page(lang, 'chrome-assistant'))
      const skip = at(html, 'class="skip" href="#main"')
      const header = at(html, 'class="staff-top on-dark"')
      const who = at(
        html,
        lang === 'fa' ? 'منشی نمونه</bdi> · منشی' : 'Sample Assistant</bdi> · Assistant',
      )
      const other = at(
        html,
        lang === 'fa' ? 'lang="en" hrefLang="en">English' : 'lang="fa" hrefLang="fa">فارسی',
      )
      const change = at(html, `href="${lang === 'fa' ? '' : '/en'}/password/"`)
      const signOut = at(html, `action="${lang === 'fa' ? '' : '/en'}/sign-out/"`)
      const test = at(html, 'class="testline"')
      const nav = at(html, '<nav class="tabs"')
      const main = at(html, '<main id="main"')
      expect([skip, header, who, other, change, signOut, test, nav, main]).toEqual(
        [skip, header, who, other, change, signOut, test, nav, main].slice().sort((a, b) => a - b),
      )
    }
  })

  it('sign-out and Stop are POST forms with the csrf value; the banner has no close control', () => {
    const html = body(page('en', 'chrome-acting'))
    const all = forms(html)
    const stop = all.find((f) => f.includes('action="/en/session/act/stop/"'))
    const out = all.find((f) => f.includes('action="/en/sign-out/"'))
    for (const f of [stop, out]) {
      expect(f).toContain('method="post"')
      expect(names(f ?? '')).toEqual(['csrf'])
      expect(f).toContain(`value="${PORTAL_CSRF}"`)
    }
    const banner = /<div class="actas"[\s\S]*?<\/div><\/div>/.exec(html)?.[0] ?? ''
    expect(banner).toContain('role="region"')
    expect(banner).not.toMatch(/close|بستن|×|aria-label="Close"/i)
    expect(banner).toContain('Dr Ahmadali Ferdousi (Doctor)')
    expect(banner).toContain('admin as Dr Ahmadali Ferdousi')
  })

  it('the banner is the first thing after the skip link (DS-59)', () => {
    for (const lang of LANGS) {
      const html = body(page(lang, 'chrome-acting'))
      const afterSkip = html.slice(html.indexOf('</a>', at(html, 'class="skip"')) + 4)
      expect(afterSkip.startsWith('<div class="actas"')).toBe(true)
    }
    expect(page('fa', 'chrome-assistant')).not.toContain('class="actas"')
  })

  it('sections by role (DS-60): patient 4, doctor 4, assistant 5, admin 6; aria-current on the page', () => {
    const tabs = (html: string) =>
      [...(/<nav class="tabs[^"]*"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? '').matchAll(/<a /g)].length
    expect(tabs(page('fa', 'chrome-patient'))).toBe(4)
    expect(tabs(page('fa', 'chrome-optometrist'))).toBe(4)
    expect(tabs(page('fa', 'chrome-assistant'))).toBe(5)
    expect(tabs(page('fa', 'chrome-admin'))).toBe(6)
    expect(page('en', 'chrome-assistant')).toMatch(
      /href="\/en\/staff\/messages\/" aria-current="page">Messages/,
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

  it("a patient's header shows the sign-in number in one run, in the page's digits, left to right", () => {
    expect(page('fa', 'chrome-patient')).toContain(
      'وارد شده با <bdi class="code" dir="ltr">۲۰۰۰۰۱۱</bdi>',
    )
    expect(page('en', 'chrome-patient')).toContain(
      'Signed in as <bdi class="code" dir="ltr">2000011</bdi>',
    )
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
    expect(names(formAt(page('fa', 'signin'), '/sign-in/'))).toEqual(['pass', 'user'])
    expect(names(formAt(page('en', 'signup'), '/en/sign-up/'))).toEqual([
      'company_site',
      'consent',
      'email',
      'first',
      'form_token',
      'last',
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

  it('DS-56: sign-in in order: heading, user with hint, password, button, phone line with a call link, then apart the new account and booking lines', () => {
    for (const lang of LANGS) {
      const html = body(page(lang, 'signin'))
      const order = [
        at(html, '<h1>'),
        at(html, 'for="s-user"'),
        at(html, 'id="s-user-h"'),
        at(html, 'for="s-pass"'),
        at(html, 'type="submit"'),
        at(html, lang === 'fa' ? 'رمز ندارید یا' : 'No password, or forgotten it?'),
        html.indexOf('href="tel:', at(html, lang === 'fa' ? 'رمز ندارید یا' : 'No password')),
        at(html, `href="${lang === 'fa' ? '' : '/en'}/sign-up/"`),
        at(html, `href="${lang === 'fa' ? '' : '/en'}/booking/"`),
      ]
      expect(order.every((v, i) => i === 0 || v > (order[i - 1] ?? 0))).toBe(true)
      // BA-43: no reset form, no email link.
      expect(forms(html)).toHaveLength(1)
      expect(html).not.toMatch(/reset|بازیابی/i)
    }
  })

  it('A1 to A4: one sentence each, the paused button disabled', () => {
    expect(page('fa', 'signin-wrong')).toContain('شمارهٔ پرونده، ایمیل یا رمز درست نیست.')
    expect(page('fa', 'signin-wrong')).toContain(`value="${PATIENT_NUMBERS.mother}"`)
    expect(page('en', 'signin-locked')).toMatch(
      /<button class="btn btn--wide" type="submit"[^>]*disabled/,
    )
    expect(page('en', 'signin-ended')).toMatch(/role="status"[\s\S]*signed out after a while/)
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
      expect(body(html)).not.toContain('slip-only')
    }
    expect(page('fa', 'otp-signup')).toContain('<bdi class="code" dir="ltr">۲۰۰۰۰۱۱</bdi>')
    // The sheet's style: 1.75rem monospace, left to right (DS-57: at least 1.5 times body size).
    expect(build.css.portal).toMatch(
      /\.otp dd \{\s*font:\s*700 1\.75rem\/1\.4 ui-monospace,[^}]*monospace;[^}]*direction: ltr;/,
    )
  })

  it('DS-57: the staff slip holds the address, number, password, first-sign-in line and phone in both languages, and no name', () => {
    const html = page('fa', 'otp-desk')
    const slip = /<div class="slip slip-only">[\s\S]*?<\/div><\/div>/.exec(html)?.[0] ?? ''
    expect(slip).toContain('lang="fa"')
    expect(slip).toContain('lang="en"')
    expect(slip).toContain('/sign-in/')
    expect(slip).toContain('/en/sign-in/')
    expect(slip.match(/k7mp4tqx9r/g)).toHaveLength(2)
    expect(slip).toContain('۲۰۰۰۰۱۲')
    expect(slip).toContain('2000012')
    for (const p of portalScenario.patients) {
      expect(slip).not.toContain(p.first)
      expect(slip).not.toContain(p.last)
    }
    expect(html).toContain('data-print=""')
  })

  it('DS-58: two different new passwords: the message beside the second field, tied to it', () => {
    const html = page('fa', 'password-first-mismatch')
    expect(html).toMatch(
      /id="p-again"[^>]*aria-invalid="true" aria-describedby="p-again-e"[^>]*\/><p class="error" id="p-again-e">[\s\S]*?دو رمز یکی نیستند\./,
    )
    // The first-password page shows no sections and no "change password" (P7).
    expect(html).not.toContain('<nav class="tabs')
    expect(html).not.toContain('>تغییر رمز</a>')
    expect(html).toContain('دست‌کم ۸ نویسه.')
    expect(page('en', 'password-change')).toContain('At least 12 characters.')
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
      ['/', '/sign-in/', 'ورود بیماران'],
      ['/en/', '/en/sign-in/', 'Patient sign-in'],
      ['/office/', '/sign-in/', 'ورود بیماران'],
      ['/en/about/', '/en/sign-in/', 'Patient sign-in'],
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
    expect(dict('tg').nav.signIn).toBe('Воридшавии беморон (бо забони англисӣ)')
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
