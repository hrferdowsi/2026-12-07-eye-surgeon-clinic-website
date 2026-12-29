// cr-11-T37: one header with the profile menu (R99, R58, BA-113, DS-114, DS-120, DS-121, DS-128,
// MK-71; words of content/messages.md, "The portal's home, cards and profile menu").
import { testConfig } from '@clinic/shared/fixtures'
import type { PortalChromeVM } from '@clinic/shared'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { initialOf, PortalFrame } from '../src/components/portal-chrome.js'
import { portalChrome } from '../src/fixtures/portal.js'

const config = testConfig('sample')
type Who = Parameters<typeof portalChrome>[1]
const draw = (lang: 'fa' | 'en', who: Who, over: Partial<PortalChromeVM> = {}, minimal = false) =>
  renderToStaticMarkup(
    createElement(PortalFrame, {
      ctx: { config, lang },
      chrome: portalChrome(lang, who, over),
      section: null,
      minimal,
      children: null,
    }),
  )
const bar = (html: string) => /<header[\s\S]*?<\/header>/.exec(html)?.[0] ?? ''
const items = (html: string) =>
  [
    ...(/<div class="me__panel">[\s\S]*<\/details>/.exec(html)?.[0] ?? '').matchAll(
      /<(?:a|button)\b[^>]*>([\s\S]*?)<\/(?:a|button)>/g,
    ),
  ].map((m) => (m[1] ?? '').replace(/<[^>]+>/g, ''))

describe('cr-11-T37: the profile menu', () => {
  it('holds profile, password, the other language, for the admin "act as a user", and sign out last', () => {
    expect(items(draw('fa', 'assistant'))).toEqual(['مشخصات من', 'تغییر رمز', 'English', 'خروج'])
    expect(items(draw('en', 'mother'))).toEqual([
      'My profile',
      'Change password',
      'فارسی',
      'Sign out',
    ])
    expect(items(draw('en', 'admin'))).toEqual([
      'My profile',
      'Change password',
      'فارسی',
      'Act as a user',
      'Sign out',
    ])
    expect(draw('en', 'mother')).toContain('href="/en/portal/profile/"')
    expect(draw('fa', 'assistant')).toContain('href="/staff/profile/"')
  })

  it('while acting: the admin on the pill, "stop" first, no password and no second act (P13)', () => {
    const acting = { admin: 'Arash Kiani', as: 'Dr Test', role: 'doctor' as const, minutesLeft: 9 }
    const html = draw('en', 'drFerdousi', { acting })
    expect(items(html)).toEqual(['Stop acting as Dr Test', 'My profile', 'فارسی', 'Sign out'])
    expect(html).toMatch(/<span class="vh">Account menu: Arash Kiani Admin<\/span>/)
    expect(html).toContain('<span>Acting as Dr Test (Doctor)</span>')
    // The doctor's own sections: no "Admin".
    expect(html).not.toContain('/staff/admin/')
  })

  it('until the first password is set: the office is not a link, then the language and sign out (P7, DS-193 e)', () => {
    for (const lang of ['fa', 'en'] as const) {
      const html = draw(lang, 'assistant', { otherLangPath: '/x/' }, true)
      const b = bar(html)
      expect(html).not.toContain('<details')
      expect(html).not.toContain('<nav')
      expect(b.match(/<a\b/g)).toHaveLength(1)
      expect(b).toContain(
        lang === 'fa'
          ? '<a class="ptop__lang" href="/x/" lang="en" dir="ltr" hrefLang="en">English</a><form class="ptop__out" action='
          : '<a class="ptop__lang" href="/x/" lang="fa" dir="rtl" hrefLang="fa">فارسی</a><form class="ptop__out" action=',
      )
      expect(b).toMatch(
        lang === 'fa' ? /<button type="submit">خروج</ : /<button type="submit">Sign out</,
      )
    }
  })

  it('BA-162, DS-193: one plain link to the page’s twin; lang and dir on the word, not on the row', () => {
    for (const who of ['mother', 'assistant', 'drFerdousi', 'admin'] as const)
      for (const lang of ['fa', 'en'] as const) {
        const html = draw(lang, who, { otherLangPath: '/other/page/' })
        const rows = html.match(/<a class="me__lang"[\s\S]*?<\/a>/g) ?? []
        expect(rows).toHaveLength(1)
        const other = lang === 'fa' ? 'en' : 'fa'
        expect(rows[0]).toMatch(
          new RegExp(
            `^<a class="me__lang" href="/other/page/" hrefLang="${other}"><svg[^>]*aria-hidden="true"`,
          ),
        )
        expect(rows[0]).toMatch(
          lang === 'fa'
            ? /<\/svg><span lang="en" dir="ltr">English<\/span><\/a>$/
            : /<\/svg><span lang="fa" dir="rtl">فارسی<\/span><\/a>$/,
        )
      }
  })

  it('nothing else is in the bar: the office, the pill and its panel, no language link', () => {
    for (const lang of ['fa', 'en'] as const) {
      const b = bar(draw(lang, 'admin'))
      const outside = b.replace(/<details[\s\S]*<\/details>/, '')
      expect(outside.match(/<a\b/g)).toHaveLength(1)
      expect(outside).not.toMatch(/<button|<input|<form/)
      expect(outside).not.toContain('hrefLang')
    }
  })

  it('a login with no name is known by its sign-in, a patient number in the page’s digits', () => {
    const me = { ...portalChrome('fa', 'mother').me, name: '2000011', signIn: '2000011' }
    expect(draw('fa', 'mother', { me })).toContain(
      '<b><bdi class="code" dir="ltr">۲۰۰۰۰۱۱</bdi></b>',
    )
  })

  it('the initial is of the person’s own name, not of the title', () => {
    expect(initialOf('دکتر احمدعلی فردوسی', 'fa')).toBe('ا')
    expect(initialOf('Dr Ahmadali Ferdousi', 'en')).toBe('A')
    expect(initialOf('مریم رضایی', 'fa')).toBe('م')
    expect(initialOf('', 'en')).toBe('')
  })
})
