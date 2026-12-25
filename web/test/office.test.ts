// W7: the office page (S5; R14): the inline map with the pin at the configured point, the
// map-app links in the design's order per language, the address and hours as text. cr-1 (cr-1-4,
// cr-1-5, cr-1-8, cr-1-9): one number, one Directions block, the map without the station.
// cr-2 (cr-2-4a, cr-2-4b, cr-2-4c; DS-13 to DS-15): the heading alone, the address once, the pin
// south of Ziba St, and "The building" with its two photographs.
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
import type { ImageSet } from '../src/images/pipeline.js'
import { clock, formatPhone, telHref } from '../src/format.js'
import { places } from '../src/i18n/places.js'
import { OfficePage } from '../src/pages/office.js'
import { sampleFixtureContent } from './support/content-fixture.js'

const CONTENT = sampleFixtureContent()

function render(config: SiteConfig, lang: Lang, images = new Map<string, ImageSet>()): string {
  const ctx = {
    config,
    lang,
    areas: readAreas(CONTENT, config, lang),
    articles: readArticles(CONTENT, config, lang),
    images,
  }
  return renderToStaticMarkup(createElement(OfficePage, { ctx }))
}
const main = (html: string) => html.slice(html.indexOf('<main'), html.indexOf('</main>'))
const footer = (html: string) => html.slice(html.indexOf('<footer'), html.indexOf('</footer>'))
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/'/g, '&#x27;').replace(/"/g, '&quot;')
const count = (html: string, s: string) => html.split(s).length - 1

