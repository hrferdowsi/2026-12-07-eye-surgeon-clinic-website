// `npm run share-images -w web` (D9): screenshots the sharing template in Chromium (Playwright,
// which the browser tests already need) into assets/share-fa.png and share-en.png, palette PNG,
// with the template's hash in assets/share-images.json. Reads config/site.yaml and the content
// set of the product root. Run it, then commit the three files, whenever the test says so.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CORE_LANGS, loadConfig } from '@clinic/shared'
import { chromium } from '@playwright/test'
import sharp from 'sharp'
import { loadContent } from '../content/loader.js'
import { fontFor } from '../styles/fonts.js'
import { fontSource } from './font-source.js'
import { shareFile, SHARE_DIR } from './build.js'
import { SHARE_LIMIT, SHARE_SIZE, shareHtml, templateHash } from './share.js'

const productRoot = fileURLToPath(new URL('../../../', import.meta.url))

async function main(): Promise<void> {
  const config = loadConfig(join(productRoot, 'config', 'site.yaml'))
  const content = loadContent(join(productRoot, 'content'), config)
  const areas = {
    fa: content.fa.areas.map((a) => a.name),
    en: content.en.areas.map((a) => a.name),
  }
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: SHARE_SIZE, deviceScaleFactor: 1 })
    for (const lang of CORE_LANGS) {
      const font = `data:font/woff2;base64,${readFileSync(fontSource(fontFor(lang))).toString('base64')}`
      await page.setContent(shareHtml(config, lang, areas[lang], font))
      await page.evaluate(() => document.fonts.ready)
      // (cr-3, DS-29) A longer name or area must not push text out of the image or over the band.
      const misfit = await page.evaluate(() => {
        const share = document.querySelector('.share')
        const top = document.querySelector('.share > div')
        const foot = document.querySelector('.foot')
        if (share === null || top === null || foot === null) return 'template parts missing'
        if (share.scrollHeight > share.clientHeight) return 'the text is taller than the image'
        if (top.getBoundingClientRect().bottom > foot.getBoundingClientRect().top)
          return 'the name and role run into the cream band'
        for (const el of document.querySelectorAll('.share p, .foot span'))
          if (el.scrollWidth > el.clientWidth + 1)
            return `"${el.textContent}" is wider than its line`
        return ''
      })
      if (misfit !== '') throw new Error(`share-${lang}.png: ${misfit}`)
      const shot = await page.screenshot({ type: 'png' })
      const png = await sharp(shot)
        .png({ palette: true, colours: 64, compressionLevel: 9 })
        .toBuffer()
      if (png.length > SHARE_LIMIT) throw new Error(`share-${lang}.png is ${String(png.length)} B`)
      writeFileSync(shareFile(lang), png)
      process.stdout.write(`share-${lang}.png: ${String(png.length)} B\n`)
    }
  } finally {
    await browser.close()
  }
  writeFileSync(
    new URL('share-images.json', SHARE_DIR),
    `${JSON.stringify({ templateHash: templateHash(config, areas) }, null, 2)}\n`,
  )
}

main().catch((error: unknown) => {
  process.stderr.write(
    `share-images failed: ${error instanceof Error ? error.message : String(error)}\n`,
  )
  process.exitCode = 1
})
