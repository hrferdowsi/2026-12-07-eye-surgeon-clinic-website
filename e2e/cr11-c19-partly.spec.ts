// cr-11-T181: three criteria the suite proved only in part (build/cr-11/sit-11-regression.md,
// section 6): MK-79 on every public page, BA-94 on the staff lists, BA-103 on the password page
// for all four roles.
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  Actor,
  BASE,
  DESKTOP_VIEW,
  PHONE_VIEW,
  assistant,
  latinDigits,
  newPatient,
  newStaffOtp,
  uiSignIn,
  SEEDED,
  SEED_PASSWORD,
  word,
} from './cr8-support.js'
import {
  ALL_LANGS,
  decoded,
  pre,
  sendAbroad,
  sendBooking,
  sendRequest,
  stored,
} from './cr11-support.js'
import type { AllLang } from './cr11-support.js'

test.use({ baseURL: BASE, locale: 'fa' })

// ---------- MK-79 ----------

const MOORFIELDS = /moorfields|مورف[ی\u064A]لدز|мурфилдс/i

const NEGAH: Record<AllLang, string> = {
  fa: 'بیمارستان چشم‌پزشکی نگاه',
  en: 'Negah Eye Hospital',
  ar: 'مستشفى نگاه للع\u064Aون',
  tg: 'Беморхонаи чашми «Нигоҳ»',
}

/** The two universities he studied at, in the four languages' spellings. */
const UNIVERSITIES = [/Isfahan|اصفهان|إصفهان|أصفهان|Исфаҳон/, /Beheshti|بهشتی|بهشت\u064A|Беҳиштӣ/]

/** Every built page, as its address on the site and its HTML. */
function builtPages(): { path: string; html: string }[] {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const dir = join(resolve(root, process.env.OUT_DIR ?? 'out'), 'public')
  return readdirSync(dir, { recursive: true })
    .map((file) => String(file).split(sep).join('/'))
    .filter((file) => file.endsWith('.html'))
    .map((file) => ({
      path: `/${file.replace(/index\.html$/, '')}`,
      html: readFileSync(join(dir, file), 'utf8'),
    }))
}

/** The public pages the server draws for each request, which have no built file. */
const SERVED = [
  ...ALL_LANGS.flatMap((lang) => [`${pre(lang)}/booking/`, `${pre(lang)}/abroad/`]),
  ...['', '/en'].flatMap((p) => [`${p}/request/`, `${p}/check/`, `${p}/sign-in/`, `${p}/sign-up/`]),
]

/** Every object of a structured-data tree. */
function objects(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data.flatMap(objects)
  if (typeof data !== 'object' || data === null) return []
  return [data as Record<string, unknown>, ...Object.values(data).flatMap(objects)]
}

const langOf = (path: string): AllLang =>
  ALL_LANGS.find((lang) => lang !== 'fa' && path.split('/').includes(lang)) ?? 'fa'

