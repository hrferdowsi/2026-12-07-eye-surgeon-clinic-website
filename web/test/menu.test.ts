// (cr-4-2, cr-4-T9) The grouped menu, from the served HTML (BA-24: every link is there without
// script). BA-22: on every Persian and English page every configured area group (six since cr-6) in the configured order,
// each with every topic of its area in the area page's order. (cr-11-T86, DS-132, MK-73) Before them
// the site's own pages in marketing's order, sign-in last. BA-23: Arabic and Tajik have the
// configured areas, no topics and six pages, only the sign-in leading outside their language. BA-25: with
// `menu.show_topics` false no language lists a topic and the area pages still do. D26: the pages
// the server renders read the same menu from web-render.json. DS-31: the current page and section.
// DS-37: the abroad (contact) page is among the clinic links. Built from the real content set, as
// the menu is the real content's topics.
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { ALL_LANGS, paths, portalPaths, type Lang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { parse, stringify } from 'yaml'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { readRenderData } from '../src/build/render-data.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { REAL_CONTENT } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-menu-'))
/** (cr-6-4) The configuration decides how many areas there are: six since cr-6. */
const AREA_COUNT = testConfig('sample').areas.list.length
const builds = {} as Record<'on' | 'off', string>

/** The sample configuration with the menu's topics switched on or off (BA-25). */
function configWith(showTopics: boolean): string {
  const file = writeConfig(tmp(), 'sample')
  const tree = parse(readFileSync(file, 'utf8')) as { menu: { show_topics: { value: boolean } } }
  tree.menu.show_topics.value = showTopics
  writeFileSync(file, stringify(tree))
  return file
}

beforeAll(async () => {
  for (const [key, on] of [
    ['on', true],
    ['off', false],
  ] as const) {
    const outDir = tmp()
    await buildSite({
      productRoot: PRODUCT_ROOT,
      configPath: configWith(on),
      outDir,
      states: false,
      contentDir: REAL_CONTENT,
      images: () => [THEATRE],
    })
    builds[key] = outDir
  }
}, 300_000)

const page = (build: 'on' | 'off', path: string) =>
  readFileSync(join(builds[build], 'public', path, 'index.html'), 'utf8')

/** Every built public page of a language: its address. */
function pagesOf(build: 'on' | 'off', lang: Lang): string[] {
  const root = join(builds[build], 'public')
  const out: string[] = []
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name)
      if (statSync(full).isDirectory()) walk(full)
      else if (name === 'index.html') out.push(`/${relative(root, dir)}/`.replace('//', '/'))
    }
  }
  walk(root)
  const prefix = lang === 'fa' ? null : `/${lang}/`
  return out.filter((p) =>
    prefix === null ? !/^\/(en|ar|tg)\//.test(p) && !p.startsWith('/_') : p.startsWith(prefix),
  )
}

interface Group {
  head: { href: string; current: string | null; text: string; drawing: boolean }
  topics: { href: string; current: string | null; text: string }[]
}

/** The menu panel of a page, read from its HTML. */
function menuOf(html: string): { groups: Group[]; clinic: { href: string; icon: boolean }[] } {
  const panel = /<nav class="menu__panel[^"]*"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1]
  if (panel === undefined) throw new Error('no menu panel')
  const link = (a: string) => ({
    href: /href="([^"]*)"/.exec(a)?.[1] ?? '',
    current: /aria-current="(\w+)"/.exec(a)?.[1] ?? null,
    text: a.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ''),
  })
  const [site = '', narrow = '', wide = ''] = panel.split(/<(?:details|div) class="mareas [^"]*">/)
  // (cr-11-T86) The group is in the page twice, for the stylesheet to show one: the same but its ids.
  const list = (x: string) =>
    (/<ul class="menu__groups"[\s\S]*(?=<\/(?:details|div)>)/.exec(x)?.[0] ?? '').replace(
      /(id="|url\(#|labelledby="|href="#)m[gnw]-[^")]*/g,
      '$1',
    )
  expect(list(narrow).length).toBeGreaterThan(100)
  expect(list(narrow)).toBe(list(wide))
  const groups = wide
    .split('<li class="mgroup">')
    .slice(1)
    .map((g) => {
      const anchors = [...g.matchAll(/<a [^>]*>[\s\S]*?<\/a>/g)].map((m) => m[0])
      const [head = '', ...topics] = anchors
      return {
        head: { ...link(head), drawing: head.includes('class="sketch"') },
        topics: topics.map(link),
      }
    })
  const clinic = [...site.matchAll(/<a [^>]*>[\s\S]*?<\/a>/g)].map((m) => ({
    href: link(m[0]).href,
    icon: /^<a [^>]*><svg class="icon[" ]/.test(m[0]),
  }))
  return { groups, clinic }
}

