// cr-11-T150: the form for patients from abroad switched off, and one language or one place alone
// (R26b; BA-159, BA-160, BA-161, MK-101). The words are marketing's (content/messages.md, "Online
// services switched off"), written out here as the criterion.
//
// The switches are one list for the whole site, so this file has a product of its own: a Worker on
// an empty local D1, never shared with another spec. It runs on the real clock: under FAKE_NOW the
// Worker's 30-second memory of the list never ages, and a built page would keep its first state.
// Every wait for a built page is therefore the product's own "within 30 seconds" (BA-148, D58).
// Every test switches everything on again.
//
// Ports: E2E_PORT+7+2n and the next (n = the parallel index), the range of cr7-support.ts; the
// marker fixture below gives this file worker processes of its own, so the two never overlap.
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import {
  expect,
  request as playwrightRequest,
  test as base,
  type APIRequestContext,
  type Page,
} from '@playwright/test'
import { stringify } from 'yaml'
import { WCAG_TAGS } from '../web/e2e/support/page-check.js'
import {
  ABROAD_CLOSED_AR,
  ABROAD_FOOTER_AR,
  CALL_THE_OFFICE_AR,
  NOT_BOOKABLE_HERE_AR,
  PREFERENCES_NAV_AR,
  SEND_WORDS_AR,
  SWITCH_NAME_AR,
} from './ar.js'
import { fact, ROOT, shippedConfig, type Tree } from './cr4-scratch.js'
import { must } from './cr2-support.js'
import {
  clientAddress,
  csrfIn,
  freeSlot,
  latinDigits,
  otpIn,
  sideways,
  tokenIn,
  uiSignIn,
  word,
} from './cr8-support.js'
import { ALL_LANGS, decoded, fixtureMobile, pre, textOf, type AllLang } from './cr11-support.js'

const PHONE = { width: 360, height: 740 }
const DESKTOP = { width: 1280, height: 900 }
const OFFICE = String(fact('office.phone'))

// ---------------------------------------------------------------- the product of this file

interface Site {
  base: string
  sql: (query: string) => Record<string, unknown>[]
  admin: APIRequestContext
}

const BIN = join(ROOT, 'node_modules', '.bin', 'wrangler')

/** A visitor's client of this file's server: own cookies and own address. */
function client(baseURL: string, headers: Record<string, string> = {}) {
  return playwrightRequest.newContext({
    baseURL,
    extraHTTPHeaders: { Origin: baseURL, 'X-Forwarded-For': clientAddress(), ...headers },
  })
}

async function signedIn(baseURL: string, user: string, pass: string) {
  const http = await client(baseURL)
  const answer = await http.post('/sign-in/', { form: { user, pass }, maxRedirects: 0 })
  expect(answer.status(), `sign-in of ${user}`).toBe(303)
  return http
}

/** One statement through the running server (Wrangler's local explorer), as cr8-support.ts does:
 *  opening the database from a second process now and then finds it locked. */
function explorer(base: string, query: string): Record<string, unknown>[] {
  const out = execFileSync(
    'curl',
    [
      ...['--silent', '--show-error', '--fail-with-body', '--max-time', '30'],
      ...['--header', 'content-type: application/json'],
      ...['--data-raw', JSON.stringify({ sql: query })],
      `${base}/cdn-cgi/explorer/api/d1/database/00000000-0000-0000-0000-000000000000/raw`,
    ],
    { encoding: 'utf8', stdio: 'pipe' },
  )
  const answer = JSON.parse(out) as {
    result: { results: { columns: string[]; rows: unknown[][] } }[]
  }
  const { columns, rows } = must(answer.result.at(-1), 'a result').results
  return rows.map((row) => Object.fromEntries(columns.map((c, i) => [c, row[i]])))
}

