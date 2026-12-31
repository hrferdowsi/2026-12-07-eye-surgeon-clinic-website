// The static build (architecture section 3.2): validates the configuration, writes the pages,
// fingerprinted assets with Brotli and gzip copies, manifest.json and the budget report.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  ALL_LANGS,
  CORE_LANGS,
  paths,
  statesOf,
  toInstant,
  writeBuiltConfig,
  type BuildManifest,
  type CoreLang,
  type Lang,
  type SiteConfig,
  type StateCode,
  type SwitchesVM,
} from '@clinic/shared'
import { createElement, type ReactElement } from 'react'
import { now } from '../clock.js'
import { yearsInMedicine } from './account.js'
import type { PageContext } from '../components/context.js'
import { coreDict, dict } from '../i18n/index.js'
import { coreLang, isCoreLang, keyAlternates, type Alternates } from '../i18n/langs.js'
import { imageEntries, type ImageEntry } from '../images/manifest.js'
import { processImages } from '../images/pipeline.js'
import { AboutPage } from '../pages/about.js'
import { HomePage } from '../pages/home.js'
import { OfficePage } from '../pages/office.js'
import { TestPage } from '../pages/test-page.js'
import { renderDocument, type ShellProps } from '../shell.js'
import { fontFor, fontsOf } from '../styles/fonts.js'
import { servedFonts } from './font-source.js'
import { classesIn, pruneStylesheet } from '../styles/prune.js'
import { buildStylesheet, taskStylesheet } from '../styles/stylesheet.js'
import { ASSET_PREFIX, PublicDir, brotliSize, sha256Base64 } from './assets.js'
import {
  BUDGETS,
  BudgetError,
  checkBudgets,
  report,
  type Budgets,
  type PageWeight,
} from './budget.js'
import { loadContent } from '../content/loader.js'
import { areaSummaries } from './content.js'
import { readingPages } from './reading-pages.js'
import { writeErrorPages } from './error-pages.js'
import { writeRenderData } from './render-data.js'
import { assertTajikIcu, tgWordsFromIntl } from '../locale-words.js'
import { minifyScript, readScript, seenScript, serviceWorker } from './scripts.js'
import { checkDecor, type DECOR_LIMITS } from './decor-check.js'
import { drawnText, missingGlyphs, woff2Cmap } from './font-check.js'
import {
  ARTICLES_DESCRIPTION,
  PAGE_TEXT,
  robots,
  seoFor,
  sitemap,
  type PageNode,
  type ServiceArea,
} from './seo.js'

/** (bug cr-11-sit2-accessibility-3-2) Classes no built page has, only a server's answer that forms.js
 *  puts into one; served-styles.test.ts reads every such answer. */
const ANSWER_ONLY: ReadonlySet<string> = new Set(['refused', 'error'])

/** The committed sharing images (D9; `npm run share-images -w web` writes them). */
export const SHARE_DIR = new URL('../../assets/', import.meta.url)
export const shareFile = (lang: Lang) => new URL(`share-${lang}.png`, SHARE_DIR)
/** (cr-2) The language a page's manifest `counterpart` names: the other core language, and for
 *  Arabic and Tajik the English page (D18's fall-back language). */
const COUNTERPART: Record<Lang, Lang> = { fa: 'en', en: 'fa', ar: 'en', tg: 'en' }
/** (cr-11-T97; standing decision 7) The site's icons, in the order every page links them: the
 *  leaves mark, or with `identity.mark` off the letter «ف». Copies of design/icons/ and
 *  design/icons/mark-off/, served at the same three addresses. */
export const ROOT_ICONS = ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png'] as const
export const iconFile = (mark: boolean, name: (typeof ROOT_ICONS)[number]): URL =>
  new URL(`icons/${mark ? 'mark' : 'letter'}/${name}`, SHARE_DIR)

