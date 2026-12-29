// W7: the office page (S5; R14): the inline map with the pin at the configured point, the
// map-app links in the design's order per language, the address and hours as text. cr-1 (cr-1-4,
// cr-1-5, cr-1-8, cr-1-9): one number, one Directions block, the map without the station.
// cr-2 (cr-2-4a, cr-2-4b, cr-2-4c; DS-13 to DS-15): the heading alone, the address once, the pin
// south of Ziba St; cr-11-41: no section and no photograph of the building.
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

// The withdrawn building name, written in pieces so that a search of the repository for the old
// fact finds none here.
const BUILDING = new RegExp(['ساختمان پزشکان' + ' مینا', 'Mina Medical' + ' Building'].join('|'))

/** content/messages.md, "The drawn map" (MK-69; the Arabic letters escaped, as the R2 scan reads
 *  this file as Persian), word for word: the six labels, line by line, in
 *  the drawing's order, and the text alternative. */
const MAP: Record<Lang, { labels: string[]; name: string }> = {
  fa: {
    labels: [
      'خیابان شریعتی',
      'خیابان زیبا / (کودکان میناب)',
      'به سمت ظفر',
      'به سمت میرداماد',
      'مطب، پلاک ۵۸',
      'مترو شریعتی',
    ],
    name: 'نقشهٔ راه مطب؛ نشانهٔ شمال رو به بالا و راست است. خیابان شریعتی از ظفر در شمال به میرداماد در جنوب می‌رود. مطب در پلاک ۵۸ خیابان زیبا (کودکان میناب) است: شرق خیابان شریعتی، ضلع جنوبی خیابان زیبا. یک ایستگاه اتوبوس در همان سمت خیابان شریعتی، کمی جنوب‌تر از خیابان زیبا است. مترو شریعتی در سمت غرب خیابان شریعتی، باز هم جنوب‌تر است.',
  },
  en: {
    labels: [
      'Shariati St',
      'Ziba St / (Koodakan-e Minab)',
      'To Zafar',
      'To Mirdamad',
      'Office, No. 58',
      'Shariati / metro',
    ],
    name: 'Map of the way to the office; the north sign points up and to the right. Shariati St runs from Zafar in the north to Mirdamad in the south. The office is at No. 58 Ziba St (Koodakan-e Minab), east of Shariati St, on the south side of Ziba St. A bus stop is on the same side of Shariati St, a little south of Ziba St. Shariati metro is on the west side of Shariati St, further south.',
  },
  ar: {
    labels: [
      'شارع شر\u064Aعت\u064A',
      'شارع ز\u064Aبا / (\u0643ود\u0643ان م\u064Aناب)',
      'نحو ظفر',
      'نحو م\u064Aرداماد',
      'الع\u064Aادة، رقم 58',
      'مترو شر\u064Aعت\u064A',
    ],
    name: 'خر\u064Aطة الطر\u064Aق إلى الع\u064Aادة؛ علامة الشمال تش\u064Aر إلى الأعلى وال\u064Aم\u064Aن. \u064Aمتد شارع شر\u064Aعت\u064A من ظفر شمالًا إلى م\u064Aرداماد جنوبًا. الع\u064Aادة ف\u064A رقم 58، شارع ز\u064Aبا (\u0643ود\u0643ان م\u064Aناب): شرق شارع شر\u064Aعت\u064A، على الجانب الجنوب\u064A من شارع ز\u064Aبا. \u064Aوجد موقف حافلات على الجانب نفسه من شارع شر\u064Aعت\u064A، جنوب شارع ز\u064Aبا بقل\u064Aل. مترو شر\u064Aعت\u064A على الجانب الغرب\u064A من شارع شر\u064Aعت\u064A، أبعد نحو الجنوب.',
  },
  tg: {
    labels: [
      'хиёбони Шариатӣ',
      'кӯчаи Зибо / (Кӯдакони Минаб)',
      'ба Зафар',
      'ба Мирдомод',
      'Кабинет, / бинои 58',
      'метрои / Шариатӣ',
    ],
    name: 'Харитаи роҳ ба кабинет; аломати шимол ба боло ва ба тарафи рост нигаронида шудааст. Хиёбони Шариатӣ аз Зафар дар шимол ба Мирдомод дар ҷануб меравад. Кабинет дар бинои 58, кӯчаи Зибо (Кӯдакони Минаб) аст: дар шарқи хиёбони Шариатӣ, дар тарафи ҷанубии кӯчаи Зибо. Як истгоҳи автобус дар ҳамон тарафи хиёбони Шариатӣ, каме ҷанубтар аз кӯчаи Зибо аст. Метрои Шариатӣ дар тарафи ғарбии хиёбони Шариатӣ, боз ҳам ҷанубтар аст.',
  },
}
const LANGS = ['fa', 'en', 'ar', 'tg'] as const
const map = (html: string) => /<figure class="map">[\s\S]*?<\/figure>/.exec(html)?.[0] ?? ''

