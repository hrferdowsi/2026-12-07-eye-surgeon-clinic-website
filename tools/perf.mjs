#!/usr/bin/env node
// `npm run test:perf` (T7; architecture section 8, criterion 3, M7). For the `sample` and the
// `filled` configuration: build into a scratch directory, start the real server on a scratch
// database, run Lighthouse with mobile settings three times on home, a topic and booking, and
// print the median performance score, largest contentful paint and layout shift. Also measures
// the first load of both home pages (all bytes, fonts included). Fails only below criterion 3 or
// over 350 kB. Needs nothing beyond localhost: Chromium is Playwright's.
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from 'chrome-launcher'
import lighthouse from 'lighthouse'
import { chromium } from 'playwright'
import { writeConfig } from '@clinic/shared/fixtures'

const pages = ['/', '/strabismus/children/', '/booking/']
const runs = 3
const limits = { score: 90, lcpMs: 2500, cls: 0.1, homeBytes: 350_000 }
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

async function homeBytes(base, path) {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 360, height: 640 } })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  let bytes = 0
  cdp.on('Network.loadingFinished', (e) => (bytes += e.encodedDataLength))
  await page.goto(base + path, { waitUntil: 'networkidle' })
  await browser.close()
  return bytes
}

const scratch = mkdtempSync(join(tmpdir(), 'clinic-perf-'))
const chrome = await launch({
  chromePath: chromium.executablePath(),
  chromeFlags: ['--headless=new', '--no-sandbox'],
})
try {
  for (const variant of ['sample', 'filled']) {
    const outDir = join(scratch, `out-${variant}`)
    const built = spawnSync('npm', ['run', 'build', '-w', 'web'], {
      env: { ...process.env, SITE_CONFIG: writeConfig(scratch, variant), OUT_DIR: outDir },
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
      for (const path of ['/', '/en/']) {
        const bytes = await homeBytes(base, path)
        console.log(`${variant} ${path} first load ${(bytes / 1000).toFixed(1)} kB`)
        if (bytes >= limits.homeBytes) failures.push(`${variant} ${path}: ${bytes} bytes`)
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