export interface BuildOptions {
  productRoot: string
  configPath: string
  outDir: string
  /** Writes the plain test page per language (test builds only). */
  testPages?: boolean
  budgets?: Budgets
  /** Content directory; default `<productRoot>/content` (tests point it at a fixture set). */
  contentDir?: string
  /** Replaces the image manifest (tests). */
  images?: (config: SiteConfig) => ImageEntry[]
  /** (cr-4-T8) SW_KILL=1: write the service worker that deletes its caches and unregisters. */
  swKill?: boolean
  /** Replaces the build id written into sw.js (tests); by default a hash of what was built. */
  buildId?: string
  /** (cr-11-T148) false: leave out the pages of the other states (`_state`), for a test that reads
   *  none of them; they are most of a build's time. */
  states?: boolean
  /** (cr-11-T125) Replaces the limits on the drawings (tests). */
  decor?: typeof DECOR_LIMITS
}

export interface BuildResult {
  manifest: BuildManifest
  weights: PageWeight[]
  /** Brotli size of the shell page (the test page) per language (Persian and English). */
  shell: Record<CoreLang, number>
  /** `public`: the pages the server renders; `reading` and `form`: the built pages without and with
   *  a patient form (cr-11). */
  css: { public: string; reading: string; form: string; staff: string; portal: string }
  report: string
}

const LANGS: readonly Lang[] = ALL_LANGS
const PUBLIC = 'public'

/** The id written into sw.js: a hash of what was built. The assets are listed by name: pictures are
 *  written as each is ready, so their order is not the same in two builds of one tree. */
export const buildIdOf = (
  assets: Readonly<Record<string, string>>,
  pages: readonly Pick<Page, 'path' | 'html'>[],
): string => {
  const named = Object.entries(assets).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return createHash('sha256')
    .update(JSON.stringify([named, pages.map((p) => [p.path, p.html])]))
    .digest('hex')
    .slice(0, 12)
}

interface Page {
  path: string
  lang: Lang
  type: string
  /** The page in each language it is built in (hreflang, sitemap; BA-7, MK-8). */
  alternates: Alternates
  html: string
  /** seo-5: the front-matter date of a topic or article page; nothing else has one. */
  lastmod?: string | null
  scripts: number
  /** Bytes a first load fetches beside the HTML (home): font, hero image, theatre print. */
  extra: number | null
}