/** A stand-in pipeline output: the page only reads its fields. */
function fakeImage(name: string, width: number, height: number): ImageSet {
  const path = `/assets/${name}-${String(width)}.jpg`
  return {
    name,
    width,
    height,
    sizes: '100vw',
    sources: [{ type: 'image/avif', srcset: `/assets/${name}.avif ${String(width)}w` }],
    src: path,
    srcset: `${path} ${String(width)}w`,
    preload: { type: 'image/avif', imagesrcset: '', imagesizes: '' },
    files: [],
  }
}
const PHOTOS = new Map([
  ['slot_3', fakeImage('slot_3', 600, 440)],
  ['slot_4', fakeImage('slot_4', 492, 382)],
])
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
    expect(html.match(/<svg viewBox="0 0 360 262" role="img" aria-label="[^"]+"/g)).toHaveLength(1)
    expect(html).toContain('<figcaption class="map__credit">')
    expect(html).toContain('OpenStreetMap')
    expect(html).not.toMatch(/<(img|iframe|image)\b[^>]*(src|href)="https?:/)
  })

  it('R14: the drawing was made for config/map-drawing.yaml, and there the pin is at its drawn place', () => {
    const tree = parse(readFileSync(join(PRODUCT_ROOT, 'config', 'map-drawing.yaml'), 'utf8')) as {
      drawn_for: { lat: number; lng: number }
    }
    expect(DRAWN_FOR).toEqual(tree.drawn_for)
    expect(main(render(config, 'fa'))).toContain('data-pin="193,204"')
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
    expect(204 - pin.y).toBeCloseTo(11.1, 0)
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
      expect(html).toContain(`<bdi dir="ltr">${formatPhone(phone, lang)}</bdi>`)
      // The block beside the map, and (cr-4-10, DS-43) the call link after the optometrist line.
      expect([...html.matchAll(/href="tel:/g)]).toHaveLength(2)
      expect(new Set([...html.matchAll(/href="(tel:[^"]+)"/g)].map((m) => m[1]))).toEqual(
        new Set([telHref(phone)]),
      )
      expect(html.match(/<th scope="row">/g)).toHaveLength(config.hours.days.length)
      expect(html).toContain(
        `<td>${places(lang).office.span(clock(opens, lang), clock(closes, lang))}</td>`,
      )
    }
    expect(main(render(config, 'fa'))).toContain('<bdi dir="ltr">۳۵٫۷۶۳۴۲۲، ۵۱٫۴۴۴۹۶۲</bdi>')
    expect(main(render(config, 'en'))).toContain('<bdi dir="ltr">35.763422, 51.444962</bdi>')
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
        `</svg>${places(lang).office.directions}</h2><p>${esc(config.office.location_line[lang])}</p>`,
      )
      expect(html).not.toMatch(STATION)
      expect(html).not.toMatch(/h-car/)
    }
  })

  it('R14, cr-1-4, cr-1-5: the map labels the office by its number and has no station or building name', () => {
    const fa = main(render(config, 'fa'))
    expect(fa).toContain('>مطب، پلاک ۵۸</text>')
    expect(fa).toContain(
      'aria-label="نقشهٔ ساده: مطب در خیابان زیبا (کودکان میناب)، پلاک ۵۸، در ضلع جنوبی خیابان، کمی پس از ابتدای آن از خیابان شریعتی، بین ظفر و میرداماد. شمال در بالای نقشه است."',
    )
    const en = main(render(config, 'en'))
    expect(en).toContain('>Office, No. 58</text>')
    expect(en).toContain(
      'aria-label="Simple map: the office is at No. 58 Ziba St (Koodakan-e Minab), on the south side of the street, a short way in from Shariati St, between Zafar and Mirdamad. North is at the top."',
    )
    for (const html of [fa, en]) {
      // (cr-10-7, DS-96) North is a drawn icon; no label says the word.
      expect(html).toContain('<g class="north" aria-hidden="true">')
      expect(html).not.toMatch(/>(?:شمال|North)<\/text>/)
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

  it('DS-14, cr-2-4b: the pin and the dashed box lie below Ziba St and right of Shariati St, touching neither', () => {
    for (const lang of ['fa', 'en'] as const) {
      const html = main(render(config, lang))
      const rect = /<rect class="bldg" x="([\d.]+)" y="([\d.]+)" width="(\d+)" height="(\d+)"/.exec(
        html,
      )
      const pin = /data-pin="([\d.]+),([\d.]+)"/.exec(html)
      const dot = /<circle class="pin-dot" cx="[\d.]+" cy="([\d.]+)" r="(\d+)"/.exec(html)
      expect(rect && pin && dot, lang).toBeTruthy()
      if (!rect || !pin || !dot) return
      // Ziba St: the line y = 161, stroked; Shariati St: x = 120 (both 'st' paths, width ≤ 16).
      expect(html).toContain('<path class="st" d="M131,161 H352"></path>')
      expect(html).toContain('<path class="st st--main" d="M120,10 V252"></path>')
      const half = 8
      const boxTop = Number(rect[2])
      const pinTop = Number(pin[2]) - 20.8 - 12 // the head's top: tip, up to the centre, radius
      expect(boxTop, lang).toBeGreaterThan(161 + half)
      expect(pinTop, lang).toBeGreaterThan(161 + half)
      expect(Number(rect[1]), lang).toBeGreaterThan(120 + half)
      expect(Number(pin[1]) - 12, lang).toBeGreaterThan(120 + half)
      expect(Number(dot[1]) - Number(dot[2]), lang).toBeGreaterThan(161 + half)
      // the street's name above the street, the office's labels beside the pin
      expect(html).toMatch(/<text x="248" y="141" text-anchor="middle" class="t-soft">/)
      expect(html).toContain('<text x="282" y="192" text-anchor="middle" class="t-b">')
    }
  })

  it('DS-13, cr-2-4a: the heading is the page name alone; the full address once, in the block beside the map', () => {
    for (const lang of ['fa', 'en'] as const) {
      const html = render(config, lang)
      expect(main(html)).toMatch(/<h1>[^<]+<\/h1>/)
      expect(main(html)).not.toMatch(/<h1>[^<]*<small>/)
      expect(count(html, esc(config.office.address[lang])), lang).toBe(1)
      expect(main(html)).toMatch(
        new RegExp(
          `<dl class="facts"><div><dt>.*?</dt><dd>${esc(config.office.address[lang]).replace(/[()]/g, '\\$&')}</dd>`,
        ),
      )
    }
  })

  it('DS-2, cr-2-4a: the office page footer has neither the address nor a link to the office page', () => {
    for (const lang of ['fa', 'en'] as const) {
      const foot = footer(render(config, lang))
      expect(foot).not.toContain(esc(config.office.address[lang]))
      expect(foot).not.toContain(places(lang).about.officeLink)
      expect(foot).not.toContain('class="foot__addr"')
    }
  })

  it('DS-15, cr-2-4c: the page ends with "The building", the front then the panel, with the cr-2 words', () => {
    const words = {
      fa: {
        look: 'ساختمان',
        front: [
          'نمای ساختمان مطب از آن سوی خیابان، با تابلوی داروخانه و تابلوهای پزشکان بالای ورودی',
          'ساختمان پلاک ۵۸ از آن سوی خیابان',
        ],
        panel: [
          `تابلوی ${config.doctor.name.fa} بالای ورودی ساختمان`,
          'این تابلو را بالای ورودی پیدا کنید',
        ],
      },
      en: {
        look: 'The building',
        front: [
          "The office building seen from across the street, with a pharmacy sign and the doctors' panels above the entrance",
          'No. 58 from across the street',
        ],
        panel: [
          `${config.doctor.name.en}'s panel above the building's entrance`,
          'Look for this panel above the entrance',
        ],
      },
    } as const
    for (const lang of ['fa', 'en'] as const) {
      const w = words[lang]
      const html = main(render(config, lang, PHOTOS))
      const look = html.slice(html.indexOf('<section class="sec" aria-labelledby="h-look">'))
      expect(look.startsWith('<section'), lang).toBe(true)
      expect(look).toContain(`<h2 class="sec__h" id="h-look">${w.look}</h2><div class="shots">`)
      const front = look.indexOf('<figure class="shot shot--front">')
      const panel = look.indexOf('<figure class="shot shot--panel">')
      expect(front).toBeGreaterThan(-1)
      expect(panel).toBeGreaterThan(front)
      expect(look).toContain(`alt="${esc(w.front[0])}"`)
      expect(look).toContain(`<figcaption>${w.front[1]}</figcaption>`)
      expect(look).toContain(`alt="${esc(w.panel[0])}"`)
      expect(look).toContain(`<figcaption>${w.panel[1]}</figcaption>`)
      expect(look.match(/loading="lazy"/g)).toHaveLength(2)
      expect(look).toContain('width="600" height="440"')
      expect(look).toContain('width="492" height="382"')
      // the last section of the page
      expect(look.indexOf('</section>')).toBe(look.lastIndexOf('</section>'))
    }
  })

  it('DS-15: a figure whose photograph is not set is absent; with neither, so is the section', () => {
    const one = main(render(config, 'en', new Map([['slot_4', fakeImage('slot_4', 492, 382)]])))
    expect(one).not.toContain('shot--front')
    expect(one).toContain('shot--panel')
    const none = main(render(config, 'fa'))
    expect(none).not.toContain('h-look')
    expect(none).not.toContain('<figure class="shot')
  })

  // (cr-4-10, cr-4-T11) BA-35, MK-29, DS-43: under the services list, message 14 word for word in
  // the page's language (or `line_named` once set), then the office number as a call link with the
  // phone icon. No heading, no drawing and no name while unset.
  it('BA-35 MK-29 DS-43: the optometrist line under the services list, then the call link, in four languages', () => {
    const phoneIcon =
      '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 4h3.5'
    for (const lang of ['fa', 'en', 'ar', 'tg'] as const) {
      const html = main(render(config, lang))
      const line = config.office.optometrist.line[lang]
      const services = html.indexOf('<ul class="services">')
      const at = html.indexOf(`<p class="services__more">${esc(line)}</p>`)
      expect(services, lang).toBeGreaterThan(-1)
      expect(at, lang).toBeGreaterThan(services)
      // Directly after the list and its wrapper, and directly before the call link.
      expect(html.slice(html.indexOf('</ul></div>', services) + 11, at), lang).toBe('')
      expect(html.slice(at), lang).toContain(`${esc(line)}</p><ul class="facts"><li>${phoneIcon}`)
      const call = html.slice(at, html.indexOf('</ul>', at + 1))
      expect(call, lang).toContain(
        `<span><a href="${telHref(config.office.phone)}"><bdi dir="ltr">${formatPhone(config.office.phone, lang)}</bdi></a>`,
      )
      // DS-9: on Arabic and Tajik pages the office's language line follows the number.
      if (lang === 'ar' || lang === 'tg')
        expect(call, lang).toContain(
          `</a><br/><span class="small soft langs-line">${esc(config.office.languages_line[lang])}</span></span>`,
        )
      // No heading, drawing or name of its own.
      const section = html.slice(services, html.indexOf('</section>', services))
      expect(section.match(/<h[1-6]/g), lang).toBeNull()
      expect(section, lang).not.toContain('class="sketch"')
    }
    expect(config.office.optometrist.line_named).toBeNull()
  })

  it('BA-35: with `line_named` set (the filled configuration) the named line shows instead', () => {
    const filled = testConfig('filled')
    const named = filled.office.optometrist.line_named
    if (named === null) throw new Error('the filled configuration names the optometrist')
    for (const lang of ['fa', 'en'] as const) {
      const html = main(render(filled, lang))
      expect(html).toContain(`<p class="services__more">${esc(named[lang])}</p>`)
      expect(html).not.toContain(esc(filled.office.optometrist.line[lang]))
    }
  })
})
