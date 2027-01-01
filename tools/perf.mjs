#!/usr/bin/env node
// `npm run test:perf` (T7; architecture section 8, criterion 3, M7). For the `sample` and the
// `filled` configuration: build into out/, start the Worker in Wrangler's local mode on a scratch
// database (cr-11-T10, D54), run Lighthouse with mobile settings three times on home, a topic and booking, and
// print the median performance score, largest contentful paint and layout shift. Also measures
// the first load of the home pages and the Arabic and Tajik booking pages (all bytes, fonts
// included). All seven pages are measured in both configurations; any page that does not answer 200
// fails the run. Fails below criterion 3, over 350 kB on a home page, or (cr-2-T11) when a request
// from an Arabic or Tajik page goes to another origin or a Tajik page loads more than 130 kB of
// font (standards 13b). (cr-6-T5) Also the 3x phone run: the four homes at 360 by 740, device scale
// factor 3, mobile and touch, empty cache, bytes until 1.5 s after load (Tajik 215 kB, the others
// 240 kB), then after a scroll to the end (350 kB). Needs nothing beyond localhost: Chromium is Playwright's. It leaves out/ built from
// the shipped configuration.
//
// (cr-11-T30) Two parts, both run by default; CI runs them as two jobs:
//   --only=types  the budgets by page type (tools/perf-types.mjs, tools/perf-budgets.mjs), on the
//                 `filled` configuration. These are the limits that decide. (cr-11-T180) Movement
//                 is judged on the shipped configuration's build too.
//   --only=pages  everything above.
// `--baseline=<file> --label=<text>` measures the page types only and writes their figures to
// <file>, failing nothing: how tools/perf-main.json was made.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parse, stringify } from 'yaml'
import { request } from 'node:http'
import { launch } from 'chrome-launcher'
import lighthouse from 'lighthouse'
import { chromium } from 'playwright'
import { writeConfig } from '@clinic/shared/fixtures'
import { PHONE_3X } from './perf-budgets.mjs'
import { buildCost, printBuildCost } from './perf-build.mjs'
import { builtPages, judgeBuilt } from './perf-states.mjs'
import { measureShippedMovement, measureTypes, printTypes } from './perf-types.mjs'
import { startWorker } from './worker-server.mjs'

const pages = [
  '/fa/',
  '/strabismus/children/',
  '/booking/',
  '/ar/',
  '/tg/',
  '/ar/booking/',
  '/tg/booking/',
]
const homes = ['/fa/', '/en/', '/ar/', '/tg/']
const firstLoad = [...homes, '/ar/booking/', '/tg/booking/']
const isArTg = (path) => /^\/(ar|tg)\//.test(path)
const runs = 3
const limits = { score: 90, lcpMs: 2500, cls: 0.1, homeBytes: 350_000, tajikFontBytes: 130_000 }
// Standards section 10 as amended at the cr-4 test close: the Tajik home may be 215 kB at 1280 px
// (two fonts and, with consent, the Dushanbe photo), also when `/` answers with it (cr-11-T118).
const desktop = { homeBytes: 200_000, tajikHomeBytes: 215_000, rootHtmlBytes: 25_000 }
// cr-6 (D33): the same first load on a 360 px phone at 3x, at rest and after a scroll to the end.
const phone3x = {
  restBytes: PHONE_3X.home,
  tajikRestBytes: PHONE_3X.homeTg,
  scrolledBytes: 350_000,
  settleMs: 1500,
}
const failures = []
const MAIN_FIGURES = new URL('./perf-main.json', import.meta.url)
const option = (name) =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3)
const only = option('only')
const baselineFile = option('baseline')
if (only !== undefined && !['types', 'pages'].includes(only))
  throw new Error('perf: --only is "types" or "pages"')
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

/** The bytes of one answer as sent: compressed, without the headers. */
const sentBytes = (url) =>
  new Promise((resolve, reject) => {
    request(url, { headers: { 'accept-encoding': 'gzip' } }, (res) => {
      let bytes = 0
      res.on('data', (chunk) => (bytes += chunk.length))
      res.on('end', () => resolve(bytes))
    })
      .on('error', reject)
      .end()
  })

