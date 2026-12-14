#!/usr/bin/env node
// `npm run test:perf` (T7; architecture section 8, criterion 3, M7). For the `sample` and the
// `filled` configuration: build into a scratch directory, start the real server on a scratch
// database, run Lighthouse with mobile settings three times on home, a topic and booking, and
// print the median performance score, largest contentful paint and layout shift. Also measures
// the first load of the home pages and the Arabic and Tajik booking pages (all bytes, fonts
// included). All seven pages are measured in both configurations; any page that does not answer 200
// fails the run. Fails below criterion 3, over 350 kB on a home page, or (cr-2-T11) when a request
// from an Arabic or Tajik page goes to another origin or a Tajik page loads more than 130 kB of
// font (standards 13b). Needs nothing beyond localhost: Chromium is Playwright's.
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFileSync, writeFileSync } from 'node:fs'
import { parse, stringify } from 'yaml'
import { launch } from 'chrome-launcher'
import lighthouse from 'lighthouse'
import { chromium } from 'playwright'
import { writeConfig } from '@clinic/shared/fixtures'

const pages = [
  '/',
  '/strabismus/children/',
  '/booking/',
  '/ar/',
  '/tg/',
  '/ar/booking/',
  '/tg/booking/',
]
const homes = ['/', '/en/', '/ar/', '/tg/']
const firstLoad = [...homes, '/ar/booking/', '/tg/booking/']
const isArTg = (path) => /^\/(ar|tg)\//.test(path)
const runs = 3
const limits = { score: 90, lcpMs: 2500, cls: 0.1, homeBytes: 350_000, tajikFontBytes: 130_000 }
// Standards section 10 as amended at the cr-4 test close: the Tajik home may be 215 kB at 1280 px
// (two fonts and, with consent, the Dushanbe photo); a visit through `/` adds only the root HTML.
const desktop = { homeBytes: 200_000, tajikHomeBytes: 215_000, rootHtmlBytes: 25_000 }
const failures = []
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

async function waitFor(base) {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${base}/healthz`)).ok) return
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('perf: the server did not answer /healthz')
}

/** The first load of one page at 360 px: all bytes, the font bytes, and the origins asked. */
async function firstLoadOf(base, path, { width = 360, height = 640, locale } = {}) {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width, height }, ...(locale && { locale }) })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  let bytes = 0
  let fontBytes = 0
  const fonts = new Set()
  const outside = new Set()
  const fontFiles = []
  cdp.on('Network.requestWillBeSent', (e) => {
    const url = new URL(e.request.url)
    if (!['data:', 'blob:', 'about:'].includes(url.protocol) && url.origin !== base)
      outside.add(url.origin)
  })
  cdp.on('Network.responseReceived', (e) => {
    if (e.type === 'Font') {
      fonts.add(e.requestId)
      fontFiles.push(e.response.url)
    }
  })
  cdp.on('Network.loadingFinished', (e) => {
    bytes += e.encodedDataLength
    if (fonts.has(e.requestId)) fontBytes += e.encodedDataLength
  })
  await page.goto(base + path, { waitUntil: 'networkidle' })
  const finalPath = new URL(page.url()).pathname
  await browser.close()
  return { bytes, fontBytes, outside: [...outside], finalPath, fontFiles }
}

const scratch = mkdtempSync(join(tmpdir(), 'clinic-perf-'))
const chrome = await launch({
  chromePath: chromium.executablePath(),
  chromeFlags: ['--headless=new', '--no-sandbox'],
})
try {
  // `consent` is the sample with the Dushanbe photo consent on, written to a scratch copy: the
  // shipped config/site.yaml is not changed. It runs only the 1280 px Tajik checks.
  for (const variant of ['sample', 'filled', 'consent']) {
    const outDir = join(scratch, `out-${variant}`)
    const configPath = writeConfig(scratch, variant === 'consent' ? 'sample' : variant)
    if (variant === 'consent') {
      const tree = parse(readFileSync(configPath, 'utf8'))
      tree.photos.dushanbe.consent_confirmed.value = true
      writeFileSync(configPath, stringify(tree))
    }
    const built = spawnSync('npm', ['run', 'build', '-w', 'web'], {
      env: { ...process.env, SITE_CONFIG: configPath, OUT_DIR: outDir },
      stdio: ['ignore', 'ignore', 'inherit'],
    })
    if (built.status !== 0) throw new Error(`perf: the ${variant} build failed`)
    const port = String(40_000 + Math.floor(Math.random() * 20_000))
    const base = `http://127.0.0.1:${port}`
    const server = spawn(process.execPath, ['backend/dist/main.js'], {
      env: {
        ...process.env,
        NODE_ENV: 'test',
        HOST: '127.0.0.1',
        PORT: port,
        OUT_DIR: outDir,
        DATABASE_PATH: join(scratch, `${variant}.db`),
        BACKUP_DIR: join(scratch, 'backups'),
        LOG_LEVEL: 'warn',
      },
      stdio: ['ignore', 'ignore', 'inherit'],
    })
    try {
      await waitFor(base)
      // cr-4 (D28, D29): a Tajik visit through `/` and the Tajik home at 1280 px, everything fetched.
      const wide = { width: 1280, height: 800 }
      const tgHome = await firstLoadOf(base, '/tg/', wide)
      console.log(
        `${variant} /tg/ at 1280 px ${(tgHome.bytes / 1000).toFixed(1)} kB (limit 215 kB)`,
      )
      if (tgHome.bytes > desktop.tajikHomeBytes)
        failures.push(`${variant} /tg/ at 1280 px: ${tgHome.bytes} bytes, over 215 kB`)
      const rootHtml = Number(
        (await fetch(base + '/', { headers: { 'accept-encoding': 'gzip' } })).headers.get(
          'content-length',
        ) ?? 0,
      )
      const via = await firstLoadOf(base, '/', { ...wide, locale: 'tg-TJ' })
      console.log(
        `${variant} tg-TJ visit through / at 1280 px ${(via.bytes / 1000).toFixed(1)} kB, ended on ${via.finalPath}, fonts ${via.fontFiles.length}`,
      )
      if (via.finalPath !== '/tg/')
        failures.push(`${variant} tg-TJ through /: ended on ${via.finalPath}`)
      // Depends on the frontend change that removes the Persian font preload from `/` before a redirect.
      if (via.bytes > desktop.tajikHomeBytes + desktop.rootHtmlBytes)
        failures.push(
          `${variant} tg-TJ through / at 1280 px: ${via.bytes} bytes, over 215 kB plus the root HTML (${desktop.rootHtmlBytes} bytes); fonts fetched: ${via.fontFiles.map((u) => new URL(u).pathname).join(', ')} (needs the cr-4 change that drops the font preload on / before a redirect)`,
        )
      if (rootHtml > desktop.rootHtmlBytes)
        failures.push(`${variant} /: root HTML ${rootHtml} bytes, over 25 kB`)
      if (variant === 'consent') continue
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
      server.kill('SIGTERM')
    }
  }
} finally {
  chrome.kill()
  rmSync(scratch, { recursive: true, force: true })
}
if (failures.length > 0) {
  console.error(`perf: ${failures.join('; ')}`)
  process.exit(1)
}
console.log('perf: criterion 3 met on every page in both configurations')
