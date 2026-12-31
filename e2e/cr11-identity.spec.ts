// cr-11-T98: the map, the mark and the portrait on the served pages (BA-132 to BA-135, MK-69,
// MK-80, MK-82). The office page, the confirmation and its print view on the seeded Worker; the
// mark switched off on a scratch build of the public pages (cr4-scratch.ts), and on again on the
// Worker. Not here: the slip (cr-11-T124) and the email copy of the map, which this build does not
// have, and the portal's pages with the mark off, which need a second Worker build.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { MAP_LABELS_AR, MAP_NAME_AR } from './ar.js'
import { ROOT, at, doctorName, shippedConfig, startScratchSite } from './cr4-scratch.js'
import { BASE, SEEDED, SEED_PASSWORD, clientAddress, sideways, uiSignIn } from './cr8-support.js'
import { ALL_LANGS, pre, sendBooking, type AllLang } from './cr11-support.js'
import { reloadInSiteFont } from './site-font.js'

test.use({ baseURL: BASE })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

// ---------- the map (BA-134, MK-69) ----------

/** content/messages.md, "The drawn map": the text of each label, two lines joined. */
const LABELS: Record<AllLang, string[]> = {
  fa: [
    'خیابان شریعتی',
    'خیابان زیبا(کودکان میناب)',
    'به سمت ظفر',
    'به سمت میرداماد',
    'مطب، پلاک ۵۸',
    'مترو شریعتی',
  ],
  en: [
    'Shariati St',
    'Ziba St(Koodakan-e Minab)',
    'To Zafar',
    'To Mirdamad',
    'Office, No. 58',
    'Shariatimetro',
  ],
  ar: MAP_LABELS_AR,
  tg: [
    'хиёбони Шариатӣ',
    'кӯчаи Зибо(Кӯдакони Минаб)',
    'ба Зафар',
    'ба Мирдомод',
    'Кабинет,бинои 58',
    'метроиШариатӣ',
  ],
}
const NAME: Record<AllLang, string> = {
  fa: 'نقشهٔ راه مطب؛ نشانهٔ شمال رو به بالا و راست است. خیابان شریعتی از ظفر در شمال به میرداماد در جنوب می‌رود. مطب در پلاک ۵۸ خیابان زیبا (کودکان میناب) است: شرق خیابان شریعتی، ضلع جنوبی خیابان زیبا. یک ایستگاه اتوبوس در همان سمت خیابان شریعتی، کمی جنوب‌تر از خیابان زیبا است. مترو شریعتی در سمت غرب خیابان شریعتی، باز هم جنوب‌تر است.',
  en: 'Map of the way to the office; the north sign points up and to the right. Shariati St runs from Zafar in the north to Mirdamad in the south. The office is at No. 58 Ziba St (Koodakan-e Minab), east of Shariati St, on the south side of Ziba St. A bus stop is on the same side of Shariati St, a little south of Ziba St. Shariati metro is on the west side of Shariati St, further south.',
  ar: MAP_NAME_AR,
  tg: 'Харитаи роҳ ба кабинет; аломати шимол ба боло ва ба тарафи рост нигаронида шудааст. Хиёбони Шариатӣ аз Зафар дар шимол ба Мирдомод дар ҷануб меравад. Кабинет дар бинои 58, кӯчаи Зибо (Кӯдакони Минаб) аст: дар шарқи хиёбони Шариатӣ, дар тарафи ҷанубии кӯчаи Зибо. Як истгоҳи автобус дар ҳамон тарафи хиёбони Шариатӣ, каме ҷанубтар аз кӯчаи Зибо аст. Метрои Шариатӣ дар тарафи ғарбии хиёбони Шариатӣ, боз ҳам ҷанубтар аст.',
}

/** What the map draws: its labels, its sizes, the lean of the north sign and the drawing itself. */
async function theMap(page: Page, lang: AllLang) {
  await reloadInSiteFont(page)
  const svg = page.getByRole('img', { name: NAME[lang], exact: true })
  await expect(svg).toBeVisible()
  return svg.evaluate((el) => {
    const root = el as unknown as SVGSVGElement
    const scale = root.getBoundingClientRect().width / root.viewBox.baseVal.width
    const texts = [...root.querySelectorAll('text')].map((t) => {
      const r = t.getBoundingClientRect()
      return {
        text: t.textContent.trim(),
        px: parseFloat(getComputedStyle(t).fontSize) * scale,
        l: r.left,
        r: r.right,
        mid: (r.top + r.bottom) / 2,
      }
    })
    const north = root.querySelector<SVGGraphicsElement>('g[aria-hidden] > g')
    const own = north?.getScreenCTM()
    const whole = root.getScreenCTM()
    const angle = (m: DOMMatrix) => (Math.atan2(m.b, m.a) * 180) / Math.PI
    const box = root.getBoundingClientRect()
    return {
      texts,
      lean: own && whole ? angle(own) - angle(whole) : NaN,
      inside: texts.every((t) => t.l >= box.left - 1 && t.r <= box.right + 1),
      drawing: [...root.querySelectorAll('path, rect, circle')]
        .map((n) => `${n.nodeName} ${n.getAttribute('d') ?? ''} ${n.getAttribute('x') ?? ''}`)
        .join('|'),
    }
  })
}