const test = base.extend<object, { site: Site }>({
  site: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use, info) => {
      const port = Number(process.env.E2E_PORT ?? '4120') + 7 + 2 * info.parallelIndex
      const url = `http://127.0.0.1:${String(port)}`
      const scratch = mkdtempSync(join(tmpdir(), 'clinic-e2e-abroad-'))
      const persist = join(scratch, 'd1')
      const keyFile = join(scratch, 'staff.key')
      const key = randomBytes(32).toString('base64')
      writeFileSync(keyFile, key, { mode: 0o600 })
      const env = { ...process.env, WRANGLER_SEND_METRICS: 'false' }
      const d1 = (args: string[]) =>
        execFileSync(BIN, ['d1', ...args, '--local', '--persist-to', persist], {
          cwd: ROOT,
          env,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        })
      await expect(fetch(url), `port ${String(port)} is free`).rejects.toThrow()
      d1(['migrations', 'apply', 'DB'])
      const child = spawn(
        BIN,
        [
          ...['dev', '--local', '--ip', '127.0.0.1', '--port', String(port)],
          ...['--inspector-port', String(port + 1), '--persist-to', persist],
          ...['--var', 'ENVIRONMENT:development', '--var', `STAFF_PASSWORD_KEY:${key}`],
          ...['--var', 'DEV_CLIENT_HEADER:x-forwarded-for', '--var', 'LOG_LEVEL:warn'],
          ...['--var', 'DEV_COUNTRY_HEADER:x-test-country'],
        ],
        { cwd: ROOT, env, stdio: 'ignore', detached: true },
      )
      const gone = new Promise<void>((resolve) =>
        child.once('exit', () => {
          resolve()
        }),
      )
      try {
        await expect
          .poll(
            () =>
              fetch(`${url}/healthz`)
                .then((r) => r.status)
                .catch(() => 0),
            { timeout: 120_000 },
          )
          .toBe(200)
        // An admin made the way the run guide does it (npm run staff:sql).
        const user = `abroad-admin-${String(process.pid)}`
        const out = execFileSync(
          'node',
          ['backend/worker/scripts/staff-sql.mjs', user, '--key', keyFile],
          { cwd: ROOT, encoding: 'utf8' },
        )
        const password = must(/shown only now.*\n.*\n\s+(\S.*)/.exec(out)?.[1], 'a password')
        const file = must(/--remote .*--file (\S+)/.exec(out)?.[1], 'the SQL file')
        d1(['execute', 'DB', '--file', file])
        rmSync(dirname(file), { recursive: true, force: true })
        d1([
          'execute',
          'DB',
          '--command',
          `UPDATE login SET must_change = 0, otp_expires_at = NULL WHERE sign_in = '${user}'`,
        ])
        const admin = await signedIn(url, user, password.replace(/\s/g, ''))
        await use({ base: url, sql: (query) => explorer(url, query), admin })
        await admin.dispose()
      } finally {
        if (child.exitCode === null && child.pid !== undefined) {
          process.kill(-child.pid, 'SIGTERM')
          await gone
        }
        rmSync(scratch, { recursive: true, force: true })
      }
    },
    { scope: 'worker', timeout: 300_000 },
  ],
  baseURL: async ({ site }, use) => {
    await use(site.base)
  },
})

// Each test waits for the product's 30-second refresh, some of them several times.
test.describe.configure({ timeout: 300_000 })

// ---------------------------------------------------------------- the list

async function saveList(site: Site, form: Record<string, string>) {
  const csrf = csrfIn(await (await site.admin.get('/en/staff/switches/')).text())
  const answer = await site.admin.post('/en/staff/switches/', {
    form: { csrf, ...form },
    maxRedirects: 0,
  })
  // "Everything on" with everything on already is answered 200, "nothing changed".
  const saved = form.all === 'on' ? [200, 303] : [303]
  expect(saved, `the list is saved: ${JSON.stringify(form)}`).toContain(answer.status())
}

/** `booking.public:ar=0;abroad.public:en=0`, what the confirmation of the list sends. */
const turnOff = (site: Site, change: string) => saveList(site, { change })

test.afterEach(async ({ site }) => {
  await saveList(site, { all: 'on' })
  expect(site.sql('SELECT count(*) AS n FROM site_switch WHERE is_on = 0')[0]?.n).toBe(0)
})

interface Got {
  status: number
  html: string
}

async function fetched(http: APIRequestContext, path: string): Promise<Got> {
  const answer = await http.get(path)
  return { status: answer.status(), html: await answer.text() }
}

const abroadForm = /data-form-region="abroad"/
const bookingForm = /name="slot"/

/** Waits until the public page at `path` has, or has not, the form `mark` finds. */
async function shows(http: APIRequestContext, path: string, mark: RegExp, there: boolean) {
  await expect
    .poll(async () => mark.test((await fetched(http, path)).html), {
      message: `${path} ${there ? 'shows' : 'has no'} form`,
      // "within 30 seconds on every other public page" (D58), and the request that reads it.
      timeout: 45_000,
      intervals: [500, 1_000, 2_000],
    })
    .toBe(there)
}

const main = (html: string) =>
  textOf(/<main[\s\S]*<\/main>/.exec(html)?.[0] ?? html).replace(/[ \t\n]+/g, ' ')
const whole = (html: string) => textOf(html).replace(/[ \t\n]+/g, ' ')
/** Latin digits, nothing between them: a number however the page groups it. */
const digits = (s: string) => latinDigits(s).replace(/[^\d+]/g, '')

// ---------------------------------------------------------------- marketing's words (table C)