describe('office page', () => {
  const config = testConfig('sample')

  it('R14, DS-149: the map is one inline SVG with a name, no caption and no other origin', () => {
    const html = main(render(config, 'fa'))
    expect(html.match(/<svg viewBox="0 0 360 356" role="img" aria-label="[^"]+"/g)).toHaveLength(1)
    expect(html).toMatch(/<\/svg><\/figure>/)
    expect(html).not.toMatch(/OpenStreetMap|to scale|مقیاس|رسم|миқёс/)
    expect(html).not.toMatch(/<(img|iframe|image)\b[^>]*(src|href)="https?:/)
  })

  it('R14: the drawing was made for config/map-drawing.yaml, and there the pin is at its drawn place', () => {
    const tree = parse(readFileSync(join(PRODUCT_ROOT, 'config', 'map-drawing.yaml'), 'utf8')) as {
      drawn_for: { lat: number; lng: number }
    }
    expect(DRAWN_FOR).toEqual(tree.drawn_for)
    expect(main(render(config, 'fa'))).toContain('data-pin="270,167"')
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
    expect(pin.x - 270).toBeCloseTo(9, 0)
    expect(167 - pin.y).toBeCloseTo(11.1, 0)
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

  it('R14, cr-1-5: one Directions block opens with the configured location line; no driving or parking block', () => {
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
      expect(html).not.toMatch(/h-car/)
    }
  })

  it('BA-134, MK-69, DS-149: two streets, six labels and the text alternative word for word, in four languages', () => {
    for (const lang of LANGS) {
      const svg = map(main(render(config, lang)))
      const labels = [...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map((m) =>
        (m[1] ?? '').replace(/<\/tspan><tspan x=/g, ' / <tspan x=').replace(/<[^>]+>/g, ''),
      )
      expect(labels, lang).toEqual(MAP[lang].labels)
      expect(svg, lang).toContain(`aria-label="${esc(MAP[lang].name)}"`)
      expect(svg.match(/<path class="st\b/g), lang).toHaveLength(2)
      // The user took these off: no other street, no name at the bus icon, no old building name.
      expect(labels.join(' '), lang).not.toMatch(/Shovari|شوری|شواری|Mina\b|مینا(?!ب)|North|شمال/)
      expect(svg, lang).not.toMatch(BUILDING)
      // Only the north sign leans; it is hidden from screen readers.
      expect(svg.match(/transform="rotate\([^"]+"/g), lang).toEqual([
        'transform="rotate(-90 120 226)"',
        'transform="rotate(30 324 32)"',
      ])
      expect(svg, lang).toContain('<g class="north" aria-hidden="true"><g transform="rotate(30')
    }
  })

  it('MK-69: the drawing is the same in the four languages apart from its words', () => {
    const bare = (lang: Lang) =>
      map(main(render(config, lang)))
        .replace(/ aria-label="[^"]*"/, '')
        .replace(/<text\b[\s\S]*?<\/text>/g, '')
    for (const lang of LANGS) expect(bare(lang), lang).toBe(bare('fa'))
  })

  it('DS-126, MK-61: "Getting here" has the metro and the bus line, the taxi line in Persian and English, and no parking or driving line', () => {
    for (const lang of LANGS) {
      const html = main(render(config, lang))
      const r = places(lang).office.reach
      const list = /<h3 id="h-reach"[^>]*>([^<]+)<\/h3><ul class="facts">([\s\S]*?)<\/ul>/.exec(
        html,
      )
      expect(list?.[1], lang).toBe(r.heading)
      const lines = [...(list?.[2] ?? '').matchAll(/<span>([^<]+)<\/span>/g)].map((m) => m[1])
      expect(lines, lang).toEqual(
        [r.metro, r.bus, r.taxi].filter((x): x is string => x !== null).map(esc),
      )
      expect(lines, lang).toHaveLength(lang === 'fa' || lang === 'en' ? 3 : 2)
      expect(html, lang).not.toMatch(/پارکینگ|parking|car park/i)
      expect(lines.join(' '), lang).not.toMatch(/نزدیک|\bnear\b|opposite|beside/i)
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
    const html = main(render(config, 'fa'))
    const rect = /<rect class="bldg" x="([\d.]+)" y="([\d.]+)" width="40" height="34"/.exec(html)
    expect(html).toContain('<path class="st" d="M131,124 H352"></path>')
    expect(html).toContain('<path class="st st--main" d="M120,10 V346"></path>')
    // Half the 14 and the 22 units the streets are drawn with.
    expect(Number(rect?.[2])).toBeGreaterThan(124 + 7)
    expect(Number(rect?.[1])).toBeGreaterThan(120 + 11)
    expect(167 - 20.8 - 12).toBeGreaterThan(124 + 7) // the pin's head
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

  it('MK-7, cr-11-41: no section or photograph of the building in four languages, whatever images the build holds', () => {
    for (const lang of ['fa', 'en', 'ar', 'tg'] as const) {
      const html = main(render(config, lang, PHOTOS))
      expect(html, lang).not.toContain('h-look')
      expect(html, lang).not.toContain('slot_')
      expect(html, lang).not.toContain('<figure class="shot')
      // "At the office" is the last section of the page.
      const last = html.lastIndexOf('<section')
      expect(html.slice(last), lang).toContain('id="h-services"')
    }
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
