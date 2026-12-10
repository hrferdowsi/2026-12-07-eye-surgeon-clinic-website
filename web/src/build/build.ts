// The static build (architecture section 3.2): validates the configuration, writes the pages,
// fingerprinted assets with Brotli and gzip copies, manifest.json and the budget report.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import {
  paths,
  toInstant,
  writeBuiltConfig,
  type BuildManifest,
  type Lang,
  type SiteConfig,
} from '@clinic/shared'
import { createElement, type ReactElement } from 'react'
import { now } from '../clock.js'
import type { PageContext } from '../components/context.js'
import { dict } from '../i18n/index.js'
import { imageEntries, type ImageEntry } from '../images/manifest.js'
import { processImages } from '../images/pipeline.js'
import { AboutPage } from '../pages/about.js'
import { HomePage } from '../pages/home.js'
import { OfficePage } from '../pages/office.js'
import { TestPage } from '../pages/test-page.js'
import { renderDocument, type ShellProps } from '../shell.js'
import { FONTS, fontFor } from '../styles/fonts.js'
import { buildStylesheet } from '../styles/stylesheet.js'
import { PublicDir, brotliSize, sha256Base64 } from './assets.js'
import {
  BUDGETS,
  BudgetError,
  checkBudgets,
  report,
  type Budgets,
  type PageWeight,
} from './budget.js'
import { loadContent } from '../content/loader.js'
import { readingPages } from './reading-pages.js'
import { writeErrorPages } from './error-pages.js'
import { writeRenderData } from './render-data.js'
import { minifyScript, readScript } from './scripts.js'
import { glyphPath } from './glyph.js'
import { favicon, PAGE_TEXT, robots, seoFor, sitemap, type PageNode } from './seo.js'

/** The committed sharing images (D9; `npm run share-images -w web` writes them). */
export const SHARE_DIR = new URL('../../assets/', import.meta.url)
export const shareFile = (lang: Lang) => new URL(`share-${lang}.png`, SHARE_DIR)
/** The letter icon as files for the browsers and apps that ask for them at the root (seo-8;
 *  standing decision 7): copies of design/icons/, served when the tab icon is the letter. */
export const ROOT_ICONS = ['favicon.ico', 'apple-touch-icon.png'] as const

/** The tab icon's letter (design-spec standing decision 7). */
const ICON_LETTER = 'ف'
function iconGlyph(): ReturnType<typeof glyphPath> {
  const require = createRequire(import.meta.url)
  const ttf = require.resolve('vazirmatn/fonts/ttf/Vazirmatn-ExtraBold.ttf')
  return glyphPath(readFileSync(ttf), ICON_LETTER)
}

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
}

export interface BuildResult {
  manifest: BuildManifest
  weights: PageWeight[]
  /** Brotli size of the shell page (the test page) per language. */
  shell: Record<Lang, number>
  css: { public: string; staff: string }
  report: string
}

const LANGS: readonly Lang[] = ['fa', 'en']
const PUBLIC = 'public'

interface Page {
  path: string
  lang: Lang
  type: string
  counterpart: string
  html: string
  /** seo-5: the front-matter date of a topic or article page; nothing else has one. */
  lastmod?: string | null
  scripts: number
  /** Bytes a first load fetches beside the HTML (home): font, hero image, theatre print. */
  extra: number | null
}