test('MK-79: no public page names Moorfields in a title, a description or the structured data; the Physician has Negah as its only hospital and at most the two universities', async () => {
  const guest = await Actor.make()
  const served = []
  for (const path of SERVED) {
    const answer = await guest.get(path)
    expect(answer.status(), path).toBe(200)
    served.push({ path, html: await answer.text() })
  }
  const built = builtPages()
  // The built files are every page the sitemap lists.
  const sitemap = await (await guest.get('/sitemap.xml')).text()
  const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (m) => new URL(m[1] ?? '').pathname,
  )
  expect(listed.length).toBeGreaterThan(50)
  const covered = new Set([...built, ...served].map((p) => p.path))
  expect(
    listed.filter((path) => !covered.has(path)),
    'pages of the sitemap not read',
  ).toEqual([])
  await guest.close()

  const physicians = new Set<string>()
  const wrong: string[] = []
  for (const { path, html } of [...built, ...served]) {
    const titles = [...html.matchAll(/<title\b[^>]*>([\s\S]*?)<\/title>/g)].map((m) => m[1] ?? '')
    // Every meta value: the description, and what a shared link shows.
    const metas = [...html.matchAll(/<meta\b[^>]*\bcontent="([^"]*)"/g)].map((m) => m[1] ?? '')
    const data = [
      ...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g),
    ].map((m) => JSON.parse(m[1] ?? '') as unknown)
    expect(titles.length, `${path}: a title`).toBeGreaterThan(0)
    const said = decoded([...titles, ...metas, JSON.stringify(data)].join('\n'))
    if (MOORFIELDS.test(said)) wrong.push(`${path}: names Moorfields`)
    for (const node of objects(data)) {
      const isPhysician = [node['@type']].flat().includes('Physician')
      if (isPhysician) physicians.add(path)
      const hospital = { '@type': 'Hospital', name: NEGAH[langOf(path)] }
      if (
        (isPhysician || 'hospitalAffiliation' in node) &&
        JSON.stringify(node.hospitalAffiliation) !== JSON.stringify(hospital)
      )
        wrong.push(`${path}: hospitalAffiliation ${JSON.stringify(node.hospitalAffiliation)}`)
      const schools = [node.alumniOf ?? []].flat().map((s) => JSON.stringify(s))
      const others = schools.filter((s) => !UNIVERSITIES.some((u) => u.test(s)))
      if (others.length > 0 || schools.length > UNIVERSITIES.length)
        wrong.push(`${path}: alumniOf ${schools.join(', ')}`)
    }
  }
  expect(wrong).toEqual([])
  for (const lang of ALL_LANGS) expect([...physicians], lang).toContain(`/${lang}/`)
  // The pattern finds the name where it may stand: in the words of the about page.
  for (const lang of ALL_LANGS) {
    const about = must(
      built.find((p) => p.path === `${pre(lang)}/about/`),
      `the about page, ${lang}`,
    )
    expect(about.html, lang).toMatch(MOORFIELDS)
  }
})

// ---------- BA-94 ----------

/** The row's reference, in the words a person sees: one run of 8 digits and in no broken form. */
async function oneRunShown(row: Locator, reference: string, where: string) {
  await expect
    .poll(async () => latinDigits(await row.innerText()), { message: where })
    .toContain(reference)
  const broken = new RegExp(Array.from(reference).join('[\\s\\u00a0\\u200c\\-]*'), 'g')
  const found = [...latinDigits(await row.innerText()).matchAll(broken)].map((m) => m[0])
  expect(found.length, where).toBeGreaterThan(0)
  for (const one of found) expect(one, where).toBe(reference)
}

/** The row of the requests list that holds these words, on whichever of its pages. */
async function requestRow(page: Page, prefix: string, words: string): Promise<Locator> {
  const row = page.getByRole('main').getByRole('listitem').filter({ hasText: words })
  for (let n = 1; n <= 20; n += 1) {
    await page.goto(`${prefix}/staff/requests/${n === 1 ? '' : `page/${String(n)}/`}`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    if ((await row.count()) > 0) break
  }
  await expect(row, words).toHaveCount(1)
  return row
}

for (const [lang, prefix] of [
  ['fa', ''],
  ['en', '/en'],
] as const) {
  test(`BA-94 (${lang}): the staff day list shows a booking's reference as one run of 8 digits, at desktop and phone width`, async ({
    page,
  }) => {
    const last = `Daylist${word()}`
    const row = stored('booking', await sendBooking({ last }))
    const reference = String(row.reference)
    expect(reference).toMatch(/^\d{8}$/)
    // The day in Tehran.
    const day = new Date(Number(row.starts_at) * 1000 + 210 * 60_000).toISOString().slice(0, 10)

    await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, prefix)
    await page.waitForURL((url) => !url.pathname.endsWith('/sign-in/'))
    const visit = page.getByRole('main').getByRole('listitem').filter({ hasText: last })
    for (const [view, opener] of [
      [DESKTOP_VIEW, visit.locator('details.more > summary')],
      [PHONE_VIEW, visit.locator('summary').filter({ hasText: last })],
    ] as const) {
      await page.setViewportSize(view)
      await page.goto(`${prefix}/staff/day/${day}/`)
      await expect(visit).toHaveCount(1)
      await opener.click()
      await oneRunShown(visit, reference, `day list, ${String(view.width)} px`)
    }
  })

  test(`BA-94 (${lang}): the requests list shows the references of a call request and of a question from abroad as one run of 8 digits`, async ({
    page,
  }) => {
    const names = { call: `Callrow${word()}`, abroad: `Abroadrow${word()}` }
    const sent = {
      call: stored('request', await sendRequest({ last: names.call })),
      abroad: stored('request', await sendAbroad({ last: names.abroad })),
    }
    await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, prefix)
    await page.waitForURL((url) => !url.pathname.endsWith('/sign-in/'))
    for (const kind of ['call', 'abroad'] as const) {
      const reference = String(sent[kind].reference)
      expect(reference, kind).toMatch(/^\d{8}$/)
      await oneRunShown(await requestRow(page, prefix, names[kind]), reference, kind)
    }
  })
}

