// W7: the office page (S5; R14): the inline map with the pin at the configured point, the
// map-app links in the design's order per language, the address and hours as text. cr-1 (cr-1-4,
// cr-1-5, cr-1-8, cr-1-9): one number, one Directions block, the map without the station.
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
import { clock, formatPhone, telHref } from '../src/format.js'
import { places } from '../src/i18n/places.js'
import { OfficePage } from '../src/pages/office.js'
import { sampleFixtureContent } from './support/content-fixture.js'

const CONTENT = sampleFixtureContent()

function render(config: SiteConfig, lang: Lang): string {
  const ctx = {
    config,
    lang,
    areas: readAreas(CONTENT, config, lang),
    articles: readArticles(CONTENT, config, lang),
    images: new Map(),
  }
  return renderToStaticMarkup(createElement(OfficePage, { ctx }))
}
const main = (html: string) => html.slice(html.indexOf('<main'), html.indexOf('</main>'))
const chips = (html: string) =>
  [...main(html).matchAll(/<a class="chip" href="([^"]+)"[^>]*>.*?<\/svg>([^<]+)<\/a>/g)].map(
    (m) => [m[2], m[1]],
  )

// The withdrawn station and building name, written in pieces so that a search of the repository
// for the old facts finds none here.
const STATION = new RegExp(['متر' + 'و', 'met' + 'ro'].join('|'), 'i')
const BUILDING = new RegExp(['ساختمان پزشکان' + ' مینا', 'Mina Medical' + ' Building'].join('|'))

describe('office page', () => {
  const config = testConfig('sample')

  it('R14: the map is one inline SVG with a name, the credit as text, and no other origin', () => {
    const html = main(render(config, 'fa'))
    expect(html.match(/<svg viewBox="0 0 360 250" role="img" aria-label="[^"]+"/g)).toHaveLength(1)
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
    expect(fa.map((c) => c[0])).toEqual(['نشان', 'بلد', 'گوگل'])
    expect(fa[0]?.[1]).toBe('https://neshan.org/maps/@35.763422,51.444962,17.0z')
    expect(fa[1]?.[1]).toBe(
      'https://balad.ir/location?latitude=35.763422&amp;longitude=51.444962&amp;zoom=17',
    )
    expect(fa[2]?.[1]).toBe(config.office.map_links.google)
    expect(chips(render(config, 'en')).map((c) => c[0])).toEqual(['Google Maps', 'Neshan', 'Balad'])
  })

  it('R14, cr-1-8: the address, the one office number, the hours table and the coordinates are text', () => {
    const { opens, closes } = config.hours
    const { phone } = config.office
    for (const lang of ['fa', 'en'] as const) {
      const html = main(render(config, lang))
      expect(html).toContain(config.office.address[lang])
      expect(html).toContain(`href="${telHref(phone)}"`)
      expect(html).toContain(`<bdi>${formatPhone(phone, lang)}</bdi>`)
      expect([...html.matchAll(/href="tel:/g)]).toHaveLength(1)
      expect(html.match(/<th scope="row">/g)).toHaveLength(config.hours.days.length)
      expect(html).toContain(
        `<td>${places(lang).office.span(clock(opens, lang), clock(closes, lang))}</td>`,
      )
    }
    expect(main(render(config, 'fa'))).toContain('<bdi>۳۵٫۷۶۳۴۲۲، ۵۱٫۴۴۴۹۶۲</bdi>')
    expect(main(render(config, 'en'))).toContain('<bdi>35.763422, 51.444962</bdi>')
  })

  it('R14, cr-1-5: one Directions block opens with the configured location line; no station block', () => {
    for (const lang of ['fa', 'en'] as const) {
      const html = main(render(config, lang))
      const block =
        /<section class="sec sec--tint" aria-labelledby="h-way">([\s\S]*?)<\/section>/.exec(
          html,
        )?.[1]
      expect(block, lang).toBeDefined()
      expect(block).toContain('<h2 id="h-way"><svg')
      expect(block).toContain(
        `</svg>${places(lang).office.directions}</h2><p>${config.office.location_line[lang]}</p>`,
      )
      expect(html).not.toMatch(STATION)
      expect(html).not.toMatch(/h-car/)
    }
  })

  it('R14, cr-1-4, cr-1-5: the map labels the office by its number and has no station or building name', () => {
    const fa = main(render(config, 'fa'))
    expect(fa).toContain('>مطب، پلاک ۵۸</text>')
    expect(fa).toContain(
      'aria-label="نقشهٔ ساده: مطب در خیابان زیبا (کودکان میناب)، پلاک ۵۸، کمی پس از ابتدای آن از خیابان شریعتی، بین ظفر و میرداماد."',
    )
    const en = main(render(config, 'en'))
    expect(en).toContain('>Office, No. 58</text>')
    expect(en).toContain(
      'aria-label="A simple map: the office at No. 58, Ziba St (Koodakan-e Minab), a short way in from Shariati St, between Zafar and Mirdamad."',
    )
    for (const html of [fa, en]) {
      expect(html).not.toMatch(
        new RegExp([STATION.source, BUILDING.source, 'خط ۱', 'Line 1'].join('|'), 'i'),
      )
    }
  })

  it('M5: the office’s own steps to the door appear only when configured', () => {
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