export async function buildSite(opts: BuildOptions): Promise<BuildResult> {
  const { productRoot, outDir } = opts
  const config = writeBuiltConfig(opts.configPath, outDir)
  rmSync(join(outDir, PUBLIC), { recursive: true, force: true })
  const out = new PublicDir(join(outDir, PUBLIC))

  for (const font of FONTS) out.emit(font.name, readFileSync(font.source))

  const css = {
    public: buildStylesheet('public', (n) => out.served(n)),
    staff: buildStylesheet('staff', (n) => out.served(n)),
  }
  const seen = minifyScript(readScript('seen.js'))
  const siteJs = out.emit('site.js', minifyScript(readScript('site.js')))
  const siteJsSize = brotliSize(minifyScript(readScript('site.js')))
  const formsJs = out.emit('forms.js', minifyScript(readScript('forms.js')))
  const formsJsSize = brotliSize(minifyScript(readScript('forms.js')))
  const seenSize = brotliSize(seen)

  const images = await processImages((opts.images ?? imageEntries)(config), productRoot, out.emit)
  const content = loadContent(opts.contentDir ?? join(productRoot, 'content'), config)
  const summary = (lang: Lang) =>
    content[lang].areas.map(({ id, drawing, name, line }) => ({ id, drawing, name, line }))
  writeRenderData(outDir, {
    version: 1,
    css,
    areas: { fa: summary('fa'), en: summary('en') },
    images: Object.fromEntries([...images].filter(([name]) => name.startsWith('licence'))),
  })

  const share = {} as Record<Lang, string | null>
  for (const lang of LANGS) {
    const file = shareFile(lang)
    share[lang] = existsSync(file) ? out.emit(`share-${lang}.png`, readFileSync(file)) : null
  }
  out.write(
    '/favicon.svg',
    favicon(config.identity.tab_icon, config.identity.tab_icon === 'letter' ? iconGlyph() : null),
  )
  // The plain-square fallback has no raster copy: with it, only the SVG is served and linked.
  const rootIcons = config.identity.tab_icon === 'letter'
  if (rootIcons)
    for (const name of ROOT_ICONS) out.write(`/${name}`, readFileSync(new URL(name, SHARE_DIR)))

  const pages: Page[] = []
  const shell = {} as Record<Lang, number>
  for (const lang of LANGS) {
    const ctx: PageContext = {
      config,
      lang,
      areas: content[lang].areas,
      articles: content[lang].articles,
      images,
    }
    const t = dict(lang)
    const name = config.doctor.name[lang]
    const font = fontFor(lang)
    const base: Omit<ShellProps, 'children' | 'title'> = {
      lang,
      rootIcons,
      css: css.public,
      font: out.served(font.name),
      siteScript: siteJs,
    }
    const fontBytes = readFileSync(font.source).length
    const counterpart = paths.home(lang === 'fa' ? 'en' : 'fa')
    const text = PAGE_TEXT[lang]
    const describe = (sentence: string) =>
      `${sentence} ${t.officeLabel} ${config.office.office_line[lang]}.`
    const hero = images.get('portrait')
    const seo = (
      path: string,
      other: string,
      sentence: string,
      jsonLd = false,
      extra: { page?: PageNode; ogType?: 'website' | 'article' } = {},
    ) =>
      seoFor(config, lang, path, other, {
        description: describe(sentence),
        image: share[lang],
        jsonLd,
        portrait: hero?.src ?? null,
        ...extra,
      })

    const heroBytes = hero?.files.find((f) => f.format === 'avif' && f.width === 720)?.bytes ?? 0
    const theatreBytes = images.get('theatre')?.files.find((f) => f.format === 'avif')?.bytes ?? 0
    const homeTitle = t.title(name, config.doctor.role[lang])
    pages.push({
      path: paths.home(lang),
      lang,
      type: 'home',
      counterpart,
      html: renderDocument({
        ...base,
        title: homeTitle,
        seo: seo(
          paths.home(lang),
          counterpart,
          text.homeDescription(
            name,
            config.doctor.role[lang],
            ctx.areas.map((a) => a.name).join(t.listSep),
          ),
          true,
          { page: { type: 'WebPage', name: homeTitle } },
        ),
        seen,
        ...(hero === undefined ? {} : { hero }),
        alternate: { lang: lang === 'fa' ? 'en' : 'fa', href: counterpart },
        bodyClass: 'has-bar',
        children: el(HomePage, { ctx }),
      }),
      scripts: siteJsSize + seenSize,
      extra: fontBytes + heroBytes + theatreBytes,
    })

    for (const [type, page, path] of [
      ['about', AboutPage, paths.about],
      ['office', OfficePage, paths.office],
    ] as const) {
      const other = path(lang === 'fa' ? 'en' : 'fa')
      const title =
        type === 'about' ? text.about(name, config.doctor.role[lang]) : text.office(name)
      pages.push({
        path: path(lang),
        lang,
        type,
        counterpart: other,
        html: renderDocument({
          ...base,
          title,
          seo: seo(
            path(lang),
            other,
            type === 'about' ? text.aboutDescription(name) : text.officeDescription(name),
            true,
            { page: { type: 'WebPage', name: title } },
          ),
          alternate: { lang: lang === 'fa' ? 'en' : 'fa', href: other },
          bodyClass: 'has-bar',
          children: el(page, { ctx }),
        }),
        scripts: siteJsSize,
        extra: null,
      })
    }

    const testHtml = renderDocument({
      ...base,
      title: t.testPage.heading,
      children: el(TestPage, { lang }),
    })
    shell[lang] = brotliSize(testHtml)
    if (opts.testPages === true) {
      const path = `${paths.home(lang)}_test/`
      pages.push({
        path,
        lang,
        type: 'test',
        counterpart: `${paths.home(lang === 'fa' ? 'en' : 'fa')}_test/`,
        html: testHtml,
        scripts: siteJsSize,
        extra: null,
      })
    }
    for (const built of readingPages(
      { ...ctx, content: content[lang] },
      base,
      formsJs,
      (path, other, d, extra) =>
        seo(path, other, d ?? text.articlesDescription(name), false, extra),
    ))
      pages.push({
        ...built,
        scripts: siteJsSize + (built.html.includes(formsJs) ? formsJsSize : 0),
        extra: null,
      })
  }

  const weights: PageWeight[] = []
  for (const page of pages) {
    out.write(`${page.path}index.html`, page.html)
    const html = brotliSize(page.html)
    weights.push({
      path: page.path,
      type: page.type,
      html,
      scripts: page.scripts,
      firstLoad: page.extra === null ? null : html + page.scripts + page.extra,
    })
  }

  const listed = pages.filter((p) => p.type !== 'test')
  out.write(paths.sitemap(), sitemap(config, listed))
  out.write(paths.robots(), robots(config))

  const manifest: BuildManifest = {
    version: 1,
    builtAt: toInstant(now()),
    publicDir: PUBLIC,
    errorPages: {
      fa: { notFound: `${PUBLIC}/404.html`, fault: `${PUBLIC}/500.html` },
      en: { notFound: `${PUBLIC}/en/404.html`, fault: `${PUBLIC}/en/500.html` },
    },
    assets: out.assets,
    csp: {
      styleHashes: [css.public, css.staff].map((c) => sha256Base64(c)),
      scriptHashes: [sha256Base64(seen)],
    },
    pages: pages.map(({ path, lang, type, counterpart }) => ({ path, lang, type, counterpart })),
  }
  writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  weights.push(...writeErrorPages(outDir, out, manifest, siteJsSize))

  const text = [
    report(weights),
    `  shell page     fa ${(shell.fa / 1000).toFixed(1)} kB, en ${(shell.en / 1000).toFixed(1)} kB`,
  ].join('\n')
  writeFileSync(join(outDir, 'budget.json'), `${JSON.stringify({ weights, shell }, null, 2)}\n`)
  const over = checkBudgets(weights, opts.budgets ?? BUDGETS)
  if (over.length > 0) throw new BudgetError(`over budget:\n${over.join('\n')}\n${text}`)
  return { manifest, weights, shell, css, report: text }
}

function el<P extends object>(component: (props: P) => ReactElement, props: P): ReactElement {
  return createElement(component, props)
}