export async function buildSite(opts: BuildOptions): Promise<BuildResult> {
  const started = performance.now()
  const { productRoot, outDir } = opts
  // (cr-7-T14) The Tajik words in web-render.json come from this Node's ICU: refuse one without.
  assertTajikIcu()
  const config = writeBuiltConfig(opts.configPath, outDir)
  rmSync(join(outDir, PUBLIC), { recursive: true, force: true })
  const out = new PublicDir(join(outDir, PUBLIC))

  const fontFiles = await servedFonts()
  for (const [file, bytes] of fontFiles) out.emit(file, bytes)
  // What a page in each language fetches: every file it may draw with (BA-8, DS-8).
  const fontBytes = Object.fromEntries(
    LANGS.map((l) => [l, fontsOf(l).reduce((n, f) => n + (fontFiles.get(f.name)?.length ?? 0), 0)]),
  ) as Record<Lang, number>

  // Every page is built with the whole public stylesheet; each group then keeps what it can use.
  const whole = buildStylesheet('public', (n) => out.served(n))
  const served = {
    public: taskStylesheet(whole),
    staff: buildStylesheet('staff', (n) => out.served(n)),
    portal: buildStylesheet('portal', (n) => out.served(n)),
    switches: buildStylesheet('switches', (n) => out.served(n)),
    hours: buildStylesheet('hours', (n) => out.served(n)),
    book: buildStylesheet('book', (n) => out.served(n)),
    erase: buildStylesheet('erase', (n) => out.served(n)),
    record: buildStylesheet('record', (n) => out.served(n)),
  }
  const seen = seenScript()
  const siteJs = out.emit('site.js', minifyScript(readScript('site.js')))
  const siteJsSize = brotliSize(minifyScript(readScript('site.js')))
  const formsJs = out.emit('forms.js', minifyScript(readScript('forms.js')))
  // (cr-11-T16, T17) what the name and phone fields do: the public forms and sign-up
  const fieldsJs = out.emit('fields.js', minifyScript(readScript('fields.js')))
  const formsJsSize =
    brotliSize(minifyScript(readScript('forms.js'))) +
    brotliSize(minifyScript(readScript('fields.js')))
  // (cr-8-T6, T7) The portal's scripts: served for the pages the server renders; never on a
  // built public page.
  out.emit('session.js', minifyScript(readScript('session.js')))
  out.emit('account.js', minifyScript(readScript('account.js')))
  // (cr-11-T88) only on a page with a look-up
  out.emit('combo.js', minifyScript(readScript('combo.js')))
  out.emit('sees.js', minifyScript(readScript('sees.js')))
  const seenSize = brotliSize(seen)

  const images = await processImages((opts.images ?? imageEntries)(config), productRoot, out.emit)
  const content = loadContent(opts.contentDir ?? join(productRoot, 'content'), config)
  // (cr-4-2, D26) The areas with the menu's topics: the static pages and, through
  // web-render.json, the pages the server renders read the same list.
  const summary = (lang: Lang) => areaSummaries(content[lang], config)
  writeRenderData(outDir, {
    version: 1,
    css: served,
    areas: { fa: summary('fa'), en: summary('en'), ar: summary('ar'), tg: summary('tg') },
    images: Object.fromEntries([...images].filter(([name]) => name.startsWith('licence'))),
    // (cr-7-T14, standards 13f) Tajik words from Node's ICU, for the Worker, whose Intl has none.
    locale: { tg: tgWordsFromIntl([config.office.postal.country]) },
  })

  // A language with no sharing image of its own (Arabic, Tajik) shares the English one, with its
  // English alt text (design-spec "Later"; cr-2-seo-p1-2).
  const share = {} as Record<Lang, string | null>
  for (const lang of LANGS) {
    const file = shareFile(lang)
    share[lang] = existsSync(file) ? out.emit(`share-${lang}.png`, readFileSync(file)) : null
  }
  for (const name of ROOT_ICONS)
    out.write(`/${name}`, readFileSync(iconFile(config.identity.mark, name)))

  const pages: Page[] = []
  const shell = {} as Record<CoreLang, number>
  const testPages = new Map<CoreLang, string>()
  const statePages: (Page & { code: StateCode })[] = []
  const codes = (lang: Lang) => (opts.states === false ? [] : statesOf(lang))
  // (cr-11-T122, Q20) Each language's pages once with everything on, then once for every state of
  // its own public rows. Neither another language nor the portal changes them.
  for (const [lang, code] of LANGS.flatMap((l) =>
    [null, ...codes(l)].map((c) => [l, c] as const),
  )) {
    const add = (page: Page) => {
      if (code === null) pages.push(page)
      else statePages.push({ ...page, code })
    }
    const ctx: PageContext = {
      config,
      lang,
      areas: summary(lang),
      articles: content[lang].articles,
      images,
      switches: switchesOf(lang, code),
    }
    const t = dict(lang)
    const name = config.doctor.name[lang]
    const font = fontFor(lang)
    const base: Omit<ShellProps, 'children' | 'title'> = {
      lang,
      css: whole,
      font: out.served(font.name),
      siteScript: siteJs,
    }
    const homes = keyAlternates(paths.home)
    const text = PAGE_TEXT[lang]
    const describe = (sentence: string) =>
      `${sentence} ${t.officeLabel} ${config.office.office_line[lang]}.`
    const hero = images.get('portrait')
    const seo = (
      path: string,
      alternates: Alternates,
      sentence: string,
      jsonLd = false,
      extra: { page?: PageNode; ogType?: 'website' | 'article'; service?: ServiceArea } = {},
    ) =>
      seoFor(config, lang, path, alternates, {
        description: describe(sentence),
        image: share[lang] ?? share.en,
        imageLang: share[lang] === null ? 'en' : lang,
        jsonLd,
        portrait: hero?.src ?? null,
        // (cr-9-3) the areas from the content, in the configured order
        services: ctx.areas.map(({ id, name }) => ({ id, name })),
        ...extra,
      })

    const heroBytes = hero?.files.find((f) => f.format === 'avif' && f.width === 720)?.bytes ?? 0
    // (cr-5-T2, D31, standards 13d) The print's largest AVIF: the file a 2x or 3x phone selects.
    const theatreBytes =
      (images.get('theatre')?.files ?? [])
        .filter((f) => f.format === 'avif')
        .sort((a, b) => b.width - a.width)[0]?.bytes ?? 0
    const homeTitle = t.title(name, config.doctor.role[lang])
    add({
      path: paths.home(lang),
      lang,
      type: 'home',
      alternates: homes,
      html: renderDocument({
        ...base,
        title: homeTitle,
        seo: seo(
          paths.home(lang),
          homes,
          text.homeDescription(name, config.doctor.role[lang]),
          true,
          { page: { type: 'WebPage', name: homeTitle } },
        ),
        seen,
        ...(hero === undefined ? {} : { hero }),
        bodyClass: 'has-bar',
        children: el(HomePage, { ctx }),
      }),
      scripts: siteJsSize + seenSize,
      extra: fontBytes[lang] + heroBytes + theatreBytes,
    })

    for (const [type, page, path] of [
      ['about', AboutPage, paths.about],
      ['office', OfficePage, paths.office],
    ] as const) {
      const alternates = keyAlternates(path)
      const title =
        type === 'about' ? text.about(name, config.doctor.role[lang]) : text.office(name)
      add({
        path: path(lang),
        lang,
        type,
        alternates,
        html: renderDocument({
          ...base,
          title,
          seo: seo(
            path(lang),
            alternates,
            type === 'about'
              ? text.aboutDescription(name, yearsInMedicine(config, lang))
              : text.officeDescription(name),
            true,
            { page: { type: 'WebPage', name: title } },
          ),
          bodyClass: 'has-bar',
          children: el(page, { ctx }),
        }),
        scripts: siteJsSize,
        extra: null,
      })
    }

    // The shell's test page: Persian and English only.
    if (code === null && isCoreLang(lang)) {
      const testHtml = renderDocument({
        ...base,
        title: coreDict(lang).testPage.heading,
        children: el(TestPage, { lang }),
      })
      testPages.set(lang, testHtml)
      if (opts.testPages === true)
        pages.push({
          path: paths.site(lang, '/_test/'),
          lang,
          type: 'test',
          alternates: Object.fromEntries(CORE_LANGS.map((l) => [l, paths.site(l, '/_test/')])),
          html: testHtml,
          scripts: siteJsSize,
          extra: null,
        })
    }
    for (const built of readingPages(
      { ...ctx, content: content[lang] },
      base,
      { formsScript: formsJs, scripts: [fieldsJs] },
      (path, alternates, d, extra) =>
        seo(path, alternates, d ?? ARTICLES_DESCRIPTION[coreLang(lang)](name), false, extra),
    ))
      add({
        ...built,
        scripts: siteJsSize + (built.html.includes(formsJs) ? formsJsSize : 0),
        extra: null,
      })
  }

  // (cr-11, standards 13h) A reading page does without the forms' rules, a form without the home's.
  const all: Page[] = [...pages, ...statePages]
  const css = { ...served, reading: whole, form: whole }
  const formPage = (page: Page) => page.html.includes(formsJs)
  const script = (name: 'site.js' | 'forms.js' | 'fields.js') => minifyScript(readScript(name))
  const readingScripts = [seen, script('site.js')]
  for (const [group, own, scripts] of [
    ['reading', all.filter((p) => !formPage(p)), readingScripts],
    ['form', all.filter(formPage), [...readingScripts, script('forms.js'), script('fields.js')]],
  ] as const) {
    const used = classesIn([...own.map((p) => p.html), ...testPages.values()], scripts)
    css[group] = pruneStylesheet(
      whole,
      (name) => used.has(name) || (group === 'form' && ANSWER_ONLY.has(name)),
    )
    for (const page of own) page.html = page.html.replace(whole, () => css[group])
  }
  for (const [lang, html] of testPages)
    shell[lang] = brotliSize(html.replace(whole, () => css.reading))

  const weights: PageWeight[] = []
  for (const page of pages) {
    const html = out.writePage(`${page.path}index.html`, page.html)
    weights.push({
      path: page.path,
      lang: page.lang,
      type: page.type,
      html,
      scripts: page.scripts,
      fonts: fontBytes[page.lang],
      firstLoad: page.extra === null ? null : html + page.scripts + page.extra,
    })
  }

  // (cr-11-T122) The page of `path` in state `code`; of these only the homes are weighed, the pages
  // nearest their budget.
  const stateWeights: PageWeight[] = []
  for (const page of statePages) {
    out.write(`/_state/${page.code}${page.path}index.html`, page.html, false)
    if (page.type !== 'home') continue
    const html = brotliSize(page.html)
    stateWeights.push({
      path: `/_state/${page.code}${page.path}`,
      lang: page.lang,
      type: page.type,
      html,
      scripts: page.scripts,
      fonts: fontBytes[page.lang],
      firstLoad: page.extra === null ? null : html + page.scripts + page.extra,
    })
  }

  checkFonts(all, fontFiles)

  const listed = pages.filter((p) => p.type !== 'test')
  out.write(paths.sitemap(), sitemap(config, listed))
  out.write(paths.robots(), robots(config))
  // (cr-4-T8, D25) The service worker, at the public directory's root beside robots.txt
  // (contract /sw.js): this build's id, the public pages it built, the assets prefix.
  const buildId = opts.buildId ?? buildIdOf(out.assets, pages)
  out.write(
    '/sw.js',
    serviceWorker({
      buildId,
      pages: listed.map((p) => p.path),
      // (cr-11-T118) `/` is no built page: the Worker answers it with one of the homes.
      fresh: ['/', ...LANGS.map(paths.home)],
      assets: ASSET_PREFIX,
      kill: opts.swKill === true,
    }),
  )

  const manifest: BuildManifest = {
    version: 1,
    builtAt: toInstant(now()),
    publicDir: PUBLIC,
    errorPages: Object.fromEntries(
      LANGS.map((l) => [
        l,
        {
          notFound: `${PUBLIC}${paths.site(l, '/404.html')}`,
          fault: `${PUBLIC}${paths.site(l, '/500.html')}`,
        },
      ]),
    ) as BuildManifest['errorPages'],
    // (cr-11-T118, Q18) The files the Worker answers `/` with (cr-11-T104).
    homes: Object.fromEntries(
      LANGS.map((l) => [l, `${PUBLIC}${paths.home(l)}index.html`]),
    ) as Record<Lang, string>,
    states: Object.fromEntries(LANGS.map((l) => [l, codes(l)])) as Record<Lang, StateCode[]>,
    assets: out.assets,
    csp: {
      styleHashes: [...new Set(Object.values(css))].map((c) => sha256Base64(c)),
      scriptHashes: [sha256Base64(seen)],
    },
    pages: pages.map(({ path, lang, type, alternates }) => ({
      path,
      lang,
      type,
      counterpart: alternates[COUNTERPART[lang]] ?? '',
    })),
  }
  writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  weights.push(...writeErrorPages(outDir, out, manifest, siteJsSize, fontBytes))

  const text = [
    report(weights),
    `  shell page     fa ${(shell.fa / 1000).toFixed(1)} kB, en ${(shell.en / 1000).toFixed(1)} kB`,
    stateReport(all, statePages.length, (performance.now() - started) / 1000),
  ].join('\n')
  writeFileSync(join(outDir, 'budget.json'), `${JSON.stringify({ weights, shell }, null, 2)}\n`)
  const over = [
    ...checkBudgets([...weights, ...stateWeights], opts.budgets ?? BUDGETS),
    ...checkDecor(pages, opts.decor),
  ]
  if (over.length > 0) throw new BudgetError(`over budget:\n${over.join('\n')}\n${text}`)
  return { manifest, weights, shell, css, report: text }
}