/** The same menu without its current-page marks. */
const unmarked = (html: string) =>
  (/<nav class="menu__panel[^"]*"[^>]*>[\s\S]*?<\/nav>/.exec(html)?.[0] ?? '').replace(
    / aria-current="\w+"/g,
    '',
  )

/** The topic links an area page lists under its topics heading, in order. */
function areaPageTopics(html: string): string[] {
  const list = /<nav aria-labelledby="h-topics"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? ''
  return [...list.matchAll(/href="([^"]*)"/g)].map((m) => m[1] ?? '')
}

const CLINIC_CORE = (lang: 'fa' | 'en') => [
  paths.about(lang),
  paths.office(lang),
  paths.booking(lang),
  paths.check(lang),
  paths.abroad(lang),
  paths.articles(lang),
  paths.questions(lang),
  portalPaths.signIn(lang),
]
const CLINIC_KEY = (lang: Lang) => [
  paths.about(lang),
  paths.office(lang),
  paths.booking(lang),
  paths.check(lang),
  paths.abroad(lang),
  portalPaths.signIn('en'),
]

describe('the grouped menu (cr-4-2, DS-34)', () => {
  it('BA-22 fa, en: every configured area group in the configured order, each with every topic of its area as the area page lists it, after the eight pages of the site with icons', () => {
    const areas = readRenderData(builds.on).areas
    for (const lang of ['fa', 'en'] as const) {
      const menu = menuOf(page('on', paths.home(lang)))
      expect(menu.groups.map((g) => g.head.href)).toEqual(
        areas[lang].map((a) => paths.area(lang, a.id)),
      )
      for (const [i, g] of menu.groups.entries()) {
        const area = areas[lang][i]
        if (area === undefined) throw new Error('more groups than areas')
        expect(g.head.text, `${lang} ${area.id}`).toBe(area.name)
        expect(g.head.drawing, `${lang} ${area.id}: the drawing heads the group`).toBe(true)
        const listed = areaPageTopics(page('on', paths.area(lang, area.id)))
        expect(listed.length, `${lang} ${area.id}: the area page lists topics`).toBeGreaterThan(0)
        expect(
          g.topics.map((x) => x.href),
          `${lang} ${area.id}: the area page's order`,
        ).toEqual(listed)
      }
      // Lazy eye is a topic of strabismus (R6a).
      const squint = menu.groups.find((g) => g.head.href === paths.area(lang, 'strabismus'))
      expect(squint?.topics.map((x) => x.href)).toContain(
        paths.topic(lang, 'strabismus', 'lazy-eye'),
      )
      expect(menu.clinic.map((c) => c.href)).toEqual(CLINIC_CORE(lang))
      expect(menu.clinic.every((c) => c.icon)).toBe(true)
    }
  })

  it('BA-22, BA-24: every Persian and English page serves the same whole menu', () => {
    for (const lang of ['fa', 'en'] as const) {
      const home = unmarked(page('on', paths.home(lang)))
      const all = pagesOf('on', lang)
      expect(all.length).toBeGreaterThan(20)
      for (const path of all) expect(unmarked(page('on', path)), path).toBe(home)
    }
  })

  it('BA-23 ar, tg: every configured area, no topic links, six pages of the site, only the English sign-in outside the language', () => {
    for (const lang of ['ar', 'tg'] as const)
      for (const path of pagesOf('on', lang)) {
        const html = page('on', path)
        const menu = menuOf(html)
        expect(menu.groups, path).toHaveLength(AREA_COUNT)
        expect(
          menu.groups.every((g) => g.topics.length === 0),
          path,
        ).toBe(true)
        expect(menu.clinic.map((c) => c.href)).toEqual(CLINIC_KEY(lang))
        const hrefs = [
          ...menu.groups.map((g) => g.head.href),
          ...menu.clinic.map((c) => c.href).slice(0, -1),
        ]
        for (const h of hrefs) expect(h.startsWith(`/${lang}/`), `${path}: ${h}`).toBe(true)
      }
  })

  it('BA-25: with the topics switched off no language lists a topic, and the area pages still do', () => {
    for (const lang of ALL_LANGS) {
      const menu = menuOf(page('off', paths.home(lang)))
      expect(menu.groups, lang).toHaveLength(AREA_COUNT)
      expect(menu.groups.every((g) => g.topics.length === 0)).toBe(true)
    }
    for (const lang of ['fa', 'en'] as const)
      expect(areaPageTopics(page('off', paths.area(lang, 'strabismus'))).length).toBeGreaterThan(0)
    for (const lang of ALL_LANGS)
      expect(readRenderData(builds.off).areas[lang].every((a) => a.topics.length === 0)).toBe(true)
  })

  it('D26: web-render.json carries the topics (fa, en) and none (ar, tg); a page the server renders has the built menu', () => {
    const data = readRenderData(builds.on)
    for (const lang of ['ar', 'tg'] as const)
      expect(data.areas[lang].every((a) => a.topics.length === 0)).toBe(true)
    for (const lang of ['fa', 'en'] as const) {
      expect(data.areas[lang].some((a) => a.topics.length > 0)).toBe(true)
      for (const a of data.areas[lang])
        for (const x of a.topics) {
          expect(x.slug).toMatch(/^[a-z0-9-]+$/)
          expect(x.name.length).toBeGreaterThan(0)
        }
    }
    const renderer = createRenderer(builds.on)
    for (const lang of ALL_LANGS)
      expect(unmarked(renderer.error({ status: 404 }, lang)), lang).toBe(
        unmarked(page('on', paths.home(lang))),
      )
  })

  it('DS-31: on a topic page the topic is the current page and its area the current section; on an area page the area is the current page; one current page in the menu', () => {
    for (const lang of ['fa', 'en'] as const) {
      const topic = menuOf(page('on', paths.topic(lang, 'strabismus', 'lazy-eye')))
      const squint = topic.groups.find((g) => g.head.href === paths.area(lang, 'strabismus'))
      expect(squint?.head.current).toBe('true')
      const marked = topic.groups.flatMap((g) => g.topics.filter((x) => x.current !== null))
      expect(marked).toEqual([
        expect.objectContaining({
          href: paths.topic(lang, 'strabismus', 'lazy-eye'),
          current: 'page',
        }),
      ])
      const area = menuOf(page('on', paths.area(lang, 'eyelids')))
      const current = [
        ...area.groups.flatMap((g) => [g.head, ...g.topics]),
        ...area.clinic.map((c) => ({ ...c, current: null })),
      ].filter((x) => x.current !== null)
      expect(current.map((x) => [x.href, x.current])).toEqual([
        [paths.area(lang, 'eyelids'), 'page'],
      ])
      const questions = page('on', paths.questions(lang))
      expect(questions).toMatch(
        new RegExp(`<a href="${paths.questions(lang)}" aria-current="page">`),
      )
    }
  })
})

describe('the optometrist (cr-4-10)', () => {
  it('BA-35, DS-43: only the four office pages carry the line, never in a title, description, heading, structured data or the menu', () => {
    const config = testConfig('sample')
    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/'/g, '&#x27;').replace(/"/g, '&quot;')
    for (const lang of ALL_LANGS) {
      const line = esc(config.office.optometrist.line[lang])
      for (const path of pagesOf('on', lang)) {
        const html = page('on', path)
        const n = html.split(line).length - 1
        expect(n, path).toBe(path === paths.office(lang) ? 1 : 0)
        const head = html.slice(0, html.indexOf('</head>'))
        const menu = /<nav class="menu__panel[^"]*"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? ''
        for (const part of [head, menu, ...(html.match(/<h[1-6][\s\S]*?<\/h[1-6]>/g) ?? [])])
          expect(part, path).not.toMatch(
            /optometrist|اپتومتریست|بینایی‌سنج|البصر\u064Aات|Оптометрист/i,
          )
      }
    }
  })
})