/** The Worker bundles out/, so each configuration is built there. */
function build(env) {
  for (const args of [
    ['npm', 'run', 'build', '-w', 'web'],
    [process.execPath, 'tools/assetsignore.mjs'],
  ]) {
    const built = spawnSync(args[0], args.slice(1), {
      env: { ...process.env, OUT_DIR: 'out', ...env },
      stdio: ['ignore', 'ignore', 'inherit'],
    })
    if (built.status !== 0) throw new Error('perf: a build failed')
  }
}

/** The same build as `build`, timed and profiled (tools/perf-build.mjs). Returns its seconds. */
function profiledBuild(env) {
  const profile = join(scratch, 'profile')
  const run = (args, stdio) => {
    const done = spawnSync(args[0], args.slice(1), {
      env: { ...process.env, OUT_DIR: 'out', ...env },
      stdio,
    })
    if (done.status !== 0) throw new Error('perf: a build failed')
  }
  const quiet = ['ignore', 'ignore', 'inherit']
  run(['npx', '--no-install', 'tsc', '-b', 'web/tsconfig.build.json'], quiet)
  const started = performance.now()
  run([process.execPath, '--cpu-prof', `--cpu-prof-dir=${profile}`, 'web/dist/build/cli.js'], quiet)
  const seconds = (performance.now() - started) / 1000
  run([process.execPath, 'tools/assetsignore.mjs'], quiet)
  const file = readdirSync(profile).find((name) => name.endsWith('.cpuprofile'))
  const pages = builtPages(join('out', 'public'))
  printBuildCost(buildCost(JSON.parse(readFileSync(join(profile, file), 'utf8'))), {
    pages: pages.length,
    statePages: pages.filter((p) => p.state !== null).length,
  })
  return seconds
}

/** The first load of one page at 360 px: all bytes, the font bytes, and the origins asked. */
async function firstLoadOf(base, path, { width = 360, height = 640, locale, phone = false } = {}) {
  const browser = await chromium.launch()
  // `phone`: 3x density, mobile and touch, and the bytes counted 1.5 s after `load`, then after a
  // scroll to the end, instead of at network idle. A new browser means an empty cache.
  const page = await browser.newPage({
    viewport: { width, height },
    ...(locale && { locale }),
    ...(phone && { deviceScaleFactor: 3, isMobile: true, hasTouch: true }),
  })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  let bytes = 0
  let fontBytes = 0
  const fonts = new Set()
  const outside = new Set()
  const fontFiles = []
  const imageFiles = []
  cdp.on('Network.requestWillBeSent', (e) => {
    const url = new URL(e.request.url)
    if (!['data:', 'blob:', 'about:'].includes(url.protocol) && url.origin !== base)
      outside.add(url.origin)
  })
  // Chromium sometimes ends a late lazy image with `encodedDataLength` 0 on `loadingFinished`
  // while `responseReceived` already carries its size; take the larger of the two per request.
  const received = new Map()
  cdp.on('Network.responseReceived', (e) => {
    received.set(e.requestId, e.response.encodedDataLength ?? 0)
    if (e.type === 'Image') imageFiles.push(new URL(e.response.url).pathname)
    if (e.type === 'Font') {
      fonts.add(e.requestId)
      fontFiles.push(e.response.url)
    }
  })
  cdp.on('Network.loadingFinished', (e) => {
    const size = Math.max(e.encodedDataLength, received.get(e.requestId) ?? 0)
    bytes += size
    if (fonts.has(e.requestId)) fontBytes += size
  })
  let atRest
  let rest
  if (phone) {
    await page.goto(base + path, { waitUntil: 'load' })
    await page.waitForTimeout(phone3x.settleMs)
    atRest = { bytes, images: [...imageFiles] }
    // A string, so the browser's globals are not linted as Node's.
    await page.evaluate(`(async () => {
      for (let y = 0; y < document.documentElement.scrollHeight; y += 300) {
        window.scrollTo(0, y)
        await new Promise((r) => setTimeout(r, 50))
      }
      window.scrollTo(0, document.documentElement.scrollHeight)
    })()`)
    await page.waitForTimeout(phone3x.settleMs)
    rest = { bytes, images: [...imageFiles] }
  } else {
    await page.goto(base + path, { waitUntil: 'networkidle' })
  }
  const finalPath = new URL(page.url()).pathname
  const lang = await page.getAttribute('html', 'lang')
  await browser.close()
  return {
    bytes,
    fontBytes,
    outside: [...outside],
    finalPath,
    lang,
    fontFiles,
    ...(phone && { atRest, scrolled: rest }),
  }
}

