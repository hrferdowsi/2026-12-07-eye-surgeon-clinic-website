// W3: the shared layout and the home page, rendered from the fixtures' configurations.
import type { Lang } from '@clinic/shared'
import { testConfig, type ConfigVariant } from '@clinic/shared/fixtures'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { readAreas, readArticles } from '../src/build/content.js'
import type { PageContext } from '../src/components/context.js'
import { HomePage } from '../src/pages/home.js'
import { FIXTURE_CONTENT } from './support/content-fixture.js'

const content = FIXTURE_CONTENT

function render(variant: ConfigVariant, lang: Lang): string {
  const config = testConfig(variant)
  const ctx: PageContext = {
    config,
    lang,
    areas: readAreas(content, config, lang),
    articles: readArticles(content, config, lang),
    images: new Map(),
  }
  return renderToStaticMarkup(createElement(HomePage, { ctx }))
}

const sections = (html: string) =>
  [...html.matchAll(/aria-labelledby="(h-[a-z]+)"/g)].map((m) => m[1])

describe('home page and layout', () => {
  it('M1: the hero names the areas from the content files, in the configured order', () => {
    expect(render('sample', 'fa')).toContain(
      '<p class="hero__areas">انحراف چشم · پلک · مجرای اشکی · حدقهٔ چشم</p>',
    )
    expect(render('sample', 'en')).toContain(
      '<p class="hero__areas">Squint · Eyelids · Tear ducts · Eye socket</p>',
    )
  })

  it('R4: call controls carry the office number as digits, Persian digits on the Persian page', () => {
    const fa = render('sample', 'fa')
    expect(fa).toContain('href="tel:+982122845812"')
    expect(fa).toContain('<bdi>۰۲۱ ۲۲۸۴ ۵۸۱۲</bdi>')
    expect(render('sample', 'en')).toContain('<bdi>+98 21 2284 5812</bdi>')
  })

  it('R10: on the English page the abroad box follows the areas; on the Persian page it is last', () => {
    expect(sections(render('sample', 'en'))).toEqual([
      'h-areas',
      'h-abroad',
      'h-book',
      'h-doc',
      'h-office',
      'h-read',
    ])
    expect(sections(render('sample', 'fa'))).toEqual([
      'h-areas',
      'h-book',
      'h-doc',
      'h-office',
      'h-read',
      'h-abroad',
    ])
  })

  it('M5: an unset value renders nothing; set, it appears', () => {
    const sample = render('sample', 'en')
    expect(sample).not.toContain('hero__fellow')
    expect(sample).not.toContain('licence')
    const filled = render('filled', 'en')
    expect(filled).toContain(
      '<p class="hero__fellow">Fellowship in oculoplastic and strabismus surgery (sample)</p>',
    )
  })

  it('R7: the filled licence box is the first thing on the sheet, as a band', () => {
    const html = render('filled', 'fa')
    expect(html).toContain('<main id="main" class="licence-first">')
    expect(html).toMatch(
      /<div class="sheet"><aside class="wrap licence-slot" aria-label="پروانهٔ تبلیغات"><div class="licence-band">/,
    )
  })

  it('architecture section 3.5: no inline style or event attribute; the leaves and iris use classes', () => {
    const html = render('sample', 'fa')
    expect(html).not.toMatch(/\s(?:style|on[a-z]+)=/)
    expect(html).toContain('class="leaf c1 i0"')
    expect(html).toContain('<g class="mv">')
  })

  it('R6: the identity switches remove the sprig, strings and mark', () => {
    const config = testConfig('sample')
    const off = {
      ...config,
      identity: { ...config.identity, sprig: false, strings: false, eye_mark: false },
    }
    const ctx: PageContext = {
      config: off,
      lang: 'fa',
      areas: readAreas(content, off, 'fa'),
      articles: [],
      images: new Map(),
    }
    const html = renderToStaticMarkup(createElement(HomePage, { ctx }))
    expect(html).not.toContain('class="branch"')
    expect(html).not.toContain('class="strings"')
    expect(html).not.toContain('class="mark"')
    expect(html).not.toContain('h-read')
  })

  it('design "Header": the menu is a native details element with the seven items and two more', () => {
    const html = render('sample', 'fa')
    const panel = /<nav class="menu__panel"[^>]*><ul>([\s\S]*?)<\/ul>/.exec(html)?.[1] ?? ''
    expect(panel.match(/<li/g)).toHaveLength(9)
    expect(html).toContain('<details class="menu"><summary>')
    expect(html).toContain('<a class="lang sys" href="/en/" lang="en" hrefLang="en">English</a>')
  })
})