/** The state of a language's public rows as its pages get it (Q20). */
function switchesOf(lang: Lang, code: StateCode | null): SwitchesVM {
  const state = (letter: string) => (code?.includes(letter) === true ? 'off' : 'on')
  return { booking: state('b'), call: isCoreLang(lang) ? state('c') : null, abroad: state('a') }
}

/** (cr-11-T122) The files of every state, printed at each build. Past either limit the plan's own
 *  way out is due (architecture 3.11): the Worker fills marked places in one page instead. */
export const STATE_LIMITS = { pages: 750, seconds: 120 }
export function stateReport(all: readonly { html: string }[], states: number, seconds: number) {
  const bytes = all.reduce((n, p) => n + Buffer.byteLength(p.html), 0)
  const past = all.length > STATE_LIMITS.pages || seconds > STATE_LIMITS.seconds
  return (
    `  built pages    ${String(all.length)} files, ${String(states)} of them for services switched off, ` +
    `${(bytes / 1e6).toFixed(1)} MB of HTML, ${seconds.toFixed(1)} s` +
    (past
      ? `\n  OVER THE LIMIT of ${String(STATE_LIMITS.pages)} files or ${String(STATE_LIMITS.seconds)} s: tell the tech lead`
      : '')
  )
}

export class FontCheckError extends Error {}

