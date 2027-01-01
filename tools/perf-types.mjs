// (cr-11-T30, T135) Measures every page type of standards 13h on the Worker (wrangler dev --local, a
// scratch D1 with the portal's test records, a password and key made for this run). Three passes:
//   1. 360 px, 4x CPU, 1.6 Mbit/s and 150 ms: bytes, largest paint, layout shift;
//   2. slow 3G (400 kbit/s, 2 s), the seven pages of architecture section 8: first paint in 5 s;
//   3. layout shift with the fonts late, at 360 and 1280 px, in every language: with this
//      machine's fonts, and as on a device with none of the fonts the CSS fallbacks are sized for,
//      on a Mac, for Persian and Arabic at 360 px, with the Arabic letters at several widths.
//   4. (cr-11-T180) movement alone on every built public page and on one staff day list
//      (MOVEMENT in tools/perf-states.mjs); `measureShippedMovement` does the pages again on the
//      shipped configuration's build, whose texts wrap differently.
// The pages of the switched-off states are measured from a copy of out/public/_state/.
// Nothing beyond localhost is contacted.
/* global window, document -- the functions handed to the page run there */
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { PORTAL_EMAILS } from '@clinic/shared/fixtures'
import {
  LANGS,
  TIMES,
  countedBytes,
  deviceWidths,
  failuresOf,
  pageList,
  pageWithoutDesktopFonts,
  prefix,
  sums,
  table,
  withoutDesktopFonts,
} from './perf-budgets.mjs'
import {
  MOVEMENT,
  builtPages,
  copyStatePages,
  movementFailures,
  movementPages,
  stateRows,
} from './perf-states.mjs'
import { startWorker } from './worker-server.mjs'

const PRODUCT = fileURLToPath(new URL('../', import.meta.url))
const BASELINE = join(PRODUCT, 'tools', 'perf-main.json')
// The end-to-end suite's fixed clock: the free times, and so the booking page's size, do not
// change from day to day.
const FAKE_NOW = '2026-12-12T08:00:00+03:30'
const NETWORKS = {
  fast: { latency: 150, down: 1_600_000, up: 750_000 },
  slow3g: { latency: 2000, down: 400_000, up: 400_000 },
}
const LOCALES = { fa: 'fa-IR', en: 'en-US', ar: 'ar', tg: 'tg-TJ' }
const PHONE = { width: 360, height: 640 }
const WIDE = { width: 1280, height: 800 }
const FONT_LATE_MS = 600
/** The header the Worker reads the country from here, in place of request.cf (Q18). */
const COUNTRY_HEADER = 'x-test-country'
const OBSERVE = () => {
  const seen = { cls: 0, lcp: 0, fcp: 0 }
  window.__perf = seen
  const watch = (type, read) =>
    new PerformanceObserver((list) => list.getEntries().forEach(read)).observe({
      type,
      buffered: true,
    })
  watch('layout-shift', (e) => {
    if (!e.hadRecentInput) seen.cls += e.value
  })
  watch('largest-contentful-paint', (e) => (seen.lcp = e.startTime))
  watch('paint', (e) => {
    if (e.name === 'first-contentful-paint') seen.fcp = e.startTime
  })
}

/** A new browser context: an empty cache, no service worker. */
async function open(browser, { viewport = PHONE, session, locale = 'fa-IR', country } = {}) {
  const context = await browser.newContext({
    viewport,
    // `/` answers by the browser's languages (D56), so each page is asked for in its own.
    locale,
    serviceWorkers: 'block',
    ...(country && { extraHTTPHeaders: { [COUNTRY_HEADER]: country } }),
    ...(session && { storageState: session }),
  })
  const page = await context.newPage()
  await page.addInitScript(OBSERVE)
  return { context, page }
}

/** One load at 360 px with 4x CPU on a slowed network. */
async function loaded(browser, url, network, { session, locale, country, holds = [] } = {}) {
  const { context, page } = await open(browser, { session, locale, country })
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: network.latency,
    downloadThroughput: network.down / 8,
    uploadThroughput: network.up / 8,
  })
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  const bodies = []
  page.on('response', (response) => {
    if (response.status() >= 300 && response.status() < 400) return
    bodies.push(
      (async () => ({
        kind: response.request().resourceType(),
        bytes: countedBytes(response.headers()['content-type'], await response.body()),
      }))().catch(() => null),
    )
  })
  const answer = await page.goto(url, { waitUntil: 'load', timeout: 90_000 })
  await page.waitForLoadState('networkidle', { timeout: 90_000 })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
  const seen = await page.evaluate(() => window.__perf)
  const missing = []
  for (const hold of holds) {
    const found = await page.locator(hold.selector).count()
    if (found < hold.atLeast) missing.push(`${hold.what} (${found} of ${hold.atLeast})`)
  }
  const responses = (await Promise.all(bodies)).filter(Boolean)
  const path = new URL(page.url()).pathname
  const lang = await page.getAttribute('html', 'lang')
  await context.close()
  return {
    htmlLang: lang,
    ...sums(responses),
    lcpMs: seen.lcp,
    fcpMs: seen.fcp,
    shift: seen.cls,
    status: answer.status(),
    path,
    missing,
  }
}

