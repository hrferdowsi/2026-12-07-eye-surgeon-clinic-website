// W7: the office page (S5; R14): the inline map with the pin at the configured point, the
// map-app links in the design's order per language, the address and hours as text.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Lang, SiteConfig } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig } from '@clinic/shared/fixtures'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { parse } from 'yaml'
import { describe, expect, it } from 'vitest'
import { readAreas, readArticles } from '../src/build/content.js'
import { DRAWN_FOR, pinAt } from '../src/components/map.js'
import { OfficePage } from '../src/pages/office.js'
import { FIXTURE_CONTENT } from './support/content-fixture.js'

function render(config: SiteConfig, lang: Lang): string {
  const ctx = {
    config,
    lang,
    areas: readAreas(FIXTURE_CONTENT, config, lang),
    articles: readArticles(FIXTURE_CONTENT, config, lang),
    images: new Map(),
  }
  return renderToStaticMarkup(createElement(OfficePage, { ctx }))
}
const main = (html: string) => html.slice(html.indexOf('<main'), html.indexOf('</main>'))
const chips = (html: string) =>
  [...main(html).matchAll(/<a class="chip" href="([^"]+)"[^>]*>.*?<\/svg>([^<]+)<\/a>/g)].map(
    (m) => [m[2], m[1]],
  )

describe('office page', () => {
  const config = testConfig('sample')

  it('R14: the map is one inline SVG with a name, the credit as text, and no other origin', () => {
    const html = main(render(config, 'fa'))
    expect(html.match(/<svg viewBox="0 0 360 300" role="img" aria-label="[^"]+"/g)).toHaveLength(1)
    expect(html).toContain('<figcaption class="map__credit">')
    expect(html).toContain('OpenStreetMap')
    expect(html).not.toMatch(/<(img|iframe|image)\b[^>]*(src|href)="https?:/)
  })

  it('R14: the drawing was made for config/map-drawing.yaml, and there the pin is at its drawn place', () => {
    const tree = parse(readFileSync(join(PRODUCT_ROOT, 'config', 'map-drawing.yaml'), 'utf8')) as {
      drawn_for: { lat: number; lng: number }
    }
    expect(DRAWN_FOR).toEqual(tree.drawn_for)
    expect(main(render(config, 'fa'))).toContain('data-pin="193,146"')
  })

  it('R14: the pin moves with the configured coordinates, about a metre a unit, east right, north up', () => {
    const moved = {
      ...config,
      office: {
        ...config.office,
        coordinates: { lat: DRAWN_FOR.lat + 0.0001, lng: DRAWN_FOR.lng + 0.0001 },
      },
    }
    const pin = pinAt(moved.office.coordinates)
    expect(pin.x - 193).toBeCloseTo(9, 0)
    expect(146 - pin.y).toBeCloseTo(11.1, 0)
    expect(main(render(moved, 'en'))).toContain(`data-pin="${String(pin.x)},${String(pin.y)}"`)
  })

  it('R14: Neshan and Balad carry the configured coordinates, Google the given link, in each language’s order', () => {
    const fa = chips(render(config, 'fa'))
    expect(fa.map((c) => c[0])).toEqual(['نشان', 'بلد', 'گوگل مپس'])
    expect(fa[0]?.[1]).toBe('https://neshan.org/maps/@35.763422,51.444962,17.0z')
    expect(fa[1]?.[1]).toBe(
      'https://balad.ir/location?latitude=35.763422&amp;longitude=51.444962&amp;zoom=17',
    )
    expect(fa[2]?.[1]).toBe(config.office.map_links.google)
    expect(chips(render(config, 'en')).map((c) => c[0])).toEqual(['Google Maps', 'Neshan', 'Balad'])
  })

  it('R14: the address, both phones, the hours table and the coordinates are text', () => {
    const fa = main(render(config, 'fa'))
    expect(fa).toContain(config.office.address.fa)
    expect(fa).toContain('href="tel:+982122845812"')
    expect(fa).toContain('href="tel:+989012405399"')
    expect(fa.match(/<th scope="row">/g)).toHaveLength(config.hours.days.length)
    expect(fa).toContain('<td>۱۶ تا ۱۹</td>')
    expect(fa).toContain('<bdi>۳۵٫۷۶۳۴۲۲، ۵۱٫۴۴۴۹۶۲</bdi>')
    const en = main(render(config, 'en'))
    expect(en).toContain(config.office.address.en)
    expect(en).toContain('<td>16:00 to 19:00</td>')
    expect(en).toContain('<bdi>35.763422, 51.444962</bdi>')
  })

  it('M5: the office’s own steps from the station appear only when configured', () => {
    expect(main(render(config, 'fa'))).not.toContain('<ol>')
    const filled = testConfig('filled')
    expect(main(render(filled, 'en'))).toContain(
      `<li>${filled.office.directions?.[0]?.en ?? 'x'}</li>`,
    )
  })

  it('the map-app links are gone when switched off; the written address stays', () => {
    const off = { ...config, office: { ...config.office, map_links_on: false } }
    const html = main(render(off, 'fa'))
    expect(chips(render(off, 'fa'))).toEqual([])
    expect(html).toContain(config.office.address.fa)
  })
})