const scratch = mkdtempSync(join(tmpdir(), 'clinic-perf-'))

async function types() {
  const seconds = profiledBuild({ SITE_CONFIG: writeConfig(scratch, 'filled') })
  const main = JSON.parse(readFileSync(MAIN_FIGURES, 'utf8'))
  const built = judgeBuilt(join('out', 'public'), { before: main.beforeStates, seconds })
  const result = await measureTypes(built.picks)
  result.failures.push(...built.failures)
  printTypes(result)
  if (baselineFile) {
    const rows = Object.fromEntries(
      result.rows.map((r) => {
        const { html, scripts, fonts, images, everything, lcpMs, shift } = r
        return [r.key, { html, scripts, fonts, images, everything, lcpMs, shift }]
      }),
    )
    const slow = Object.fromEntries(
      result.slow.map(({ key, fcpMs, lcpMs }) => [key, { fcpMs, lcpMs }]),
    )
    const source = option('label') ?? 'no label given'
    const figures = { source, beforeStates: main.beforeStates, rows, slow }
    writeFileSync(baselineFile, `${JSON.stringify(figures, null, 2)}\n`)
    console.log(`perf: ${result.failures.length} things over or not measured (not failed here):`)
    for (const f of result.failures) console.log(`  ${f}`)
  } else failures.push(...result.failures)
  // (cr-11-T180) The same pages as shipped: their texts wrap otherwise than the filled ones.
  if (!baselineFile) {
    build({})
    failures.push(...(await measureShippedMovement()))
  }
}

