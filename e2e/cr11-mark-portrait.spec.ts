// cr-11 SIT round 2: two criteria no test held by name. BA-133 with MK-82, the logo's one switch
// turned off: a site built from the shipped configuration with that value alone changed, served on
// a port of its own (cr4-scratch.ts). BA-135, the portrait: every served file is the whole frame
// of the master the user chose, 3:4, with no metadata, on the home and about pages of the four
// languages and in the Physician data.
import { readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { BASE, clientAddress } from './cr8-support.js'
import { ALL_LANGS, pre, type AllLang } from './cr11-support.js'
import { at, doctorName, ROOT, startScratchSite, type ScratchSite } from './cr4-scratch.js'
import { must } from './cr2-support.js'

test.use({ baseURL: BASE })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const home = (lang: AllLang) => (lang === 'fa' ? '/fa/' : `/${lang}/`)
const ICONS = ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png'] as const

// ---------------------------------------------------------------- BA-133, MK-82

/** A free port of the scratch sites' own (E2E_PORT+1 to +6), or +19, which only a seventh worker's
 *  private server would use: the other specs hold theirs only while they run. */
async function freeOffset(): Promise<number> {
  const base = Number(process.env.E2E_PORT ?? '4120')
  for (const offset of [19, 1, 2, 3, 4, 5, 6]) {
    const free = await new Promise<boolean>((done) => {
      const probe = createServer()
      probe.once('error', () => {
        done(false)
      })
      probe.listen(base + offset, '127.0.0.1', () => {
        probe.close(() => {
          done(true)
        })
      })
    })
    if (free) return offset
  }
  throw new Error('no free port for the scratch site')
}

test.describe('the logo switched off', () => {
  test.describe.configure({ mode: 'serial' })
  let site: ScratchSite | undefined
  test.beforeAll(async () => {
    site = await startScratchSite(
      (tree) => {
        const mark = at(tree, 'identity.mark') as { value: boolean }
        mark.value = false
      },
      await freeOffset(),
    )
  })
  test.afterAll(async () => {
    await site?.stop()
  })
  const scratch = (path: string) => `${must(site, 'the scratch site').base}${path}`

  for (const lang of ALL_LANGS) {
    test(`BA-133, MK-82 (${lang}): with the switch off no public page shows a mark, the header shows his name alone and the home header has no empty link`, async ({
      page,
    }) => {
      for (const path of [
        home(lang),
        `${pre(lang)}/about/`,
        `${pre(lang)}/orbit/`,
        `${pre(lang)}/booking/`,
      ]) {
        const answer = await page.goto(scratch(path))
        expect(answer?.status(), path).toBe(200)
        const header = page.getByRole('banner')
        await expect(header, path).toBeVisible()
        await expect(page.locator('.mark'), path).toHaveCount(0)
        const links = await header
          .locator('a')
          .evaluateAll((all) =>
            all.map((a) => ({ words: a.textContent.trim(), name: a.getAttribute('aria-label') })),
          )
        // No link of the header is empty: each has words or a name of its own.
        for (const link of links) expect(link.words || (link.name ?? ''), path).not.toBe('')
        const brand = header.getByRole('link', { name: new RegExp(doctorName(lang)) })
        if (path === home(lang)) await expect(brand, path).toHaveCount(0)
        else await expect(brand.first(), path).toContainText(doctorName(lang))
      }
    })
  }

  test('BA-133, MK-82: the three icon addresses serve the letter set, and no page or manifest names a file of the mark', async ({
    request,
  }) => {
    for (const icon of ICONS) {
      const served = await (await request.get(scratch(`/${icon}`))).body()
      const file = (set: string) => readFileSync(join(ROOT, 'web', 'assets', 'icons', set, icon))
      expect(served.equals(file('letter')), icon).toBe(true)
      expect(served.equals(file('mark')), `${icon} is not the mark`).toBe(false)
    }
    for (const lang of ALL_LANGS) {
      const html = await (await request.get(scratch(home(lang)))).text()
      expect(html, lang).not.toMatch(/icons\/mark|leaves-mark|class="mark"/)
      for (const icon of ICONS) expect(html, `${lang}: ${icon}`).toContain(`href="/${icon}"`)
      const manifest = /<link rel="manifest" href="([^"]+)"/.exec(html)?.[1]
      if (manifest !== undefined)
        expect(await (await request.get(scratch(manifest))).text()).not.toMatch(/mark/)
    }
  })
})

// ---------------------------------------------------------------- BA-135