/** The layout shift of one page when its fonts arrive late. */
async function lateShift(browser, url, viewport, size, { session, locale, country }) {
  const { context, page } = await open(browser, { viewport, session, locale, country })
  await page.route('**/*', async (route) => {
    const type = route.request().resourceType()
    if (type === 'font') await new Promise((r) => setTimeout(r, FONT_LATE_MS))
    if (size === null || !['document', 'stylesheet'].includes(type)) return route.continue()
    const response = await route.fetch({ maxRedirects: 0 })
    if (response.status() !== 200) return route.fulfill({ response })
    const headers = response.headers()
    // The page's policy holds the hash of its inline style, which this changes.
    delete headers['content-security-policy']
    delete headers['content-encoding']
    delete headers['content-length']
    const text = await response.text()
    const body =
      type === 'stylesheet' ? withoutDesktopFonts(text, size) : pageWithoutDesktopFonts(text, size)
    return route.fulfill({ status: 200, headers, body })
  })
  const answer = await page.goto(url, { waitUntil: 'load' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(200)
  const { cls } = await page.evaluate(() => window.__perf)
  const at = new URL(page.url()).pathname
  await context.close()
  return { cls, status: answer.status(), at }
}

/** Fills the first form of `region` in the page and sends it, in any language. */
async function sendForm(browser, base, path, region, tel) {
  const { context, page } = await open(browser)
  await page.goto(base + path)
  await page.evaluate(
    ([name, number]) => {
      const form = document.querySelector(`[data-form-region="${name}"]`).closest('form')
      const within = document.querySelector(`[data-form-region="${name}"]`)
      const set = (field, value) => {
        const el = within.querySelector(`[name="${field}"]`)
        if (el) el.value = value
      }
      // "name" is the field of `main`; "first" and "last" are cr-11's.
      set('name', 'Sample Person')
      set('first', 'Sample')
      set('last', 'Person')
      // `main`'s one phone field takes the number with its leading 0; cr-11's takes it without.
      set('tel', within.querySelector('[name="tel_cc"]') ? number : `0${number}`)
      for (const field of ['slot', 'child', 'reason']) {
        const all = [...within.querySelectorAll(`input[name="${field}"]:not(:disabled)`)]
        const one = field === 'child' ? all.find((el) => el.value === 'no') : all[0]
        if (one) one.checked = true
      }
      const consent = within.querySelector('[name="consent"]')
      if (consent) consent.checked = true
      form.requestSubmit(form.querySelector('button[type="submit"][data-sending]') ?? undefined)
    },
    [region, tel],
  )
  await page.waitForURL(/\/done\//, { timeout: 30_000 })
  const done = new URL(page.url()).pathname
  await context.close()
  return done
}

/** The confirmations: a booking in each language, a call request in Persian and English. */
async function confirmations(browser, base) {
  const pages = []
  let n = 0
  for (const [name, region, path, langs] of [
    ['booking done', 'booking', '/booking/', LANGS],
    ['request done', 'request', '/request/', ['fa', 'en']],
  ]) {
    for (const lang of langs) {
      n += 1
      try {
        const done = await sendForm(
          browser,
          base,
          prefix(lang) + path,
          region,
          `912000 00${50 + n}`.replace(' ', ''),
        )
        pages.push({
          type: 'confirmation',
          name,
          lang,
          path: done,
          key: `${name} ${lang}`,
          slow: region === 'booking',
        })
      } catch (err) {
        pages.push({ name, lang, key: `${name} ${lang}`, broken: String(err.message ?? err) })
      }
    }
  }
  return pages
}

/** Signs a test login in and returns its cookies. */
async function signIn(browser, base, user, password) {
  const { context, page } = await open(browser)
  await page.goto(`${base}/en/sign-in/`)
  const form = page.locator('form:has(input[type="password"])')
  await form.locator('input:not([type="hidden"]):not([type="password"])').first().fill(user)
  await form.locator('input[type="password"]').fill(password)
  await Promise.all([
    page.waitForURL((url) => !url.pathname.includes('sign-in'), { timeout: 30_000 }),
    form.locator('button[type="submit"]').first().click(),
  ])
  const state = await context.storageState()
  await context.close()
  return state
}

/** The Worker on a scratch database with the portal's test records. */
async function worker() {
  const password = randomBytes(18).toString('base64url')
  const key = randomBytes(32).toString('base64')
  const compiled = spawnSync(
    'npx',
    [
      ...['--no-install', 'tsc', '-p', 'backend/worker/tsconfig.json', '--noEmit', 'false'],
      ...['--outDir', 'backend/worker/dist', '--rootDir', 'backend/worker/src'],
    ],
    { cwd: PRODUCT, stdio: ['ignore', 'inherit', 'inherit'] },
  )
  if (compiled.status !== 0) throw new Error('perf: the Worker did not compile for the seed')
  const server = await startWorker({
    vars: [
      `FAKE_NOW:${FAKE_NOW}`,
      `STAFF_PASSWORD_KEY:${key}`,
      `DEV_COUNTRY_HEADER:${COUNTRY_HEADER}`,
    ],
    prepare: (persist) => {
      const seeded = spawnSync(
        process.execPath,
        ['backend/worker/scripts/seed-portal.mjs', '--persist-to', persist],
        {
          cwd: PRODUCT,
          env: { ...process.env, SEED_PASSWORD: password, STAFF_PASSWORD_KEY: key },
          stdio: ['ignore', 'ignore', 'inherit'],
        },
      )
      if (seeded.status !== 0) throw new Error('perf: the test records were not written')
    },
  })
  return { ...server, password }
}

/** Runs `job` over `items`, four at a time. */
async function inParallel(items, job, width = 4) {
  const queue = [...items]
  await Promise.all(
    Array.from({ length: width }, async () => {
      while (queue.length > 0) await job(queue.shift())
    }),
  )
}

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

/** Movement on every built public page (cr-11-T180) of the build in out/, and on the staff day
 *  list where `sessions` are given. Returns the failures. */
async function movement(browser, base, configuration, sessions, log) {
  const loads = movementPages(builtPages(join(PRODUCT, 'out', 'public')), {
    day: sessions !== null,
  }).flatMap((p) => MOVEMENT.widths.map((width) => ({ ...p, width })))
  const started = Date.now()
  await inParallel(loads, async (l) => {
    const viewport = { width: l.width, height: MOVEMENT.height }
    Object.assign(
      l,
      await lateShift(browser, base + l.path, viewport, MOVEMENT.size, {
        session: sessions?.[l.who],
        locale: LOCALES[l.lang],
      }),
    )
  })
  const failures = movementFailures(loads, configuration)
  log(
    `Movement, ${configuration} configuration, every built public page` +
      `${sessions ? ' and one staff day list' : ''}: ${loads.length} loads in ` +
      `${Math.round((Date.now() - started) / 1000)} s, largest shift ` +
      `${Math.max(...loads.map((l) => l.cls)).toFixed(3)}, ${failures.length} over ${TIMES.cls} or not measured.`,
  )
  return failures
}

/** Movement alone on the build in out/, which is of the shipped configuration: what the testers
 *  and the architect measured, and what would be deployed. Returns the failures. */
export async function measureShippedMovement(log = console.log) {
  const server = await startWorker()
  const browser = await chromium.launch()
  try {
    return await movement(browser, server.base, 'shipped', null, log)
  } finally {
    await browser.close()
    await server.stop()
  }
}

/** Measures what is in out/ now, `picks` being one built page of each state. Returns the rows,
 *  the slow-3G rows and the failures. */
export async function measureTypes(picks = [], log = console.log) {
  // Before the Worker starts: it reads the list of files then.
  const removeCopy = copyStatePages(join(PRODUCT, 'out', 'public'))
  const server = await worker()
  const browser = await chromium.launch()
  const failures = []
  try {
    const { base } = server
    const sessions = {
      patient: await signIn(browser, base, PORTAL_EMAILS.mother, server.password),
      staff: await signIn(browser, base, PORTAL_EMAILS.drFerdousi, server.password),
      admin: await signIn(browser, base, PORTAL_EMAILS.admin, server.password),
    }
    const all = [
      ...pageList(join(PRODUCT, 'out', 'public')),
      ...stateRows(picks),
      ...(await confirmations(browser, base)),
    ]
    const rows = []
    for (const p of all) {
      if (p.broken) {
        failures.push(`${p.key}: not measured, the form did not reach its page: ${p.broken}`)
        continue
      }
      const options = {
        session: sessions[p.who],
        holds: p.holds,
        locale: LOCALES[p.lang],
        country: p.country,
      }
      let m = await loaded(browser, base + p.path, NETWORKS.fast, options)
      // A redirect (to sign-in, or away from a page that does not exist) is not this page.
      if (m.status !== 200 || m.path !== p.path) {
        failures.push(`${p.key} ${p.path}: answers ${String(m.status)} at ${m.path}`)
        continue
      }
      if (m.htmlLang !== p.lang) {
        failures.push(`${p.key} ${p.path}: the page is in ${m.htmlLang}, not ${p.lang}`)
        continue
      }
      // One slow run on a busy machine does not fail a build: the median of three does.
      if (m.lcpMs > TIMES.lcpMs) {
        const more = [m.lcpMs]
        for (let i = 0; i < 2; i++)
          more.push((await loaded(browser, base + p.path, NETWORKS.fast, options)).lcpMs)
        m = { ...m, lcpMs: median(more) }
      }
      if (m.missing.length > 0) failures.push(`${p.key}: measured without ${m.missing.join(', ')}`)
      rows.push({ ...p, ...m, shiftAt: '360 px, 1.6 Mbit/s' })
    }

    const slow = []
    for (const p of all.filter((x) => x.slow && !x.broken)) {
      const m = await loaded(browser, base + p.path, NETWORKS.slow3g, {
        session: sessions[p.who],
        locale: LOCALES[p.lang],
      })
      slow.push({ key: p.key, fcpMs: m.fcpMs, lcpMs: m.lcpMs })
      if (!(m.fcpMs > 0 && m.fcpMs <= TIMES.slowFcpMs))
        failures.push(`${p.key}: first paint on slow 3G ${(m.fcpMs / 1000).toFixed(2)} s, over 5`)
    }

    const shifts = []
    for (const row of rows)
      for (const viewport of [PHONE, WIDE])
        // null: this machine's own fonts.
        for (const width of [
          { size: null, judged: true },
          ...deviceWidths(row.lang, viewport === PHONE, process.platform),
        ])
          shifts.push({ row, viewport, ...width })
    const started = Date.now()
    await inParallel(shifts, async (s) => {
      const late = await lateShift(browser, base + s.row.path, s.viewport, s.size, {
        session: sessions[s.row.who],
        locale: LOCALES[s.row.lang],
        country: s.row.country,
      })
      s.cls = late.cls
    })
    log(
      `Layout shift with late fonts: ${shifts.length} loads in ${Math.round((Date.now() - started) / 1000)} s.`,
    )
    const moved = []
    const shown = []
    for (const s of shifts) {
      const profile = s.size === null ? 'this machine' : `no desktop fonts ${s.size}%`
      const at = `${s.viewport.width} px, fonts late, ${profile}`
      if (s.cls > TIMES.cls)
        (s.judged ? moved : shown).push(`${s.row.key} at ${at}: ${s.cls.toFixed(3)}`)
      if (s.judged && s.cls > s.row.shift) Object.assign(s.row, { shift: s.cls, shiftAt: at })
    }
    if (moved.length > 0) {
      log(`Layout shift over ${TIMES.cls}, every case:`)
      for (const line of moved) log(`  ${line}`)
    }
    if (shown.length > 0) {
      log(`Also over ${TIMES.cls}, at widths of the stand-in that are not judged:`)
      for (const line of shown) log(`  ${line}`)
    }
    failures.push(...(await movement(browser, base, 'filled', sessions, log)))
    for (const row of rows) for (const why of failuresOf(row)) failures.push(`${row.key}: ${why}`)
    return { rows, slow, failures }
  } finally {
    await browser.close()
    await server.stop()
    removeCopy()
  }
}

export function printTypes({ rows, slow }, log = console.log) {
  const baseline = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : null
  log(
    'Budgets by page type: 360 px, 4x CPU, 1.6 Mbit/s with 150 ms. Each cell: now / main / limit.',
  )
  log(
    baseline
      ? `"main" is not measured in this run: it is tools/perf-main.json, ${baseline.source}.`
      : 'No tools/perf-main.json: no figures of main.',
  )
  log(table(rows, baseline))
  log('Slow 3G (400 kbit/s, 2 s): first paint (limit 5 s) and largest paint; main beside them.')
  for (const s of slow) {
    const was = baseline?.slow?.[s.key]
    log(
      `  ${s.key}: first paint ${(s.fcpMs / 1000).toFixed(2)} s (main ${was ? (was.fcpMs / 1000).toFixed(2) : '-'}), largest ${(s.lcpMs / 1000).toFixed(2)} s (main ${was ? (was.lcpMs / 1000).toFixed(2) : '-'})`,
    )
  }
}