type Drawn = Awaited<ReturnType<typeof theMap>>

function isTheUsersMap(map: Drawn, lang: AllLang, where: string) {
  expect(map.texts.map((t) => t.text).sort(), `${where}: the labels`).toEqual(
    [...LABELS[lang]].sort(),
  )
  expect(Math.round(map.lean), `${where}: the north sign`).toBe(30)
  expect(map.inside, `${where}: no label is cut`).toBe(true)
  for (const t of map.texts) expect(t.px, `${where}: «${t.text}»`).toBeGreaterThanOrEqual(11.9)
  // Never mirrored: Ziba St runs to the right of Shariati St, and the metro stands to its left.
  const x = (i: number) => {
    const t = map.texts.find((l) => l.text === LABELS[lang][i])
    return ((t?.l ?? NaN) + (t?.r ?? NaN)) / 2
  }
  expect(x(1), `${where}: Ziba St is on the right`).toBeGreaterThan(x(0))
  expect(x(5), `${where}: the metro is on the left`).toBeLessThan(x(0))
}

// The print view of the confirmation is the visit slip's (cr-11-T124, T139), which is not built.
for (const lang of ALL_LANGS) {
  test(`BA-134, MK-69, DS-165 (${lang}): one map on the office page at 320 and 1280 px and beside the confirmation's details from 768 px, and on a phone the directions link instead`, async ({
    page,
  }) => {
    const sent = await sendBooking({}, lang)
    expect(sent.status).toBe(303)
    let drawing = ''
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(`${pre(lang)}/office/`)
      const office = await theMap(page, lang)
      isTheUsersMap(office, lang, `office ${String(width)}`)
      await expect(page.getByRole('figure').filter({ has: page.locator('svg') })).not.toContainText(
        'OpenStreetMap',
      )
      drawing = office.drawing
      expect(await sideways(page)).toBe(0)
    }
    const link = page.getByRole('main').locator(`a[href="${pre(lang)}/office/"]`)
    const map = page.getByRole('img', { name: NAME[lang], exact: true })
    for (const width of [320, 360]) {
      await page.setViewportSize({ width, height: 640 })
      await page.goto(sent.location)
      await expect(link.first()).toBeVisible()
      expect((await link.first().boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
      await expect(map, `no map at ${String(width)}`).toHaveCount(0)
      expect(await sideways(page)).toBe(0)
    }
    for (const width of [768, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(sent.location)
      const done = await theMap(page, lang)
      isTheUsersMap(done, lang, `confirmation ${String(width)}`)
      expect(done.drawing, 'the same drawing').toBe(drawing)
      // Beside the details, not under them.
      const beside = await map.boundingBox()
      const details = await page.getByRole('main').getByRole('definition').first().boundingBox()
      const apart =
        (beside?.x ?? 0) >= (details?.x ?? 0) + (details?.width ?? 0) - 1 ||
        (details?.x ?? 0) >= (beside?.x ?? 0) + (beside?.width ?? 0) - 1
      expect(apart, `beside the details at ${String(width)}`).toBe(true)
      await expect(link.first()).toBeVisible()
    }
  })
}

// ---------- the mark (BA-132, MK-80) ----------

const icon = (set: 'mark' | 'letter', file: string) =>
  readFileSync(join(ROOT, 'web/assets/icons', set, file))
const ICONS = ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png']

/** The header's link to the home page, named by the doctor's name, and the drawing in it. */
const homeLink = (page: Page, lang: AllLang) =>
  page.getByRole('banner').getByRole('link', { name: new RegExp(`^${doctorName(lang)}`) })
const markIn = (page: Page, lang: AllLang) => homeLink(page, lang).locator('svg')

for (const lang of ALL_LANGS) {
  test(`BA-132, MK-80 (${lang}): the mark is in every public header, never mirrored, not announced; the ticket, the sharing image and the structured data have none`, async ({
    page,
  }) => {
    const name = doctorName(lang)
    for (const width of [320, 375, 1280]) {
      await page.setViewportSize({ width, height: 700 })
      for (const path of ['/', '/about/', '/office/', '/booking/']) {
        await page.goto(`${pre(lang)}${path}`)
        // Exactly the name: the drawing adds nothing a screen reader would say.
        const home = homeLink(page, lang)
        await expect(home, `${path} ${String(width)}`).toBeVisible()
        // On the home page the mark stands alone: the link's name is exactly his name.
        if (path === '/') await expect(home).toHaveAccessibleName(name)
        const mark = markIn(page, lang)
        await expect(mark).toHaveAttribute('aria-hidden', 'true')
        await expect(mark, `${path} ${String(width)}`).toBeVisible()
        const seen = await mark.evaluate((el) => {
          const r = el.getBoundingClientRect()
          let mirrored = false
          for (let n: Element | null = el; n; n = n.parentElement) {
            const t = getComputedStyle(n).transform
            if (t !== 'none' && new DOMMatrix(t).a < 0) mirrored = true
          }
          return { l: r.left, r: r.right, mirrored, w: window.innerWidth }
        })
        expect(seen.mirrored, `${path}: not mirrored`).toBe(false)
        expect(seen.l, `${path}: inside the screen`).toBeGreaterThanOrEqual(0)
        expect(seen.r).toBeLessThanOrEqual(seen.w)
        expect(await sideways(page), `${path} ${String(width)}`).toBe(0)
      }
    }
    const shape = await markIn(page, lang).innerHTML()
    const sent = await sendBooking({}, lang)
    await page.goto(sent.location)
    const inMain = await page.getByRole('main').innerHTML()
    expect(inMain, 'the ticket has no mark').not.toContain(shape)
    await page.goto(`${pre(lang)}/about/`)
    const heads = await page.evaluate(() => [
      ...[...document.querySelectorAll('meta[property="og:image"]')].map(
        (m) => m.getAttribute('content') ?? '',
      ),
      ...[...document.querySelectorAll('script[type="application/ld+json"]')].map(
        (s) => s.textContent,
      ),
    ])
    for (const head of heads) expect(head).not.toMatch(/favicon|apple-touch|logo|icons\//i)
  })
}

test('BA-132, MK-80: a public page and a portal page, before and after sign-in, name the mark’s three icons, and the served files are the mark’s; the portal header has no mark', async ({
  page,
  request,
}) => {
  const linked = () =>
    page
      .locator('link[rel="icon"], link[rel="apple-touch-icon"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('href') ?? '').sort())
  const expected = ICONS.map((f) => `/${f}`).sort()
  for (const path of ['/', '/en/booking/', '/sign-in/']) {
    await page.goto(path)
    expect(await linked(), path).toEqual(expected)
  }
  await uiSignIn(page, SEEDED.mother, SEED_PASSWORD)
  await expect(page).toHaveURL(/\/portal\/$/)
  expect(await linked(), 'after sign-in').toEqual(expected)
  await expect(page.getByRole('banner').locator('svg:not(.icon)')).toHaveCount(0)
  for (const file of ICONS) {
    const answer = await request.get(`/${file}`)
    expect(answer.status(), file).toBe(200)
    expect((await answer.body()).equals(icon('mark', file)), `${file} is the mark`).toBe(true)
  }
})

// ---------- the switch off (BA-133, MK-82) ----------

test('BA-133, MK-82: with identity.mark false the public pages show the name alone and the letter icons, and nothing refers to the mark', async ({
  page,
}) => {
  test.setTimeout(240_000)
  expect(at(shippedConfig(), 'identity.mark.value'), 'on by default').toBe(true)
  const site = await startScratchSite((tree) => {
    ;(at(tree, 'identity.mark') as { value: boolean }).value = false
  }, 6)
  try {
    for (const lang of ['fa', 'en'] as const) {
      const prefix = pre(lang)
      // A topic page is one of an area's; every one has the same header.
      // The frozen server has no `/`: the Persian home there is `/fa/`.
      const home = lang === 'fa' ? '/fa/' : '/en/'
      const paths = [
        home,
        ...['/about/', '/eyelids/ptosis/', '/booking/'].map((p) => `${prefix}${p}`),
      ]
      for (const width of [320, 1280]) {
        await page.setViewportSize({ width, height: 700 })
        for (const path of paths) {
          expect((await page.goto(`${site.base}${path}`))?.status(), path).toBe(200)
          await expect(page.getByRole('banner').locator('svg.mark'), path).toHaveCount(0)
          // No empty link and no gap where the mark stood alone.
          for (const link of await page.getByRole('banner').getByRole('link').all())
            await expect(link).toHaveAccessibleName(/\S/)
          if (path !== home)
            await expect(
              page.getByRole('banner').getByRole('link', { name: new RegExp(doctorName(lang)) }),
            ).toBeVisible()
          expect(await sideways(page), `${path} ${String(width)}`).toBe(0)
          expect(await page.content(), path).not.toContain('icons/mark')
        }
      }
    }
    for (const file of ICONS) {
      const served = Buffer.from(await (await fetch(`${site.base}/${file}`)).arrayBuffer())
      expect(served.equals(icon('letter', file)), `${file} is the letter`).toBe(true)
    }
  } finally {
    await site.stop()
  }
})

// ---------- the portrait (BA-135, MK-80) ----------

/** How far a served picture is from the chosen portrait: both drawn small, then compared, in a
 *  blank page, which has no content security policy to keep the files out. */
async function fromMaster(page: Page, src: string) {
  const served = await page.context().request.get(new URL(src, BASE).href)
  expect(served.status(), src).toBe(200)
  const data = (type: string, bytes: Buffer) => `data:${type};base64,${bytes.toString('base64')}`
  const blank = await page.context().newPage()
  const result = await blank.evaluate(
    async ([one, two]) => {
      const load = async (url: string) => {
        const image = new Image()
        image.src = url
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = 60
        canvas.height = 80
        const c = canvas.getContext('2d')
        if (!c) throw new Error('no canvas')
        c.drawImage(image, 0, 0, 60, 80)
        return {
          data: c.getImageData(0, 0, 60, 80).data,
          ratio: image.naturalWidth / image.naturalHeight,
        }
      }
      const [a, b] = await Promise.all([load(one ?? ''), load(two ?? '')])
      let sum = 0
      for (let i = 0; i < a.data.length; i += 4)
        for (let k = 0; k < 3; k++) sum += Math.abs((a.data[i + k] ?? 0) - (b.data[i + k] ?? 0))
      return { ratio: a.ratio, difference: sum / (60 * 80 * 3) }
    },
    [
      data(served.headers()['content-type'] ?? '', await served.body()),
      data('image/png', readFileSync(join(ROOT, 'content/photos/portrait.png'))),
    ],
  )
  await blank.close()
  return result
}

/** The Physician's image address, wherever the structured data holds it. */
function physicianImage(data: unknown): string | null {
  if (data === null || typeof data !== 'object') return null
  const node = data as Record<string, unknown>
  if (String(node['@type']).includes('Physician') && node.image !== undefined) {
    const image = node.image
    return typeof image === 'string' ? image : ((image as { url?: string }).url ?? null)
  }
  for (const child of Object.values(node)) {
    const found = physicianImage(child)
    if (found !== null) return found
  }
  return null
}

for (const lang of ALL_LANGS) {
  test(`BA-135 (${lang}): the home and about pages and the structured data show the chosen portrait, whole, at 3:4`, async ({
    page,
  }) => {
    const shown: string[] = []
    let inData: string | null = null
    for (const path of ['/', '/about/']) {
      await page.goto(`${pre(lang)}${path}`)
      const portrait = page
        .getByRole('main')
        .getByRole('img', { name: doctorName(lang) })
        .first()
      await portrait.scrollIntoViewIfNeeded()
      await expect
        .poll(() => portrait.evaluate((el) => (el as HTMLImageElement).currentSrc))
        .not.toBe('')
      shown.push(await portrait.evaluate((el) => (el as HTMLImageElement).currentSrc))
      for (const script of await page
        .locator('script[type="application/ld+json"]')
        .allTextContents())
        inData ??= physicianImage(JSON.parse(script))
    }
    expect(inData, 'the Physician data names an image').not.toBeNull()
    // The data holds the public address; the file is read from this server.
    shown.push(new URL(inData ?? '', BASE).pathname)
    for (const src of shown) {
      const seen = await fromMaster(page, new URL(src, BASE).pathname)
      expect(Math.abs(seen.ratio - 3 / 4), `${src}: 3 by 4`).toBeLessThan(0.01)
      expect(seen.difference, `${src}: the chosen portrait`).toBeLessThan(6)
    }
  })
}

test('BA-135, BA-156: no page of the sitemap shows a retired photograph, and their old addresses answer 404', async ({
  request,
}) => {
  test.setTimeout(180_000)
  const map = await (await request.get('/sitemap.xml')).text()
  const paths = [...map.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1] ?? '').pathname)
  expect(paths.length).toBeGreaterThan(20)
  const images = new Set<string>()
  for (const path of paths) {
    const html = await (await request.get(path)).text()
    for (const m of html.matchAll(/[\w./-]+\.(?:jpe?g|png|webp|avif)/g)) images.add(m[0])
  }
  expect(images.size).toBeGreaterThan(0)
  expect([...images].filter((i) => /doctor-panel|building-front|almond/.test(i))).toEqual([])
  for (const old of ['doctor-panel-492', 'building-front-600', 'building-front-900'])
    for (const end of ['jpg', 'webp'])
      expect((await request.get(`/assets/${old}.${end}`)).status(), old).toBe(404)
})