const CLOSED: Record<AllLang, { heading: string; text: string; refused: string }> = {
  fa: {
    heading: 'تماس با مطب',
    text: 'فرم پرسش فعلاً در این صفحه نیست. لطفاً با مطب تماس بگیرید.',
    refused:
      'پرسش شما فرستاده نشد، چون فعلاً نمی‌توانید از این صفحه پرسش بفرستید. با مطب تماس بگیرید:',
  },
  en: {
    heading: 'Call the office',
    text: 'The question form is not on this page at the moment. Please call the office.',
    refused:
      'Your question was not sent, because you cannot send one from this page at the moment. Call the office:',
  },
  ar: ABROAD_CLOSED_AR,
  tg: {
    heading: 'Ба кабинет занг занед',
    text: 'Ҳоло дар ин саҳифа формаи савол нест. Лутфан ба кабинет занг занед.',
    refused:
      'Саволи шумо фиристода нашуд, зеро ҳоло аз ин саҳифа савол фиристодан мумкин нест. Ба кабинет занг занед:',
  },
}

/** The footer's link for visitors outside Iran while the form is off (BA-161, MK-101). */
const FOOTER: Record<AllLang, string> = {
  fa: 'راهنمای بیماران خارج از ایران',
  en: 'Patients from abroad',
  ar: ABROAD_FOOTER_AR,
  tg: 'Беморони берун аз Эрон',
}

/** The Dushanbe section's line in place of its button; Persian has none. */
const DUSHANBE: Partial<Record<AllLang, string>> = {
  en: 'Call the office:',
  ar: CALL_THE_OFFICE_AR,
  tg: 'Ба кабинет занг занед:',
}

const SEND_WORDS =
  'send (the office |us )?(your |a )?(question\\b|details)|with the form|' +
  `${SEND_WORDS_AR}|` +
  'Саволи худро|савол фиристед|маълумот фиристед|' +
  'پرسش (خود|تان)|سؤال (خود|تان)|پرسش بفرستید|با فرم'
/** "A question or details can be sent", in any of the four languages. */
const invites = (text: string) =>
  new RegExp(SEND_WORDS, 'i').exec(text.replace(CLOSED_ALL, ''))?.[0]
const CLOSED_ALL = new RegExp(
  Object.values(CLOSED)
    .flatMap((c) => [c.text, c.refused])
    .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|'),
  'g',
)

