// W2: the image pipeline, the Picture component and the photograph slot.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PRODUCT_ROOT } from '@clinic/shared/fixtures'
import { testConfig } from '@clinic/shared/fixtures'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import { PublicDir } from '../src/build/assets.js'
import { PhotoSlot } from '../src/components/photo-slot.js'
import { Picture, PreloadImage } from '../src/components/picture.js'
import { imageEntries, PORTRAIT, THEATRE, type ImageEntry } from '../src/images/manifest.js'
import { ImageLimitError, processImage, type ImageSet } from '../src/images/pipeline.js'

const outDir = () => mkdtempSync(join(tmpdir(), 'web-images-'))
let dir: string
let portrait: ImageSet
let theatre: ImageSet

beforeAll(async () => {
  dir = outDir()
  const out = new PublicDir(dir)
  portrait = await processImage(PORTRAIT, PRODUCT_ROOT, out.emit)
  theatre = await processImage(THEATRE, PRODUCT_ROOT, out.emit)
}, 60_000)

const file = (path: string) => readFileSync(join(dir, path))

describe('image pipeline', () => {
  it('M7: the portrait at 480, 720 and 1080 px and the theatre print at 296 by 280, each in three formats', async () => {
    const sizes = (set: ImageSet) => [
      ...new Set(set.files.map((f) => `${String(f.width)}x${String(f.height)}`)),
    ]
    expect(sizes(portrait)).toEqual(['480x640', '720x960', '1080x1440'])
    expect(sizes(theatre)).toEqual(['296x280'])
    for (const set of [portrait, theatre]) {
      expect(new Set(set.files.map((f) => f.format))).toEqual(new Set(['avif', 'webp', 'jpeg']))
      for (const f of set.files) {
        const meta = await sharp(file(f.path)).metadata()
        expect([meta.width, meta.height]).toEqual([f.width, f.height])
        expect(meta.format).toBe(f.format === 'avif' ? 'heif' : f.format)
      }
    }
  })

  it('R8: no output carries metadata (EXIF, ICC, XMP, IPTC)', async () => {
    for (const f of [...portrait.files, ...theatre.files]) {
      const meta = await sharp(file(f.path)).metadata()
      expect({ exif: meta.exif, icc: meta.icc, xmp: meta.xmp, iptc: meta.iptc }).toEqual({
        exif: undefined,
        icc: undefined,
        xmp: undefined,
        iptc: undefined,
      })
    }
  })

  it('R8: nothing is upscaled; a width above the source is left out', async () => {
    const wide: ImageEntry = {
      ...THEATRE,
      name: 'wide',
      widths: [296, 600, 900],
      fallbackWidth: 600,
    }
    const set = await processImage(wide, PRODUCT_ROOT, new PublicDir(outDir()).emit)
    expect([...new Set(set.files.map((f) => f.width))]).toEqual([296])
    expect(set.width).toBe(296)
  })

  it('R8: the 720 px AVIF portrait is at most 45 000 bytes', () => {
    const avif720 = portrait.files.find((f) => f.format === 'avif' && f.width === 720)
    expect(avif720?.bytes).toBeLessThanOrEqual(45_000)
  })

  it('R8: an output over its limit fails the build, naming the file', async () => {
    const tight: ImageEntry = { ...THEATRE, limit: { format: 'avif', width: 296, bytes: 1_000 } }
    const run = processImage(tight, PRODUCT_ROOT, new PublicDir(outDir()).emit)
    await expect(run).rejects.toThrow(ImageLimitError)
    await expect(run).rejects.toThrow(
      /content\/photos\/theatre\.png: \/assets\/theatre-296\.[0-9a-f]{10}\.avif is \d+ bytes, over its limit of 1000/,
    )
  })

  it('R7, R8: configured slot photographs and the licence images join the manifest', () => {
    expect(imageEntries(testConfig('sample')).map((e) => e.name)).toEqual(['portrait', 'theatre'])
    expect(imageEntries(testConfig('filled')).map((e) => e.name)).toEqual([
      'portrait',
      'theatre',
      'licence-qr',
      'licence-side',
    ])
  })
})

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el)

describe('Picture and the photograph slot', () => {
  it('M7: Picture takes width, height, srcset and sizes from the pipeline only', () => {
    const out = html(createElement(Picture, { image: portrait, alt: 'portrait' }))
    expect(out).toContain(`width="${String(portrait.width)}" height="${String(portrait.height)}"`)
    expect(out).toContain(`srcSet="${portrait.srcset}"`)
    for (const s of portrait.sources) expect(out).toContain(`srcSet="${s.srcset}"`)
    expect(out.match(/sizes="\(min-width: 60rem\) 34rem, 60vw"/g)).toHaveLength(3)
    expect(out).toContain('loading="lazy"')
    expect(out).not.toContain('fetchPriority')
  })

  it('architecture section 8: the hero is fetched at once with high priority and its preload matches its first source', () => {
    const out = html(createElement(Picture, { image: portrait, alt: 'portrait', hero: true }))
    expect(out).toContain('fetchPriority="high"')
    expect(out).not.toContain('loading=')
    const link = html(createElement(PreloadImage, { image: portrait }))
    const avif = portrait.sources[0]
    expect(avif?.type).toBe('image/avif')
    expect(link).toContain('rel="preload"')
    expect(link).toContain('as="image"')
    expect(link).toContain(`imageSrcSet="${avif?.srcset ?? ''}"`)
    expect(link).toContain(`imageSizes="${portrait.sizes}"`)
    expect(link).toContain('fetchPriority="high"')
  })

  it('R8: a placeholder slot is one labelled picture; a hidden slot renders nothing', () => {
    const placeholder = html(
      createElement(PhotoSlot, {
        slot: 'slot_3',
        state: 'placeholder',
        lang: 'fa',
        image: undefined,
      }),
    )
    expect(placeholder).toBe(
      '<div class="slot-photo" role="img" aria-label="جای عکس: نمای ساختمان از خیابان"><b>جای عکس</b><span>نمای ساختمان از خیابان، ۳ در ۲</span></div>',
    )
    const hidden = html(
      createElement(PhotoSlot, { slot: 'slot_3', state: 'hidden', lang: 'en', image: undefined }),
    )
    expect(hidden).toBe('')
  })

  it('R8: a slot with a photograph shows the pipeline picture', () => {
    const out = html(
      createElement(PhotoSlot, {
        slot: 'slot_4',
        state: { photo: 'content/photos/theatre.png' },
        lang: 'en',
        image: theatre,
      }),
    )
    expect(out).toContain('alt="The entrance and the signboard"')
    expect(out).toContain(theatre.src)
  })
})
