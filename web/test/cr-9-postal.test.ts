// cr-9-1 and cr-9-2: the postal code where the address is written out (footer, office page), in
// the page's language and digits, and only while it is configured; no sample profile link.
import { ALL_LANGS, type Lang, type SiteConfig } from '@clinic/shared'
import { testConfig } from '@clinic/shared/fixtures'
import { createElement, type FunctionComponent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { readAreas, readArticles } from '../src/build/content.js'
import type { PageContext } from '../src/components/context.js'
import { profileLinks } from '../src/components/footer.js'
import { HomePage } from '../src/pages/home.js'
import { OfficePage } from '../src/pages/office.js'
import { sampleFixtureContent } from './support/content-fixture.js'

const CONTENT = sampleFixtureContent()

function ctxOf(config: SiteConfig, lang: Lang): PageContext {
  return {
    config,
    lang,
    areas: readAreas(CONTENT, config, lang),
    articles: readArticles(CONTENT, config, lang),
    images: new Map(),
  }
}
function render(page: FunctionComponent<{ ctx: PageContext }>, config: SiteConfig, lang: Lang) {
  return renderToStaticMarkup(createElement(page, { ctx: ctxOf(config, lang) }))
}
const main = (html: string) => html.slice(html.indexOf('<main'), html.indexOf('</main>'))
const footer = (html: string) => html.slice(html.indexOf('<footer'), html.indexOf('</footer>'))

const base = testConfig('sample')
const withCode: SiteConfig = {
  ...base,
  office: { ...base.office, postal: { ...base.office.postal, postal_code: '1948845615' } },
}
const withoutCode: SiteConfig = {
  ...base,
  office: {
    ...base.office,
    postal: {
      street: base.office.postal.street,
      locality: base.office.postal.locality,
      country: base.office.postal.country,
    },
  },
}
const LINE: Record<Lang, string> = {
  fa: 'کد پستی: ۱۹۴۸۸۴۵۶۱۵',
  en: 'Postal code: 1948845615',
  ar: 'الرمز البريدي: 1948845615',
  tg: 'Индекси почта: 1948845615',
}

describe('cr-9-1: the postal code', () => {
  it('shows under the address on the office page and in the footer address, in the page digits', () => {
    for (const lang of ALL_LANGS) {
      const office = render(OfficePage, withCode, lang)
      expect(main(office), lang).toContain(`<dd class="postal-code">${LINE[lang]}</dd>`)
      // the office page's footer leaves the address out (BA-2, the address once); others show it
      expect(footer(office), lang).not.toContain('foot__postal')
      expect(footer(render(HomePage, withCode, lang)), lang).toContain(
        `<span class="foot__postal">${LINE[lang]}</span>`,
      )
    }
  })

  it('is left out when the configuration has none', () => {
    for (const lang of ALL_LANGS) {
      expect(render(OfficePage, withoutCode, lang), lang).not.toContain('postal-code')
      expect(render(HomePage, withoutCode, lang), lang).not.toContain('foot__postal')
    }
  })
})

describe('cr-9-2: sample profile links', () => {
  it('the LinkedIn placeholder (sample: true) is never offered to the footer', () => {
    for (const lang of ALL_LANGS) {
      expect(profileLinks(ctxOf(base, lang)).map((l) => l.key)).toEqual(['instagram'])
      const html = render(OfficePage, base, lang)
      expect(html).not.toContain('linkedin')
      expect(html).not.toContain('REPLACE-ME')
    }
  })
})
