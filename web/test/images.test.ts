// W2: the image pipeline, the Picture component and the photograph slot. cr-2-4c (DS-15, DS-16):
// the building's two photographs, their sizes, byte budgets and the absence of metadata.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseConfig } from '@clinic/shared'
import { configTree, PRODUCT_ROOT, testConfig } from '@clinic/shared/fixtures'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import { PublicDir } from '../src/build/assets.js'
import { BuildingShot } from '../src/components/photo-slot.js'
import { Picture, PreloadImage } from '../src/components/picture.js'
import {
  DUSHANBE,
  DUSHANBE_SIZES,
  EXAM_ENTRY,
  EXAM_LIMIT,
  FRONT_LIMIT,
  imageEntries,
  PANEL_LIMIT,
  PORTRAIT,
  THEATRE,
  THEATRE_LIMIT,
  type ImageEntry,
} from '../src/images/manifest.js'
import { ImageLimitError, processImage, type ImageSet } from '../src/images/pipeline.js'

const outDir = () => mkdtempSync(join(tmpdir(), 'web-images-'))
let dir: string
let portrait: ImageSet
let theatre: ImageSet
let exam: ImageSet
let front: ImageSet
let panel: ImageSet

const entry = (name: string) => {
  const found = imageEntries(testConfig('sample')).find((e) => e.name === name)
  if (found === undefined) throw new Error(`${name}: not in the manifest`)
  return found
}

beforeAll(async () => {
  dir = outDir()
  const out = new PublicDir(dir)
  portrait = await processImage(PORTRAIT, PRODUCT_ROOT, out.emit)
  theatre = await processImage(THEATRE, PRODUCT_ROOT, out.emit)
  exam = await processImage(EXAM_ENTRY, PRODUCT_ROOT, out.emit)
  front = await processImage(entry('slot_3'), PRODUCT_ROOT, out.emit)
  panel = await processImage(entry('slot_4'), PRODUCT_ROOT, out.emit)
}, 60_000)

/** The metadata a served file carries, read back with sharp; GPS lives inside EXIF. */
async function metadataOf(bytes: Buffer) {
  const meta = await sharp(bytes).metadata()
  return { exif: meta.exif, icc: meta.icc, xmp: meta.xmp, iptc: meta.iptc }
}
const NONE = { exif: undefined, icc: undefined, xmp: undefined, iptc: undefined }

const file = (path: string) => readFileSync(join(dir, path))

