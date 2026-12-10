// W7: the about page (S7, S22; R11, M5) from the `sample` and `filled` configurations.
import type { Lang } from '@clinic/shared'
import { testConfig, type ConfigVariant } from '@clinic/shared/fixtures'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { readAreas, readArticles } from '../src/build/content.js'
import { AboutPage } from '../src/pages/about.js'
import { sampleFixtureContent } from './support/content-fixture.js'

const CONTENT = sampleFixtureContent()

function render(variant: ConfigVariant, lang: Lang): string {
  const config = testConfig(variant)
  const ctx = {
    config,
    lang,
    areas: readAreas(CONTENT, config, lang),
    articles: readArticles(CONTENT, config, lang),
    images: new Map(),
  }
  return renderToStaticMarkup(createElement(AboutPage, { ctx }))
}
const headings = (html: string) => [...html.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((m) => m[1])

describe('about page', () => {
  it('R11, cr-1-3: the fellowship is named once in Training, whether or not a training entry carries it', () => {
    for (const variant of ['sample', 'filled'] as const)
      for (const lang of ['fa', 'en'] as const) {
        const line = testConfig(variant).doctor.fellowship_line?.[lang].replace(/&/g, '&amp;')
        if (line === undefined) continue
        const items = [...render(variant, lang).matchAll(/<li>([^<]*)<\/li>/g)].map(
          (m) => m[1] ?? '',
        )
        expect(
          items.filter((x) => x.startsWith(line)),
          `${variant} ${lang}`,
        ).toHaveLength(1)
      }
  })

  it('R11, M5, cr-1-3: sample shows both universities, the configured role and fellowship line, and no council number or publications', () => {
    const { doctor } = testConfig('sample')
    const esc = (s: string) => s.replace(/&/g, '&amp;')
    for (const lang of ['fa', 'en'] as const) {
      const html = render('sample', lang)
      expect(html).toContain(esc(doctor.role[lang]))
      if (doctor.fellowship_line !== null) expect(html).toContain(esc(doctor.fellowship_line[lang]))
    }
    const fa = render('sample', 'fa')
    expect(fa).toContain('دانشگاه علوم پزشکی اصفهان')
    expect(fa).toContain('دانشگاه علوم پزشکی شهید بهشتی')
    expect(fa).not.toContain('(نمونه)')
    expect(headings(fa)).not.toContain('نظام پزشکی')
    expect(headings(fa)).not.toContain('مقاله‌ها')
    const en = render('sample', 'en')
    expect(en).toContain('Isfahan University of Medical Sciences')
    expect(en).not.toMatch(/Registration|Publications|Medical Council|\(sample\)/)
  })

  it('M5: no empty heading: every h2 is followed by content before the next heading', () => {
    for (const v of ['sample', 'filled'] as const)
      for (const lang of ['fa', 'en'] as const) {
        const html = render(v, lang)
        expect(html, `${v} ${lang}`).not.toMatch(/<\/h2>\s*(<h2|<\/div>\s*<\/div>\s*<aside)/)
      }
  })

  it('R11: filled shows the fellowship title, the council number and the publications', () => {
    const fa = render('filled', 'fa')
    expect(fa).toContain('فلوشیپ جراحی پلاستیک و ترمیمی چشم و انحراف چشم (نمونه)')
    expect(fa).toContain('شمارهٔ نظام پزشکی: ۰۰۰۰۰')
    expect(fa).toContain('<li>مقالهٔ نمونه، ۱۳۸۹</li>')
    const en = render('filled', 'en')
    expect(headings(en)).toEqual(expect.arrayContaining(['Registration', 'Publications']))
    expect(en).toContain('Medical Council number: 00000')
    expect(en).toContain('Fellowship in oculoplastic and strabismus surgery (sample)')
  })

  it('R11: the other spellings are visible in both languages', () => {
    const spellings = testConfig('sample').doctor.other_spellings.join(', ')
    expect(render('sample', 'fa')).toContain(`<span lang="en" dir="ltr">${spellings}</span>`)
    expect(render('sample', 'en')).toContain(
      `Also written: <span lang="en" dir="ltr">${spellings}</span>`,
    )
  })
})