const ALT: Record<AllLang, (name: string) => string> = {
  fa: (name) => `${name} در باغ، کنار برگ‌های سرخ پاییز`,
  en: (name) => `${name} in a garden, beside red autumn leaves`,
  ar: (name) => `${name} في حديقة، بجانب أوراق خريفية حمراء`,
  tg: (name) => `${name} дар боғ, дар назди баргҳои сурхи тирамоҳ`,
}

/** How far a served picture is from a part of the master (`crop`: the share cut from each side),
 *  as the mean difference of their pixels, both drawn 60 by 80. 0 is the same picture. */
function difference(page: Page, served: string, master: string, crop: number) {
  return page.evaluate(
    async ([a, b, cut]) => {
      const load = async (src: string) => createImageBitmap(await (await fetch(src)).blob())
      const pixels = (image: ImageBitmap, c: number) => {
        const canvas = new OffscreenCanvas(60, 80)
        const to = must2(canvas.getContext('2d'))
        to.drawImage(
          image,
          image.width * c,
          image.height * c,
          image.width * (1 - 2 * c),
          image.height * (1 - 2 * c),
          0,
          0,
          60,
          80,
        )
        return to.getImageData(0, 0, 60, 80).data
      }
      function must2<T>(value: T | null): T {
        if (value === null) throw new Error('no canvas')
        return value
      }
      const [one, two] = [await load(a), await load(b)]
      const [x, y] = [pixels(one, 0), pixels(two, cut)]
      let sum = 0
      for (let i = 0; i < x.length; i++) if (i % 4 !== 3) sum += Math.abs((x[i] ?? 0) - (y[i] ?? 0))
      return { width: one.width, height: one.height, mean: sum / (60 * 80 * 3) }
    },
    [served, master, crop] as const,
  )
}

/** The portrait's files a page names, in every format, and the address in its Physician data. */
async function portraitFiles(request: APIRequestContext, path: string) {
  const html = await (await request.get(path)).text()
  const files = new Set(
    [...html.matchAll(/\/assets\/portrait-[\w.-]+?\.(?:avif|webp|jpg)/g)].map((m) => m[0]),
  )
  const data = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1] ?? '')
    .join('')
  const image = /"image":"([^"]+)"/.exec(data)?.[1]
  return { files, image }
}

for (const lang of ALL_LANGS) {
  test(`BA-135 (${lang}): the home and about pages show the portrait with its alternative text, and the Physician data names one of its files`, async ({
    page,
    request,
  }) => {
    for (const path of [home(lang), `${pre(lang)}/about/`]) {
      await page.goto(path)
      const portrait = page.getByRole('img', { name: ALT[lang](doctorName(lang)) })
      await expect(portrait, path).toBeVisible()
      await portrait.scrollIntoViewIfNeeded()
      const shown = await portrait.evaluate((img: HTMLImageElement) => {
        const box = img.getBoundingClientRect()
        return { file: img.currentSrc, box: box.width / box.height }
      })
      expect(shown.file, path).toContain('/assets/portrait-')
      // (DS-150) The about page's small photograph is a 4:5 window on the same full-frame file.
      if (path.endsWith('/about/')) expect(shown.box, path).toBeCloseTo(4 / 5, 2)
      const { files, image } = await portraitFiles(request, path)
      expect(files.size, path).toBe(9)
      if (image !== undefined) expect([...files], path).toContain(new URL(image).pathname)
    }
  })
}

test('BA-135: every served portrait file is the whole frame of the master, 3:4, with no metadata', async ({
  page,
  request,
}) => {
  const master = `data:image/png;base64,${readFileSync(join(ROOT, 'content', 'photos', 'portrait.png')).toString('base64')}`
  const { files, image } = await portraitFiles(request, '/fa/')
  const about = await portraitFiles(request, '/about/')
  expect(image ?? about.image, 'the Physician data has an image').toBeDefined()
  // The pictures are compared on a blank page: the site's own pages may not fetch a data: address.
  await page.goto('about:blank')
  for (const file of new Set([...files, ...about.files])) {
    const body = await (await request.get(file)).body()
    expect(body.toString('latin1'), file).not.toMatch(
      /Exif\0\0|<x:xmpmeta|ns\.adobe\.com\/xap|Photoshop 3\.0|EXIF|XMP /,
    )
    const type = file.endsWith('jpg') ? 'jpeg' : file.split('.').at(-1)
    const served = `data:image/${String(type)};base64,${body.toString('base64')}`
    const whole = await difference(page, served, master, 0)
    expect(whole.width / whole.height, file).toBeCloseTo(3 / 4, 2)
    // The whole frame is nearer the master than a cut of 3% from each side is, by far.
    const cut = await difference(page, served, master, 0.03)
    expect(whole.mean, file).toBeLessThan(cut.mean / 2)
  }
})