describe('image pipeline', () => {
  it('M7, DS-45, DS-46: the portrait at 480, 720 and 1080 px, the theatre print at 320 by 400 and 640 by 800, the examination photograph at 640 by 480 and 960 by 720, each in three formats', async () => {
    const sizes = (set: ImageSet) => [
      ...new Set(set.files.map((f) => `${String(f.width)}x${String(f.height)}`)),
    ]
    expect(sizes(portrait)).toEqual(['480x640', '720x960', '1080x1440'])
    expect(sizes(theatre)).toEqual(['320x400', '640x800'])
    expect(sizes(exam)).toEqual(['640x480', '960x720'])
    expect([theatre.width, theatre.height]).toEqual([320, 400])
    expect([exam.width, exam.height]).toEqual([640, 480])
    for (const set of [portrait, theatre, exam]) {
      expect(set.files).toHaveLength(3 * new Set(set.files.map((f) => f.width)).size)
      expect(new Set(set.files.map((f) => f.format))).toEqual(new Set(['avif', 'webp', 'jpeg']))
      for (const f of set.files) {
        const meta = await sharp(file(f.path)).metadata()
        expect([meta.width, meta.height]).toEqual([f.width, f.height])
        expect(meta.format).toBe(f.format === 'avif' ? 'heif' : f.format)
      }
    }
  })

  it('R8, DS-16, DS-47: no output carries metadata (EXIF and its GPS, ICC, XMP, IPTC), the building photographs and both cr-5 photographs included', async () => {
    const all = [...portrait.files, ...theatre.files, ...exam.files, ...front.files, ...panel.files]
    expect(theatre.files).toHaveLength(6)
    expect(exam.files).toHaveLength(6)
    expect(front.files).toHaveLength(6)
    expect(panel.files).toHaveLength(3)
    for (const f of all) expect(await metadataOf(file(f.path)), f.path).toEqual(NONE)
  })

  it('DS-16 companion: a source carrying EXIF with GPS, an ICC profile and XMP comes out of the pipeline without them', async () => {
    const src = mkdtempSync(join(tmpdir(), 'web-meta-'))
    const tagged = await sharp(file(panel.src))
      .withExif({
        IFD0: { Make: 'PhoneMaker', Model: 'Phone' },
        IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '35/1 45/1 48/1' },
      })
      .withIccProfile('p3')
      .withXmp(
        '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"/></x:xmpmeta>',
      )
      .jpeg()
      .toBuffer()
    writeFileSync(join(src, 'tagged.jpg'), tagged)
    const seeded = await metadataOf(tagged)
    expect(seeded.exif).toBeDefined()
    expect(seeded.icc).toBeDefined()
    expect(seeded.xmp).toBeDefined()
    const set = await processImage(
      { ...entry('slot_4'), name: 'tagged', source: 'tagged.jpg' },
      src,
      new PublicDir(dir).emit,
    )
    for (const f of set.files) expect(await metadataOf(file(f.path)), f.path).toEqual(NONE)
  })

  it('DS-15, DS-16: the front at 600 and 900 px (15:11), the 900 px AVIF at most 35 kB; the panel at 492 px, at most 12 kB', () => {
    const sizes = (set: ImageSet) => [
      ...new Set(set.files.map((f) => `${String(f.width)}x${String(f.height)}`)),
    ]
    expect(sizes(front)).toEqual(['600x440', '900x660'])
    expect(sizes(panel)).toEqual(['492x382'])
    expect([front.width, front.height]).toEqual([600, 440])
    expect(FRONT_LIMIT).toBe(35_000)
    expect(PANEL_LIMIT).toBe(12_000)
    const avif = (set: ImageSet, width: number) =>
      set.files.find((f) => f.format === 'avif' && f.width === width)?.bytes
    expect(avif(front, 900)).toBeLessThanOrEqual(35_000)
    expect(avif(panel, 492)).toBeLessThanOrEqual(12_000)
    for (const f of [...front.files, ...panel.files])
      expect(file(f.path).length, f.path).toBe(f.bytes)
  })

  it('R8: nothing is upscaled; a width above the source is left out', async () => {
    const wide: ImageEntry = {
      ...THEATRE,
      name: 'wide',
      widths: [640, 900, 1200],
      fallbackWidth: 900,
    }
    const set = await processImage(wide, PRODUCT_ROOT, new PublicDir(outDir()).emit)
    expect([...new Set(set.files.map((f) => f.width))]).toEqual([640])
    expect(set.width).toBe(640)
  })

  it('R8: the 720 px AVIF portrait is at most 45 000 bytes', () => {
    const avif720 = portrait.files.find((f) => f.format === 'avif' && f.width === 720)
    expect(avif720?.bytes).toBeLessThanOrEqual(45_000)
  })

  it('R8: an output over its limit fails the build, naming the file', async () => {
    const tight: ImageEntry = { ...THEATRE, limit: { format: 'avif', width: 640, bytes: 1_000 } }
    const run = processImage(tight, PRODUCT_ROOT, new PublicDir(outDir()).emit)
    await expect(run).rejects.toThrow(ImageLimitError)
    await expect(run).rejects.toThrow(
      /content\/photos\/theatre\.png: \/assets\/theatre-640\.[0-9a-f]{10}\.avif is \d+ bytes, over its limit of 1000/,
    )
  })

  it('R7, R8: configured slot photographs and the licence images join the manifest', () => {
    expect(imageEntries(testConfig('sample')).map((e) => e.name)).toEqual([
      'portrait',
      'theatre',
      'exam',
      'slot_3',
      'slot_4',
      'dushanbe',
    ])
    expect(imageEntries(testConfig('filled')).map((e) => e.name)).toEqual([
      'portrait',
      'theatre',
      'exam',
      'slot_3',
      'slot_4',
      'dushanbe',
      'licence-qr',
      'licence-side',
    ])
  })

  it('BA-34, cr-5-T3: the Dushanbe photograph joins only while its consent mark is set; the theatre print and the examination photograph are constant (no key, no gate)', () => {
    const tree = configTree('sample') as {
      photos: { dushanbe: { consent_confirmed: { value: boolean } } }
    }
    tree.photos.dushanbe.consent_confirmed.value = false
    expect(imageEntries(parseConfig(tree, 'unset')).map((e) => e.name)).toEqual([
      'portrait',
      'theatre',
      'exam',
      'slot_3',
      'slot_4',
    ])
  })

  it("DS-47, D31: the theatre print's 640 px AVIF is at most 12 000 bytes and the examination photograph's 960 px AVIF at most 35 000; both are lazy-sized for their slot", () => {
    const avif = (set: ImageSet, width: number) =>
      set.files.find((f) => f.format === 'avif' && f.width === width)?.bytes ?? Infinity
    expect(THEATRE_LIMIT).toBe(12_000)
    expect(EXAM_LIMIT).toBe(35_000)
    expect(THEATRE.limit).toEqual({ format: 'avif', width: 640, bytes: 12_000 })
    expect(EXAM_ENTRY.limit).toEqual({ format: 'avif', width: 960, bytes: 35_000 })
    expect(avif(theatre, 640)).toBeLessThanOrEqual(12_000)
    expect(avif(exam, 960)).toBeLessThanOrEqual(35_000)
    expect(THEATRE.encoders.avif.quality).toBe(38)
    expect(theatre.sizes).toBe('(min-width: 60rem) 17rem, 13.5rem')
    expect(exam.sizes).toBe('(min-width: 42rem) 38rem, 100vw')
    for (const set of [theatre, exam])
      for (const s of set.sources) expect(s.srcset.split(', ')).toHaveLength(2)
    expect(theatre.srcset).toMatch(/ 320w, .* 640w$/)
    expect(exam.srcset).toMatch(/ 640w, .* 960w$/)
  })

  it("D33, cr-6-T4: the Dushanbe photograph's sizes has a phone branch (160px below 30rem); its widths and limit are unchanged, and the hero portrait's sizes is untouched", () => {
    const entry = imageEntries(testConfig('sample')).find((e) => e.name === DUSHANBE)
    expect(DUSHANBE_SIZES).toBe(
      '(min-width: 60rem) 30rem, (min-width: 30rem) calc(100vw - 2rem), 160px',
    )
    expect(entry?.sizes).toBe(DUSHANBE_SIZES)
    expect(entry?.widths).toEqual([480, 800])
    expect(entry?.limit).toEqual({ format: 'avif', width: 800, bytes: 60_000 })
    expect(PORTRAIT.sizes).toBe('(min-width: 60rem) 34rem, 60vw')
  })

  it('DS-47: an examination photograph over its limit fails the build, naming the file', async () => {
    const tight: ImageEntry = { ...EXAM_ENTRY, limit: { format: 'avif', width: 960, bytes: 1_000 } }
    await expect(processImage(tight, PRODUCT_ROOT, new PublicDir(outDir()).emit)).rejects.toThrow(
      /content\/photos\/exam\.png: \/assets\/exam-960\.[0-9a-f]{10}\.avif is \d+ bytes/,
    )
  })
})

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el)
/** (cr-4-T2, standards 13a) The English name, from the configuration. */
const NAME_EN = testConfig('sample').doctor.name.en

describe('Picture and the building photographs', () => {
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

  it('DS-15: a building photograph is a figure with its alternative text and caption; unset, nothing', () => {
    const out = html(
      createElement(BuildingShot, {
        slot: 'slot_4',
        lang: 'en',
        name: NAME_EN,
        image: panel,
      }),
    )
    expect(out).toMatch(/^<figure class="shot shot--panel"><picture>/)
    expect(out).toContain(`alt="${NAME_EN}&#x27;s panel above the building&#x27;s entrance"`)
    expect(out).toContain('<figcaption>Look for this panel above the entrance</figcaption>')
    expect(out).toContain(panel.src)
    const unset = html(
      createElement(BuildingShot, { slot: 'slot_3', lang: 'fa', name: 'x', image: undefined }),
    )
    expect(unset).toBe('')
  })
})