/** (cr-11-T6; architecture 3.7) What a page draws in the system font on purpose: Vazirmatn's
 *  non-Latin file has no Latin letters or digits and only some of ASCII, so a Latin name on a
 *  Persian page is the system's, the masked part of an email (m•••@) with it. A character outside
 *  this must be in the page's own fonts. */
const SYSTEM_DRAWN: Partial<Record<Lang, RegExp>> = {
  fa: /["-'*,;<>-@\\^-`{-~0-9\p{Script=Latin}©·…•]/u,
}

/** BA-12, DS-8 (standards 13b, "Fonts"; cr-11-T6): every character a page draws is in a served font
 *  file its stylesheet assigns to that language; otherwise the build fails, naming the page and
 *  the characters. */
export function checkFonts(
  pages: readonly Pick<Page, 'path' | 'lang' | 'html'>[],
  files: ReadonlyMap<string, Buffer>,
): void {
  const problems: string[] = []
  const cmaps = new Map<Lang, Set<number>[]>()
  for (const page of pages) {
    let fonts = cmaps.get(page.lang)
    if (fonts === undefined) {
      fonts = fontsOf(page.lang).map((f) => {
        const bytes = files.get(f.name)
        if (bytes === undefined) throw new FontCheckError(`${f.name}: not a served font`)
        return woff2Cmap(bytes)
      })
      cmaps.set(page.lang, fonts)
    }
    const missing = missingGlyphs(drawnText(page.html, page.lang), fonts).filter(
      (c) => SYSTEM_DRAWN[page.lang]?.test(c) !== true,
    )
    if (missing.length > 0)
      problems.push(`${page.path}: ${missing.map((c) => `${c} (U+${hex(c)})`).join(', ')}`)
  }
  if (problems.length > 0)
    throw new FontCheckError(`characters no assigned font draws:\n  ${problems.join('\n  ')}`)
}

const hex = (c: string) => (c.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')

function el<P extends object>(component: (props: P) => ReactElement, props: P): ReactElement {
  return createElement(component, props)
}
