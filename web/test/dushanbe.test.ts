// cr-4-T15 (R15b, R15c; BA-32 to BA-34, MK-25, MK-26, DS-39 to DS-41) and cr-4-T14 (MK-27, BA-31,
// DS-42): the `{{dushanbe_*}}` tokens, the Dushanbe section and panel, the photograph's two states
// and the pinned list of pages it may appear on, and the abroad form's cr-4 words and WhatsApp.
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseConfig, paths, type Lang, type SiteConfig } from '@clinic/shared'
import { PRODUCT_ROOT, configTree, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import { parse, stringify } from 'yaml'
import { buildSite, type BuildResult } from '../src/build/build.js'
import { DushanbeActions } from '../src/components/dushanbe.js'
import { parseBody } from '../src/content/markdown.js'
import { prune } from '../src/content/prune.js'
import { tokenValue } from '../src/content/tokens.js'
import { formatPhoneIntl } from '../src/format.js'
import { dict, dushanbeWords } from '../src/i18n/index.js'
import { DUSHANBE, PHOTO_LIMIT, imageEntries } from '../src/images/manifest.js'
import { REAL_CONTENT } from './support/content-fixture.js'

const sample = testConfig('sample')
const filled = testConfig('filled')

describe('cr-4-T15 tokens', () => {
  it('the four tokens are known, so the abroad files load', () => {
    const { problems } = parseBody(
      '{{dushanbe_place}} {{dushanbe_address}} {{dushanbe_phone}}\n\n{{dushanbe_days}}\n',
    )
    expect(problems).toEqual([])
  })

  it('an unknown dushanbe token still fails', () => {
    expect(parseBody('{{dushanbe_fax}}\n').problems).toEqual(['unknown token {{dushanbe_fax}}'])
  })

  it('place and address in the page language; the phone is international, Persian digits on fa', () => {
    for (const lang of ['fa', 'en', 'ar', 'tg'] as const) {
      expect(tokenValue('dushanbe_address', sample, lang)).toEqual({
        kind: 'text',
        text: sample.dushanbe.address[lang],
      })
      expect(tokenValue('dushanbe_place', sample, lang)).toEqual({
        kind: 'text',
        text: sample.dushanbe.place?.[lang],
      })
      expect(tokenValue('dushanbe_phone', sample, lang)).toEqual({
        kind: 'phone',
        e164: '+992446400102',
        international: true,
      })
    }
    expect(formatPhoneIntl('+992446400102', 'en')).toBe('+992 44 640 0102')
    expect(formatPhoneIntl('+992446400102', 'tg')).toBe('+992 44 640 0102')
    expect(formatPhoneIntl('+992446400102', 'fa')).toBe('+۹۹۲ ۴۴ ۶۴۰ ۰۱۰۲')
  })

  it('days unset: the paragraph is left out; set: it stays', () => {
    const { blocks } = parseBody('A.\n\n{{dushanbe_days}}\n\nB.\n')
    expect(sample.dushanbe.days).toBeNull()
    expect(prune(blocks, sample, 'en')).toHaveLength(2)
    expect(prune(blocks, filled, 'en')).toHaveLength(3)
    expect(tokenValue('dushanbe_days', filled, 'en')).toEqual({
      kind: 'text',
      text: filled.dushanbe.days?.en,
    })
  })

  it('place unset: a paragraph naming it is left out', () => {
    const tree = configTree('sample') as { dushanbe: { place: { value: unknown } } }
    tree.dushanbe.place.value = null
    const config = parseConfig(tree, 'place unset')
    const { blocks } = parseBody('At {{dushanbe_place}}.\n\n{{dushanbe_address}}\n')
    const lang: Lang = 'en'
    expect(prune(blocks, config, lang)).toHaveLength(1)
  })
})

// ---- the built pages (real content: the en, ar and tg abroad files carry the #dushanbe section) ----------

const tmp = () => mkdtempSync(join(tmpdir(), 'web-dushanbe-'))
const BUILDS = ['sample', 'filled', 'unset'] as const
type Build = (typeof BUILDS)[number]
const built = {} as Record<Build, { dir: string; result: BuildResult; config: SiteConfig }>

/** `unset`: the delivered configuration with the patient's consent mark unset (a test
 *  configuration; since cr-5 config/site.yaml has it set: BA-36, BA-34 amended). */
function configFile(variant: Build): string {
  if (variant !== 'unset') return writeConfig(tmp(), variant)
  const tree = configTree('sample') as {
    photos: { dushanbe: { consent_confirmed: { value: boolean } } }
  }
  tree.photos.dushanbe.consent_confirmed.value = false
  const path = join(tmp(), 'site.unset.yaml')
  writeFileSync(path, stringify(tree))
  return path
}

beforeAll(async () => {
  for (const variant of BUILDS) {
    const dir = tmp()
    const configPath = configFile(variant)
    const result = await buildSite({
      productRoot: PRODUCT_ROOT,
      configPath,
      outDir: dir,
      states: false,
      contentDir: REAL_CONTENT,
      // Only the photograph is processed here; the others have their own tests.
      images: (c) => imageEntries(c).filter((e) => e.name === DUSHANBE),
    })
    built[variant] = {
      dir,
      result,
      config: parseConfig(parse(readFileSync(configPath, 'utf8')), variant),
    }
  }
}, 300_000)

const LANGS = ['fa', 'en', 'ar', 'tg'] as const
/** (cr-11-T85, BA-121) The section and the photograph are not on the Persian page. */
const TELLING = ['en', 'ar', 'tg'] as const
const html = (b: Build, path: string) =>
  readFileSync(join(built[b].dir, 'public', path, 'index.html'), 'utf8')
const publicPages = (b: Build) =>
  built[b].result.manifest.pages.filter((p) => p.path.endsWith('/') && p.type !== 'test')
/** The section `#dushanbe` of a built abroad page. */
const section = (page: string) => {
  const at = page.indexOf('<section class="dush"')
  expect(at).toBeGreaterThan(-1)
  return page.slice(at, page.indexOf('</section>', at))
}
const textOf = (h: string) => h.replace(/<[^>]+>/g, '')
/** The page's body: the inlined stylesheet names every class, so class checks read the body. */
const body = (b: Build, path: string) => {
  const page = html(b, path)
  return page.slice(page.indexOf('<body'))
}

describe('cr-4-T15: the Dushanbe section (BA-32, MK-25, DS-39)', () => {
  it('in English, Arabic and Tajik: place, address, one tel: link in international form, map, the button to the same page form above the call line', () => {
    for (const lang of TELLING) {
      const page = html('sample', paths.abroad(lang))
      const s = section(page)
      const c = built.sample.config
      expect(s).toContain(c.dushanbe.address[lang])
      expect(s).toContain(c.dushanbe.place?.[lang])
      expect(page.match(/href="tel:\+992446400102"/g), lang).toHaveLength(1)
      expect(s).toContain(
        `<span class="dush__num">(<a href="tel:+992446400102"><bdi dir="ltr">${formatPhoneIntl('+992446400102', lang)}</bdi></a>)</span>`,
      )
      expect(s).toContain(`href="${c.dushanbe.map}" rel="noopener noreferrer"`)
      const button = s.indexOf(`<a class="btn" href="#h-form">${dushanbeWords(lang).button}`)
      expect(button, lang).toBeGreaterThan(-1)
      expect(button).toBeLessThan(s.indexOf('tel:+992446400102'))
      expect(s.indexOf('class="btn-row dush__acts"')).toBeLessThan(s.indexOf('dush__call'))
      // The form it leads to is on the same page, its heading focusable.
      expect(page).toContain('<h2 id="h-form" tabindex="-1">')
    }
  })

  it('the call line names him in Tajik letters on every page: the label and doctor.name.tg on en and ar, the Tajik sentence on tg', () => {
    const name = built.sample.config.doctor.name.tg
    for (const lang of ['en', 'ar'] as const) {
      const s = section(html('sample', paths.abroad(lang)))
      expect(s).toContain(
        `<span class="dush__say">${dushanbeWords(lang).sayName ?? ''} <b lang="tg" dir="ltr">${name}</b></span>`,
      )
    }
    const tg = textOf(section(html('sample', paths.abroad('tg'))))
    expect(tg.toLowerCase()).toContain(name.toLowerCase())
  })

  it('days unset: no days paragraph; days set in a test configuration: it shows', () => {
    const days = built.filled.config.dushanbe.days
    expect(built.sample.config.dushanbe.days).toBeNull()
    for (const lang of TELLING) {
      expect(days?.[lang]).toBeTruthy()
      expect(section(html('filled', paths.abroad(lang)))).toContain(`<p>${days?.[lang] ?? ''}</p>`)
      expect(section(html('sample', paths.abroad(lang)))).not.toContain(days?.[lang])
    }
  })

  it('no "clinic" word in the section outside the place name (en, tg); the title names Tehran and Dushanbe', () => {
    const word: Record<'en' | 'tg', RegExp> = { en: /clinic/i, tg: /клиника/i }
    for (const lang of ['en', 'tg'] as const) {
      const place = built.sample.config.dushanbe.place?.[lang] ?? ''
      const text = textOf(section(html('sample', paths.abroad(lang))))
        .split(place)
        .join('')
      expect(text, lang).not.toMatch(word[lang])
    }
    const title = /<title>([^<]*)<\/title>/.exec(html('sample', paths.abroad('en')))?.[1] ?? ''
    expect(title).toMatch(/Tehran/)
    expect(title).toMatch(/Dushanbe/)
  })

  it('BA-33: on /tg/abroad/ the section comes before the Tehran hours and the form', () => {
    const page = html('sample', paths.abroad('tg'))
    expect(page.indexOf('id="dushanbe"')).toBeLessThan(page.indexOf('id="hours"'))
    expect(page.indexOf('id="dushanbe"')).toBeLessThan(page.indexOf('id="h-form"'))
  })

  it('MK-101: with the form off, the button is a line with the office number as a call link; the map chip stays', () => {
    const config = built.sample.config
    const draw = (abroad: 'on' | 'off' | 'unknown', samePage: boolean) =>
      renderToStaticMarkup(
        createElement(DushanbeActions, {
          ctx: { config, switches: { booking: 'on', call: 'on', abroad } },
          lang: 'en',
          samePage,
        }),
      )
    const number = `<a href="tel:${config.office.phone}"><bdi dir="ltr">${formatPhoneIntl(config.office.phone, 'en')}</bdi></a></p>`
    for (const state of ['off', 'unknown'] as const) {
      expect(draw(state, true)).toContain(`<p class="dush__ask">Call the office: ${number}`)
      expect(draw(state, false)).toContain(
        `<p class="dush__ask">To find out when he is next in Dushanbe, call the office: ${number}`,
      )
      expect(draw(state, true)).not.toContain('class="btn"')
      expect(draw(state, true)).toContain(config.dushanbe.map)
    }
    expect(draw('on', true)).toContain('class="btn" href="#h-form"')
    expect(draw('on', true)).not.toContain('dush__ask')
  })
})

describe('cr-4-T15: the Tajik home panel (DS-40, BA-33, MK-28)', () => {
  it('is the first section on the sheet, before the box for patients abroad, with its parts in order', () => {
    const page = html('sample', paths.home('tg'))
    const sheet = page.slice(page.indexOf('<div class="sheet">'))
    const first = /<section[^>]*aria-labelledby="([^"]+)"/.exec(sheet)?.[1]
    expect(first).toBe('h-dushanbe')
    expect(sheet.indexOf('h-dushanbe')).toBeLessThan(sheet.indexOf('h-abroad'))
    const t = dushanbeWords('tg')
    const order = [
      `<h2 id="h-dushanbe">${t.heading}</h2>`,
      `<p class="lead">${t.lead}</p>`,
      built.sample.config.dushanbe.address.tg,
      `<a class="btn" href="/tg/abroad/#h-form">${t.button}`,
      'href="tel:+992446400102"',
    ].map((s) => page.indexOf(s))
    expect(order.every((i) => i > -1)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    expect(page.match(/href="tel:\+992446400102"/g)).toHaveLength(1)
  })

  it('no other home page has the panel; the place number is on no other page', () => {
    for (const lang of ['fa', 'en', 'ar'] as const)
      expect(body('sample', paths.home(lang))).not.toContain('dush--panel')
    const allowed = new Set([...TELLING.map((l) => paths.abroad(l)), paths.home('tg')])
    for (const p of publicPages('sample'))
      if (!allowed.has(p.path))
        expect(html('sample', p.path), p.path).not.toContain('+992446400102')
  })
})