const FORM_LINK = /href="[^"]*(\/abroad\/request\/|\/abroad\/#h-form|#h-form)[^"]*"/

/** Every public page of one language: the sitemap's, and the pages it leaves out. */
async function pagesOf(http: APIRequestContext, lang: AllLang): Promise<string[]> {
  const map = await (await http.get('/sitemap.xml')).text()
  const listed = [...map.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((m) => new URL(m[1] ?? '').pathname)
    // "/" answers in the language of the visitor's country: /fa/ is the Persian home's own.
    .filter((path) => path !== '/')
    .filter((path) => (/^\/(en|ar|tg)\//.exec(path)?.[1] ?? 'fa') === lang)
  expect(listed.length, `the sitemap's ${lang} pages`).toBeGreaterThan(5)
  const rest = [lang === 'fa' ? '/fa/' : '/', '/booking/', '/check/', '/abroad/', '/no-such-page/']
  if (lang === 'fa' || lang === 'en') rest.push('/request/')
  return [...new Set([...listed, ...rest.map((p) => (p === '/fa/' ? p : `${pre(lang)}${p}`))])]
}

// ---------------------------------------------------------------- forms

interface Posted {
  status: number
  html: string
  location: string
}

async function post(
  http: APIRequestContext,
  path: string,
  form: Record<string, string>,
): Promise<Posted> {
  const answer = await http.post(path, { form, maxRedirects: 0 })
  return {
    status: answer.status(),
    html: await answer.text(),
    location: answer.headers().location ?? '',
  }
}

const question = (last: string, token: string) => ({
  form_token: token,
  first: 'Sample',
  last,
  country: 'DE',
  reason: 'orbit',
  via: 'call',
  tel_country: 'OM',
  tel_cc: '968',
  tel_was: 'IR',
  tel: '9000 0031',
  consent: 'on',
})

/** The abroad form of one language, sent as a browser without script sends it. */
async function ask(site: Site, lang: AllLang, last = `Ask${word()}`, token = '') {
  const http = await client(site.base)
  const sent = await post(http, `${pre(lang)}/abroad/request/`, question(last, token))
  await http.dispose()
  return { ...sent, last }
}

const requestsOf = (site: Site, last: string) =>
  Number(site.sql(`SELECT count(*) AS n FROM request WHERE name LIKE '%${last}%'`)[0]?.n)

// ================================================================ BA-159, MK-101, BA-161

for (const lang of ALL_LANGS) {
  test(`BA-159, MK-101, BA-161 (${lang} off alone): the page keeps its information and gives the number and Tehran hours; no page of the language invites a question; the other three languages take one; a direct POST stores nothing and keeps the entries`, async ({
    site,
  }) => {
    const http = await client(site.base)
    const path = `${pre(lang)}/abroad/`
    const before = await fetched(http, path)
    expect(before.html, 'on: the form is there').toMatch(abroadForm)
    expect(whole(before.html), 'on: no number of WhatsApp is configured').not.toContain('WhatsApp')
    const head = (html: string) => [
      /<title>([^<]*)<\/title>/.exec(html)?.[1],
      /<meta name="description" content="([^"]*)"/.exec(html)?.[1],
      textOf(/<h1[^>]*>[\s\S]*?<\/h1>/.exec(html)?.[0] ?? '').trim(),
    ]

    await turnOff(site, `abroad.public:${lang}=0`)
    await shows(http, path, abroadForm, false)

    const off = await fetched(http, path)
    expect(off.status).toBe(200)
    expect(head(off.html), 'title, description and heading do not change').toEqual(
      head(before.html),
    )
    const words = main(off.html)
    expect(words).toContain(CLOSED[lang].heading)
    expect(words).toContain(CLOSED[lang].text)
    expect(digits(words), 'the number in international form').toContain(OFFICE)
    expect(words, 'the hours are Tehran time').toMatch(/تهران|Tehran|طهران|Теҳрон/)
    expect(off.html, 'nothing to fill in or send').not.toMatch(
      /<(input|select|textarea)\b(?![^>]*type="(hidden|checkbox|radio)")[^>]*name="(first|last|tel|country|note)"/,
    )
    expect(off.html).not.toMatch(/name="consent"|data-sending|wa\.me/)
    const dushanbe = DUSHANBE[lang]
    if (dushanbe !== undefined) {
      expect(words.split(dushanbe).length, 'the Dushanbe section says to call').toBeGreaterThan(1)
    }
    if (lang === 'tg') expect(main((await fetched(http, '/tg/')).html)).toContain(DUSHANBE.tg ?? '')

    // Every page of the language (MK-101): no link to the form, no invitation to send.
    const wrong: string[] = []
    for (const page of await pagesOf(http, lang)) {
      const got = await fetched(http, page)
      const link = FORM_LINK.exec(got.html)?.[0]
      if (link !== undefined && !(page === path && link.includes('#h-form')))
        wrong.push(`${page}: links to the form (${link})`)
      const said = invites(whole(got.html))
      if (said !== undefined) wrong.push(`${page}: says "${said}"`)
      const footer = /<footer[\s\S]*<\/footer>/.exec(got.html)?.[0] ?? ''
      const abroad = new RegExp(`<a[^>]*href="${pre(lang)}/abroad/"[^>]*>([\\s\\S]*?)</a>`, 'g')
      const named = [...footer.matchAll(abroad)].map((m) => textOf(m[1] ?? '').trim())
      // The error pages have no footer line about patients abroad (BA-161).
      if (got.status === 200 && !named.some((n) => n.includes(FOOTER[lang])))
        wrong.push(`${page}: the footer does not name the page for patients from abroad`)
    }
    expect(wrong).toEqual([])

    // The other three languages show the form and take a question.
    for (const other of ALL_LANGS.filter((l) => l !== lang)) {
      expect((await fetched(http, `${pre(other)}/abroad/`)).html, other).toMatch(abroadForm)
      const sent = await ask(site, other)
      expect(sent.status, `${other} takes a question`).toBe(303)
      expect(requestsOf(site, sent.last)).toBe(1)
    }

    // Sent to its address with the form off: refused, nothing stored, the entries kept.
    const refused = await ask(site, lang, `Ref${word()}`)
    expect(refused.status).toBe(409)
    expect(whole(refused.html)).toContain(CLOSED[lang].refused)
    expect(decoded(refused.html)).toContain(`value="${refused.last}"`)
    expect(refused.html, 'no send button').not.toMatch(/data-sending|<button[^>]*btn--wide/)
    expect(requestsOf(site, refused.last)).toBe(0)

    await saveList(site, { all: 'on' })
    await shows(http, path, abroadForm, true)
    expect((await ask(site, lang)).status, 'on again').toBe(303)
    await http.dispose()
  })
}

test('BA-159 (R25): a question accepted before the form went off and sent again returns its reference; with call requests off the form is accepted in all four languages', async ({
  site,
}) => {
  const http = await client(site.base)
  await shows(http, '/en/abroad/', abroadForm, true)
  // The built form's token is written by the browser (forms.js).
  const token = randomBytes(16).toString('base64url')
  const first = await ask(site, 'en', `Twice${word()}`, token)
  expect(first.status).toBe(303)
  await turnOff(site, 'abroad.public:en=0')
  const again = await ask(site, 'en', first.last, token)
  expect([again.status, again.location]).toEqual([303, first.location])
  expect(requestsOf(site, first.last)).toBe(1)

  await saveList(site, { all: 'on' })
  await turnOff(site, 'call.public:fa=0,en=0')
  await shows(http, '/en/abroad/', abroadForm, true)
  for (const lang of ALL_LANGS) {
    await shows(http, `${pre(lang)}/abroad/`, abroadForm, true)
    const sent = await ask(site, lang)
    expect(sent.status, `${lang}, call requests off`).toBe(303)
    expect(requestsOf(site, sent.last)).toBe(1)
  }
  await http.dispose()
})

async function fillQuestion(page: Page, last: string) {
  const form = page.locator('[data-form-region="abroad"]')
  await form.locator('input[name="first"]').fill('Sample')
  await form.locator('input[name="last"]').fill(last)
  await form.locator('select[name="country"]').selectOption('DE')
  await form.locator('input[name="reason"][value="orbit"]').check()
  const call = form.locator('input[name="via"][value="call"]')
  if (await call.count()) await call.check()
  await form.locator('input[name="tel"]').fill('9000 0031')
  await form.locator('select[name="tel_country"]').selectOption('OM')
  await form.locator('input[name="consent"]').check()
}

const sendButton = (page: Page) => page.locator('[data-form-region="abroad"] button[type="submit"]')

for (const [view, lang] of [
  [PHONE, 'ar'],
  [DESKTOP, 'en'],
] as const) {
  test(`BA-159 (${lang}, ${String(view.width)} px): a form opened before the change and sent after it stores nothing, shows the warning and keeps the entries; the closed page fits and passes axe`, async ({
    page,
    site,
  }) => {
    await page.setViewportSize(view)
    await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
    const http = await client(site.base)
    await shows(http, `${pre(lang)}/abroad/`, abroadForm, true)
    await page.goto(`${pre(lang)}/abroad/`)
    const last = `Held${word()}`
    await fillQuestion(page, last)

    await turnOff(site, `abroad.public:${lang}=0`)
    await sendButton(page).click()
    const warning = page.getByRole('alert')
    await expect(warning).toContainText(CLOSED[lang].refused)
    await expect(warning.getByRole('link')).toHaveAttribute('href', `tel:${OFFICE}`)
    await expect(page.locator('input[name="last"]')).toHaveValue(last)
    await expect(page.locator('input[name="tel"]')).toHaveValue(/9000\s?0031/)
    await expect(sendButton(page)).toHaveCount(0)
    expect(requestsOf(site, last)).toBe(0)

    await shows(http, `${pre(lang)}/abroad/`, abroadForm, false)
    // A browser that has not kept the page (no service worker of the earlier visit).
    const fresh = await page.context().browser()?.newContext({
      baseURL: site.base,
      viewport: view,
      serviceWorkers: 'block',
    })
    const opened = await must(fresh, 'a browser').newPage()
    await opened.goto(`${pre(lang)}/abroad/`)
    const content = opened.getByRole('main')
    await expect(content.getByRole('heading', { name: CLOSED[lang].heading })).toBeVisible()
    await expect(content.getByRole('status')).toContainText(CLOSED[lang].text)
    await expect(content.getByRole('textbox')).toHaveCount(0)
    await expect(content.getByRole('combobox')).toHaveCount(0)
    await expect(content.locator(`a[href="tel:${OFFICE}"]`).first()).toBeVisible()
    expect(await sideways(opened)).toBe(0)
    const axe = await new AxeBuilder({ page: opened }).withTags(WCAG_TAGS).analyze()
    expect(axe.violations.map((v) => v.id)).toEqual([])
    await fresh?.close()
    await http.dispose()
  })
}

test('BA-159, MK-101: a page the phone kept shows the old form once at most, what it sends is refused, and opened again it is right', async ({
  page,
  site,
}) => {
  await page.setViewportSize(PHONE)
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
  const http = await client(site.base)
  await shows(http, '/ar/abroad/', abroadForm, true)
  await page.goto('/ar/abroad/')
  // The service worker has the page: it answers the next opening from its copy.
  await page.waitForFunction(async () => {
    await navigator.serviceWorker.ready
    return (await caches.match(location.origin + location.pathname)) !== undefined
  })

  await turnOff(site, 'abroad.public:ar=0')
  await shows(http, '/ar/abroad/', abroadForm, false)

  await page.reload()
  const form = page.locator('[data-form-region="abroad"]')
  const kept = (await sendButton(page).count()) > 0
  if (kept) {
    const last = `Kept${word()}`
    await fillQuestion(page, last)
    await sendButton(page).click()
    await expect(page.getByRole('alert')).toContainText(CLOSED.ar.refused)
    await expect(page.locator('input[name="last"]')).toHaveValue(last)
    expect(requestsOf(site, last)).toBe(0)
  }
  await page.goto('/ar/abroad/')
  await expect(form).toHaveCount(0)
  await expect(page.getByRole('main')).toContainText(CLOSED.ar.text)
  await http.dispose()
})

// (BA-159, MK-101) "With a WhatsApp number in a test configuration its link still shows." The
// pages of each state are built files, so the test configuration is built and its files read.
test('BA-159, MK-101: with a WhatsApp number in a test configuration the closed page of each language keeps its link; no key of the configuration turns the form off', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'clinic-e2e-wa-'))
  try {
    const tree = shippedConfig()
    const number = `https://wa.me/${OFFICE.replace('+', '')}`
    const links = tree.links as { whatsapp: Tree }
    links.whatsapp.value = number
    links.whatsapp.confirmed = true
    const abroad = tree.abroad as { ways: Tree; form_on?: Tree }
    abroad.ways.value = [...new Set([...(abroad.ways.value as string[]), 'whatsapp'])]
    // (BA-159) The old key, while the file still has it, decides nothing.
    if (abroad.form_on) abroad.form_on.value = false
    const config = join(scratch, 'site.yaml')
    writeFileSync(config, stringify(tree))
    const out = join(scratch, 'out')
    execFileSync('node', ['web/dist/build/cli.js'], {
      cwd: ROOT,
      env: { ...process.env, SITE_CONFIG: config, OUT_DIR: out },
      stdio: 'pipe',
    })
    for (const lang of ALL_LANGS) {
      const at = join(lang === 'fa' ? '' : lang, 'abroad', 'index.html')
      const on = readFileSync(join(out, 'public', at), 'utf8')
      expect(on, `${lang}: the form, whatever the old key says`).toMatch(abroadForm)
      const off = readFileSync(join(out, 'public', '_state', 'a', at), 'utf8')
      expect(off, `${lang}: closed`).not.toMatch(abroadForm)
      expect(main(off)).toContain(CLOSED[lang].text)
      expect(off, `${lang}: the WhatsApp link`).toContain(`href="${number}"`)
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
})

// ================================================================ BA-160

const NOT_HERE: Record<AllLang, string> = {
  fa: 'فعلاً از اینجا نمی‌توانید آنلاین نوبت بگیرید.',
  en: 'You cannot book online here at the moment.',
  ar: NOT_BOOKABLE_HERE_AR,
  tg: 'Ҳоло аз ин ҷо онлайн сабт шудан мумкин нест.',
}

const visit = (page: string, token = tokenIn(page)) => ({
  form_token: token,
  slot: freeSlot(page),
  first: 'Sample',
  last: `Visit${word()}`,
  tel: fixtureMobile(),
  child: 'no',
  reason: 'orbit',
  consent: 'on',
})

const bookings = (site: Site, last: string) =>
  site.sql(`SELECT source, lang AS language FROM booking WHERE last_name = '${last}'`)

/** No link of the message leads to a language or place that is still on. */
const elsewhere = (content: string) => /href="(\/(fa|en|ar|tg))?\/portal\/book\//.test(content)

test('BA-160: public booking off in Arabic only: the Arabic page says so and names no other place; after the switch to Persian the same browser books; a direct POST to Arabic is refused and the same data from English is accepted', async ({
  page,
  site,
}) => {
  await page.setViewportSize(DESKTOP)
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
  const http = await client(site.base)
  await shows(http, '/ar/booking/', bookingForm, true)
  const open = (await fetched(http, '/ar/booking/')).html
  await turnOff(site, 'booking.public:ar=0')
  await shows(http, '/ar/booking/', bookingForm, false)

  await page.goto('/ar/booking/')
  const content = page.getByRole('main')
  await expect(content).toContainText(NOT_HERE.ar)
  await expect(content.locator('input[name="slot"]')).toHaveCount(0)
  const inside = await content.innerHTML()
  expect(inside, 'no link to another language').not.toMatch(/href="\/(en|fa|tg)\//)
  expect(elsewhere(inside)).toBe(false)

  const data = visit(open)
  const refused = await post(http, '/ar/booking/', data)
  expect(refused.status).toBe(409)
  expect(bookings(site, data.last)).toHaveLength(0)
  expect(decoded(refused.html)).toContain(`value="${data.last}"`)
  const accepted = await post(http, '/en/booking/', data)
  expect(accepted.status, 'the same data from the English form').toBe(303)
  expect(bookings(site, data.last)).toHaveLength(1)

  // The page's own language switch, then a visit in the same browser.
  const switcher = page.getByRole('navigation', { name: PREFERENCES_NAV_AR })
  await switcher.getByText(SWITCH_NAME_AR, { exact: true }).first().click()
  await switcher.getByRole('link', { name: /فارسی/ }).click()
  await expect(page).toHaveURL(`${site.base}/booking/`)
  const slot = page.locator('input[name="slot"]:not([disabled])').first()
  const label = page.locator(
    `label.slot:has(input[value="${(await slot.getAttribute('value')) ?? ''}"])`,
  )
  await label.click()
  const next = page.locator('[data-continue]')
  if (await next.isVisible()) await next.click()
  const last = `Switch${word()}`
  await page.locator('#b-first').fill('Sample')
  await page.locator('#b-last').fill(last)
  await page.locator('#b-tel').fill(fixtureMobile())
  await page.locator('input[name="child"][value="no"]').check()
  await page.locator('input[name="reason"][value="orbit"]').check()
  await page.locator('#b-consent').check()
  await page.locator('[data-form-region="booking"] button[type="submit"]').click()
  await expect(page).toHaveURL(/\/booking\/done\//)
  expect(bookings(site, last)).toHaveLength(1)
  await http.dispose()
})

test('BA-160: a visitor in Iraq with an Arabic browser who opens the English booking page books there', async ({
  site,
}) => {
  await turnOff(site, 'booking.public:ar=0')
  const http = await client(site.base, {
    'Accept-Language': 'ar-IQ,ar;q=0.9',
    'x-test-country': 'IQ',
  })
  const data = visit((await fetched(http, '/en/booking/')).html)
  expect((await post(http, '/en/booking/', data)).status).toBe(303)
  expect(bookings(site, data.last)).toEqual([expect.objectContaining({ language: 'en' })])
  await http.dispose()
})

/** A patient with a login and a password of their own, the record made on the English pages. */
async function patient(site: Site) {
  const csrf = csrfIn(await (await site.admin.get('/en/password/')).text())
  const made = await post(site.admin, '/en/staff/patients/new/', {
    csrf,
    first: 'Sample',
    last: `Portal${word()}`,
    tel: fixtureMobile(),
    consent: 'on',
    anyway: 'yes',
    login: 'new',
  })
  expect(made.status, 'the new record').toBe(200)
  const otp = otpIn(made.html)
  const http = await signedIn(site.base, otp.signIn, otp.password)
  const own = `pw-${word()}-${word()}`
  const set = await post(http, '/password/', {
    csrf: csrfIn((await fetched(http, '/password/')).html),
    new: own,
    again: own,
    agree: 'on',
  })
  expect(set.status, 'the own password').toBe(303)
  await http.dispose()
  return { number: otp.signIn, password: own }
}

/** Step 1 of the portal's booking for oneself, then the one-button offer of step 2. */
async function bookInPortal(page: Page, prefix: '' | '/en') {
  await page.goto(`${prefix}/portal/book/`)
  await page.locator('input[name="reason"][value="other"]').check()
  await page.locator('form.form button[type="submit"]').click()
  await page.locator('form.pnext button[type="submit"]').click()
  await expect(page).toHaveURL(/\/portal\/book\/done\/$/)
}

const portalVisits = (site: Site, number: string) =>
  site.sql(
    `SELECT b.lang AS language, b.source AS source FROM booking b
     JOIN issued_number n ON n.patient_id = b.patient_id WHERE n.number = '${number}'`,
  )

test('BA-160: the portal’s booking off in English only: the patient books in the portal in Persian; switched to English, sees the message and cannot send', async ({
  page,
  site,
}) => {
  await page.setViewportSize(PHONE)
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
  const who = await patient(site)
  await turnOff(site, 'booking.portal:en=0')

  await uiSignIn(page, who.number, who.password)
  await expect(page).toHaveURL(/\/portal\//)
  await bookInPortal(page, '')
  expect(portalVisits(site, who.number)).toHaveLength(1)

  // The same patient switches the portal to English on the booking page: the message, the number,
  // the hours and the way to the visit just booked, and nothing that could be sent.
  await page.goto('/portal/book/')
  await expect(page.locator('input[name="reason"]').first()).toBeVisible()
  await page.getByRole('banner').locator('summary').click()
  await page.getByRole('banner').getByRole('link', { name: 'English' }).click()
  await expect(page).toHaveURL(`${site.base}/en/portal/book/`)
  await isClosedInPortal(page, 'en', true)

  const http = await signedIn(site.base, who.number, who.password)
  const csrf = csrfIn((await fetched(http, '/password/')).html)
  const slot = freeSlot((await fetched(http, '/booking/')).html)
  const sent = await post(http, '/en/portal/book/confirm/', {
    csrf,
    who: String(
      site.sql(`SELECT patient_id AS id FROM issued_number WHERE number = '${who.number}'`)[0]?.id,
    ),
    reason: 'other',
    slot,
  })
  expect(sent.status, 'a direct confirm in English').toBe(409)
  expect(portalVisits(site, who.number)).toHaveLength(1)
  await http.dispose()
})

/** (BA-148, BA-160, MK-88; content/messages.md, "The patient page") The portal's own booking page
 *  while its booking is off in the language it is shown in. */
async function isClosedInPortal(page: Page, lang: 'fa' | 'en', booked: boolean) {
  const words = PORTAL_OFF[lang]
  const main = page.getByRole('main')
  await expect(main).toContainText(words.message)
  await expect(main.getByRole('status').locator(`a[href="tel:${OFFICE}"]`)).toBeVisible()
  await expect(main).toContainText(words.hours)
  if (booked) {
    await expect(main).toContainText(words.booked)
    await expect(main.getByRole('link', { name: words.visits, exact: true })).toBeVisible()
  } else {
    await expect(main).not.toContainText(words.booked)
    await expect(main.getByRole('link', { name: words.visits, exact: true })).toHaveCount(0)
  }
  // Nothing to choose or send, and no other language, place or call request to go to.
  await expect(main.locator('input, select, textarea')).toHaveCount(0)
  await expect(main.getByRole('button')).toHaveCount(0)
  await expect(main.locator('a[href*="/book"], a[href*="/request"]')).toHaveCount(0)
  expect(await sideways(page)).toBe(0)
}

const PORTAL_OFF = {
  fa: {
    message: 'فعلاً از اینجا نمی‌توانید آنلاین نوبت بگیرید. برای گرفتن نوبت با مطب تماس بگیرید:',
    hours: /روزها و ساعت‌های مطب: \S/,
    booked: 'نوبت‌هایی را که گرفته‌اید همچنان می‌توانید ببینید یا لغو کنید.',
    visits: 'نوبت‌ها',
  },
  en: {
    message: 'You cannot book online here at the moment. To book a visit, call the office:',
    hours: /Office hours: \S/,
    booked: 'You can still see or cancel the visits you have booked.',
    visits: 'Visits',
  },
} as const

test('BA-160, BA-148: with the portal’s booking off in both languages and no visit booked, the portal’s booking page of each language says to call, and nothing about booked visits', async ({
  page,
  site,
}) => {
  await page.setViewportSize(PHONE)
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
  const who = await patient(site)
  await turnOff(site, 'booking.portal:fa=0,en=0')

  await uiSignIn(page, who.number, who.password)
  await expect(page).toHaveURL(/\/portal\//)
  await page.goto('/portal/book/')
  await isClosedInPortal(page, 'fa', false)
  await page.goto('/en/portal/book/')
  await isClosedInPortal(page, 'en', false)
  expect(portalVisits(site, who.number)).toHaveLength(0)
})

test('BA-160: portal booking off in both languages: the signed-in patient still books on the public page; public off in all four and the portal on: the portal books', async ({
  page,
  site,
}) => {
  await page.setViewportSize(DESKTOP)
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
  const who = await patient(site)
  const http = await signedIn(site.base, who.number, who.password)

  await turnOff(site, 'booking.portal:fa=0,en=0')
  await shows(http, '/en/booking/', bookingForm, true)
  const csrf = csrfIn((await fetched(http, '/password/')).html)
  const record = String(
    site.sql(`SELECT patient_id AS id FROM issued_number WHERE number = '${who.number}'`)[0]?.id,
  )
  const slot = freeSlot((await fetched(http, '/booking/')).html)
  for (const prefix of ['', '/en']) {
    const form = { csrf, who: record, reason: 'other', slot }
    expect((await post(http, `${prefix}/portal/book/confirm/`, form)).status, prefix).toBe(409)
  }
  expect(portalVisits(site, who.number)).toHaveLength(0)
  const data = visit((await fetched(http, '/en/booking/')).html)
  expect((await post(http, '/en/booking/', data)).status, 'the public page, signed in').toBe(303)
  expect(bookings(site, data.last)).toHaveLength(1)

  await saveList(site, { all: 'on' })
  await turnOff(site, 'booking.public:fa=0,en=0,ar=0,tg=0')
  for (const lang of ALL_LANGS) {
    await shows(http, `${pre(lang)}/booking/`, bookingForm, false)
    const words = main((await fetched(http, `${pre(lang)}/booking/`)).html)
    expect(words).toContain(NOT_HERE[lang])
  }
  await uiSignIn(page, who.number, who.password, '/en')
  await expect(page).toHaveURL(/\/portal\//)
  await bookInPortal(page, '/en')
  expect(portalVisits(site, who.number).length).toBeGreaterThan(0)
  await http.dispose()
})