async function pageChecks() {
  // `consent` is the sample with the Dushanbe photo consent on, written to a scratch copy: the
  // shipped config/site.yaml is not changed. It runs only the 1280 px Tajik checks.
  for (const variant of ['sample', 'filled', 'consent']) {
    const configPath = writeConfig(scratch, variant === 'consent' ? 'sample' : variant)
    if (variant === 'consent') {
      const tree = parse(readFileSync(configPath, 'utf8'))
      tree.photos.dushanbe.consent_confirmed.value = true
      writeFileSync(configPath, stringify(tree))
    }
    build({ SITE_CONFIG: configPath })
    const server = await startWorker()
    const { base } = server
    try {
      // cr-4 (D28, D29): a Tajik visit through `/` and the Tajik home at 1280 px, everything fetched.
      const wide = { width: 1280, height: 800 }
      const tgHome = await firstLoadOf(base, '/tg/', wide)
      console.log(
        `${variant} /tg/ at 1280 px ${(tgHome.bytes / 1000).toFixed(1)} kB (limit 215 kB)`,
      )
      if (tgHome.bytes > desktop.tajikHomeBytes)
        failures.push(`${variant} /tg/ at 1280 px: ${tgHome.bytes} bytes, over 215 kB`)
      const rootHtml = await sentBytes(base + '/')
      const via = await firstLoadOf(base, '/', { ...wide, locale: 'tg-TJ' })
      console.log(
        `${variant} tg-TJ visit through / at 1280 px ${(via.bytes / 1000).toFixed(1)} kB, ended on ${via.finalPath} (${via.lang}), fonts ${via.fontFiles.length}`,
      )
      if (via.finalPath !== '/' || via.lang !== 'tg')
        failures.push(`${variant} tg-TJ through /: ended on ${via.finalPath} in ${via.lang}`)
      if (via.bytes > desktop.tajikHomeBytes)
        failures.push(
          `${variant} tg-TJ through / at 1280 px: ${via.bytes} bytes, over 215 kB; fonts fetched: ${via.fontFiles.map((u) => new URL(u).pathname).join(', ')}`,
        )
      if (rootHtml > desktop.rootHtmlBytes)
        failures.push(`${variant} /: root HTML ${rootHtml} bytes, over 25 kB`)
      if (variant === 'consent') continue
      // cr-6-T5 (D33): the four homes on a 360 by 740 phone at 3x, with the Dushanbe consent on.
      for (const path of homes) {
        const r = await firstLoadOf(base, path, { height: 740, phone: true })
        const files = (list) => list.filter((f) => /portrait|dushanbe|theatre/i.test(f)).join(', ')
        const limit = path === '/tg/' ? phone3x.tajikRestBytes : phone3x.restBytes
        console.log(
          `${variant} ${path} 3x phone at rest ${(r.atRest.bytes / 1000).toFixed(1)} kB (limit ${limit / 1000} kB), after scroll ${(r.scrolled.bytes / 1000).toFixed(1)} kB (limit 350 kB); portrait, Dushanbe and theatre files: ${files(r.scrolled.images) || 'none'}`,
        )
        if (r.atRest.bytes > limit)
          failures.push(`${variant} ${path} at 3x: ${r.atRest.bytes} bytes at rest, over ${limit}`)
        if (r.scrolled.bytes > phone3x.scrolledBytes)
          failures.push(
            `${variant} ${path} at 3x: ${r.scrolled.bytes} bytes after scroll, over 350 kB`,
          )
        if (r.outside.length > 0 && isArTg(path))
          failures.push(
            `${variant} ${path} at 3x: requests to another origin: ${r.outside.join(', ')}`,
          )
      }
      for (const path of new Set([...firstLoad, ...pages])) {
        const status = (await fetch(base + path)).status
        if (status !== 200) failures.push(`${variant} ${path}: answers ${String(status)}`)
      }
      for (const path of firstLoad) {
        const { bytes, fontBytes, outside } = await firstLoadOf(base, path)
        console.log(
          `${variant} ${path} first load ${(bytes / 1000).toFixed(1)} kB, fonts ${(fontBytes / 1000).toFixed(1)} kB`,
        )
        if (homes.includes(path) && bytes >= limits.homeBytes)
          failures.push(`${variant} ${path}: ${bytes} bytes`)
        if (path.startsWith('/tg/') && fontBytes > limits.tajikFontBytes)
          failures.push(`${variant} ${path}: ${fontBytes} bytes of font (limit 130 kB)`)
        if (isArTg(path) && outside.length > 0)
          failures.push(`${variant} ${path}: requests to another origin: ${outside.join(', ')}`)
      }
      for (const path of pages) {
        const score = []
        const lcp = []
        const cls = []
        for (let i = 0; i < runs; i++) {
          const { lhr } = await lighthouse(base + path, {
            port: chrome.port,
            onlyCategories: ['performance'],
            logLevel: 'error',
          })
          score.push(Math.round((lhr.categories.performance.score ?? 0) * 100))
          lcp.push(lhr.audits['largest-contentful-paint'].numericValue)
          cls.push(lhr.audits['cumulative-layout-shift'].numericValue)
        }
        const m = { score: median(score), lcp: median(lcp), cls: median(cls) }
        console.log(
          `${variant} ${path} score ${m.score}, LCP ${(m.lcp / 1000).toFixed(2)} s, CLS ${m.cls.toFixed(3)}`,
        )
        if (m.score < limits.score || m.lcp > limits.lcpMs || m.cls > limits.cls) {
          failures.push(`${variant} ${path}: below criterion 3`)
        }
      }
    } finally {
      await server.stop()
    }
  }
}

const chrome =
  only === 'types' || baselineFile
    ? null
    : await launch({
        chromePath: chromium.executablePath(),
        chromeFlags: ['--headless=new', '--no-sandbox'],
      })
try {
  if (only !== 'pages') await types()
  if (chrome) await pageChecks()
} finally {
  chrome?.kill()
  rmSync(scratch, { recursive: true, force: true })
  // Put the shipped configuration's build back.
  build({})
}
if (failures.length > 0) {
  console.error(`perf: ${String(failures.length)} failures\n  ${failures.join('\n  ')}`)
  process.exit(1)
}
console.log(baselineFile ? 'perf: figures written, nothing judged' : 'perf: every limit met')
