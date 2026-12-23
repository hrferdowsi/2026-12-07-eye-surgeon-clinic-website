// `npm run gallery -w web`: the gallery into OUT_DIR (default `out`, from the product root),
// after `npm run build`.
import { isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BOOKING_BUDGET, writeGallery, writePortalGallery } from './gallery.js'

const productRoot = fileURLToPath(new URL('../../../', import.meta.url))
const raw = process.env.OUT_DIR
const outDir =
  raw === undefined || raw === ''
    ? join(productRoot, 'out')
    : isAbsolute(raw)
      ? raw
      : join(productRoot, raw)

try {
  const result = writeGallery(outDir)
  result.pages.push(...writePortalGallery(outDir))
  const kb = (n: number) => `${(n / 1000).toFixed(1)} kB`
  process.stdout.write(
    `gallery: ${String(result.pages.length)} pages in ${outDir}/public/_gallery, /en/, /ar/ and /tg/_gallery\n` +
      `booking page with every week (Brotli 11): ${Object.entries(result.bookingBytes)
        .map(([lang, n]) => `${lang} ${kb(n)}`)
        .join(', ')}; budget ${kb(BOOKING_BUDGET)}\n`,
  )
  if (Math.max(...Object.values(result.bookingBytes)) > BOOKING_BUDGET) {
    process.stderr.write('gallery: the booking page is over its budget\n')
    process.exitCode = 1
  }
} catch (error) {
  process.stderr.write(
    `gallery failed: ${error instanceof Error ? error.message : String(error)}\n`,
  )
  process.exitCode = 1
}