describe('cr-4-T14: the form for patients abroad and message 9 (MK-27, BA-31, DS-42)', () => {
  it('the form has the cr-4 heading, lead, note label and button in four languages', () => {
    for (const lang of LANGS) {
      const f = dict(lang).forms
      const page = html('sample', paths.abroad(lang))
      expect(page).toContain(
        `<h2 id="h-form" tabindex="-1">${f.abroad.heading}</h2><p>${f.abroad.lead}</p>`,
      )
      expect(page).toMatch(
        new RegExp(`<label class="label" for="a-note">${f.abroad.note} <span class="optional">`),
      )
      expect(page).toContain(`>${f.abroad.send}</button>`)
    }
    expect(dict('en').forms.abroad.heading).toBe('Send the office your question')
    expect(dict('en').forms.abroad.send).toBe('Send question')
    expect(dict('en').forms.abroad.note).toBe('Your question')
  })

  it('the home pages carry message 9 as revised', () => {
    expect(dict('en').home.abroadLead).toBe(
      'Send the office your question. Visits are in Tehran, and Dr Ferdousi also sees patients in Dushanbe.',
    )
    for (const lang of LANGS)
      expect(html('sample', paths.home(lang))).toContain(
        `<p class="lead">${dict(lang).home.abroadLead}</p>`,
      )
  })

  it('no page asks for an account or a password: no password field, no field for an account', () => {
    for (const p of publicPages('filled')) {
      const page = body('filled', p.path)
      expect(page, p.path).not.toContain('type="password"')
      expect(page, p.path).not.toMatch(/name="(?:password|username|account)"/)
    }
  })

  it('BA-31: with the default configuration no page names WhatsApp or carries its glyph', () => {
    expect(built.sample.config.links.whatsapp).toBeNull()
    const glyph = 'M4 20l1.3-4.3A8 8 0 1 1 8.5 19L4 20Z'
    for (const p of publicPages('sample')) {
      const page = html('sample', p.path)
      expect(page, p.path).not.toMatch(/whatsapp|واتس|wa\.me/i)
      expect(page, p.path).not.toContain(glyph)
    }
  })

  it('BA-31: with a test number set, the chip stands under the form lead and in the Dushanbe actions, and the form offers the way', () => {
    const href = built.filled.config.links.whatsapp ?? ''
    expect(href).toMatch(/^https:\/\/wa\.me\/\d+$/)
    for (const lang of LANGS) {
      const f = dict(lang).forms.abroad
      const page = html('filled', paths.abroad(lang))
      const chip = `<a class="chip chip--wa" href="${href}" rel="noopener noreferrer">`
      expect(page).toContain(`<p>${f.lead}</p><p>${chip}`)
      if (lang !== 'fa') expect(section(page)).toContain(chip)
      expect(page).toContain(`>${f.whatsapp}</a>`)
      expect(page).toMatch(/<input[^>]*name="via"[^>]*value="whatsapp"/)
      expect(page).toContain(`>${f.ways.whatsapp}<`)
    }
    expect(html('filled', paths.home('tg'))).toContain('chip--wa')
  })
})