// ---------- BA-103 ----------

const ROLES = ['patient', 'assistant', 'doctor', 'admin'] as const

async function oneTimeLogin(role: (typeof ROLES)[number]) {
  if (role !== 'patient') {
    const made = await newStaffOtp(role)
    return { signIn: made.email, otp: made.password }
  }
  const desk = await assistant()
  const p = await newPatient(desk, { login: 'new' })
  await desk.close()
  return { signIn: p.number, otp: must(p.otp, 'a one-time password').password }
}

const WORDS = {
  fa: {
    says: 'دست‌کم ۸ نویسه',
    refusal: 'رمز باید دست‌کم ۸ نویسه باشد.',
    current: 'رمز فعلی',
    next: 'رمز تازه',
    again: 'تکرار رمز تازه',
  },
  en: {
    says: /at least 8 characters/i,
    refusal: 'The password must have at least 8 characters.',
    current: 'Current password',
    next: 'New password',
    again: 'New password again',
  },
} as const

for (const role of ROLES)
  for (const [lang, prefix] of [
    ['fa', ''],
    ['en', '/en'],
  ] as const) {
    test(`BA-103 (${role}, ${lang}): the own password page says "at least 8", refuses 7 characters and accepts 8, first and when changed later`, async ({
      page,
    }) => {
      const words = WORDS[lang]
      const login = await oneTimeLogin(role)
      await uiSignIn(page, login.signIn, login.otp, prefix)
      await expect(page).toHaveURL(new RegExp(`${prefix}/password/$`))

      const main = page.getByRole('main')
      const field = (label: string) => page.getByLabel(label, { exact: true })
      const choose = async (value: string) => {
        await field(words.next).fill(value)
        await field(words.again).fill(value)
        // A login made by staff for a patient asks for the agreement with the first password.
        const agree = main.getByRole('checkbox', { name: /موافقم|I agree/ })
        for (const box of await agree.all()) await box.check()
        await main.locator('form').getByRole('button').last().click()
      }
      const refusedThenAccepted = async (seven: string, eight: string, current?: string) => {
        await expect(main).toContainText(words.says)
        if (current !== undefined) await field(words.current).fill(current)
        expect(seven).toHaveLength(7)
        await choose(seven)
        await expect(field(words.next)).toHaveAttribute('aria-invalid', 'true')
        // The refusal is read with the field, after the rules.
        await expect(main.getByRole('link', { name: words.refusal })).toBeVisible()
        await expect(field(words.next)).toHaveAccessibleDescription(
          new RegExp(words.refusal.replaceAll('.', '\\.')),
        )
        await expect(page).toHaveURL(new RegExp(`${prefix}/password/$`))

        if (current !== undefined) await field(words.current).fill(current)
        expect(eight).toHaveLength(8)
        const saved = page.waitForResponse((r) => r.request().method() === 'POST')
        await choose(eight)
        expect((await saved).status(), 'eight characters are saved').toBe(303)
      }

      await refusedThenAccepted('qzkvmxt', 'qzkvmxtw')
      await page.goto(`${prefix}/password/`)
      await refusedThenAccepted('wjbnrpd', 'wjbnrpdl', 'qzkvmxtw')
    })
  }