describe('cr-4-T15, cr-5-T2: the photograph (BA-34, BA-36, MK-26, DS-41)', () => {
  const PINNED = [...TELLING.map((l) => paths.abroad(l)), paths.home('tg')].sort()
  const files = (b: Build) =>
    readdirSync(join(built[b].dir, 'public', 'assets')).filter((f) => f.startsWith(`${DUSHANBE}-`))

  it('BA-34: with the consent mark unset in a test configuration: no file is made, no page has a figure or an empty box', () => {
    expect(built.unset.config.photos.dushanbe.consent_confirmed).toBe(false)
    expect(files('unset')).toEqual([])
    for (const p of publicPages('unset')) {
      const page = body('unset', p.path)
      expect(page, p.path).not.toContain('dush__photo')
      expect(page, p.path).not.toContain(`/${DUSHANBE}-`)
    }
  })

  it('BA-36, MK-26: with the delivered configuration (mark set): on exactly the English abroad page, the Arabic and Tajik contact pages and /tg/ (the pinned list)', () => {
    for (const b of ['sample', 'filled'] as const) {
      expect(built[b].config.photos.dushanbe.consent_confirmed).toBe(true)
      const using = publicPages(b)
        .filter((p) => html(b, p.path).includes(`/${DUSHANBE}-`))
        .map((p) => p.path)
        .sort()
      expect(using, b).toEqual(PINNED)
    }
  })

  it('lazy, sized, the alt of messages.md in the page language, no caption; never in a sharing image or structured data', () => {
    for (const path of PINNED) {
      const lang = TELLING.find((l) => paths.home(l) === path || paths.abroad(l) === path) ?? 'tg'
      const page = html('sample', path)
      const at = page.indexOf('<figure class="dush__photo">')
      expect(at, path).toBeGreaterThan(-1)
      const figure = page.slice(at, page.indexOf('</figure>', at))
      expect(figure).not.toContain('<figcaption')
      const img = /<img [^>]*>/.exec(figure)?.[0] ?? ''
      expect(img).toContain('loading="lazy"')
      expect(img).toMatch(/width="800" height="473"/)
      expect(img).toContain(`alt="${dushanbeWords(lang).photoAlt}"`)
      for (const m of page.matchAll(/<script type="application\/ld\+json"[^>]*>([^<]*)<\/script>/g))
        expect(m[1], path).not.toContain(DUSHANBE)
      expect(/<meta property="og:image" content="([^"]*)"/.exec(page)?.[1] ?? '').not.toContain(
        DUSHANBE,
      )
    }
  })

  it('every served file is at most 60 kB, at most 800 px wide, and carries no metadata', async () => {
    const made = files('sample')
    expect(made.length).toBeGreaterThan(0)
    for (const f of made) {
      const full = join(built.sample.dir, 'public', 'assets', f)
      expect(statSync(full).size, f).toBeLessThanOrEqual(PHOTO_LIMIT)
      const meta = await sharp(full).metadata()
      expect(meta.width, f).toBeLessThanOrEqual(800)
      expect(meta.exif, f).toBeUndefined()
      expect(meta.icc, f).toBeUndefined()
      expect(meta.xmp, f).toBeUndefined()
    }
    // Whole: the source's proportion, nothing cropped.
    const source = await sharp(
      join(PRODUCT_ROOT, built.sample.config.photos.dushanbe.file),
    ).metadata()
    const entry = imageEntries(built.sample.config).find((e) => e.name === DUSHANBE)
    expect(entry?.rect).toBeNull()
    expect(entry?.aspect).toBeNull()
    expect(Math.round((800 * source.height) / source.width)).toBe(473)
  })
})
