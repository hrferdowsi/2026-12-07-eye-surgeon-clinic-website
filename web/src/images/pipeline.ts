// The build step of the image manifest (architecture section 3.6; R8): AVIF, WebP and JPEG at
// each width, without metadata, fingerprinted. It returns what the renderer needs: width,
// height, srcset per format, sizes and the preload attributes. Nothing is ever upscaled.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp, { type Sharp } from 'sharp'
import { MEMO_VERSION, memoDir, memoised } from '../build/memo.js'
import { FORMATS, MIME, type ImageEntry, type ImageFormat, type Rect } from './manifest.js'

export interface ImageFile {
  format: ImageFormat
  width: number
  height: number
  path: string
  bytes: number
}

export interface ImageSet {
  name: string
  width: number
  height: number
  sizes: string
  sources: { type: string; srcset: string }[]
  src: string
  srcset: string
  /** For `<link rel=preload as=image>`: the first source's set, the same the browser picks. */
  preload: { type: string; imagesrcset: string; imagesizes: string }
  files: ImageFile[]
}

/** Writes a file under the public directory and returns its served path. */
export type EmitAsset = (logicalName: string, bytes: Buffer) => string

export class ImageLimitError extends Error {}

function encode(pipe: Sharp, format: ImageFormat, entry: ImageEntry): Sharp {
  const { quality, effort } = entry.encoders[format]
  switch (format) {
    case 'avif':
      return pipe.avif({ quality, effort })
    case 'webp':
      return pipe.webp({ quality, effort })
    case 'jpeg':
      return pipe.jpeg({ quality, mozjpeg: true })
  }
}

/** The rectangle to use: the given one, or the whole source, centred on the aspect if set. */
function frame(entry: ImageEntry, sourceWidth: number, sourceHeight: number): Rect {
  const rect = entry.rect ?? { left: 0, top: 0, width: sourceWidth, height: sourceHeight }
  if (rect.left + rect.width > sourceWidth || rect.top + rect.height > sourceHeight)
    throw new Error(`${entry.source}: the framing rectangle lies outside the image`)
  if (entry.aspect === null) return rect
  const want = entry.aspect
  if (rect.width / rect.height > want) {
    const width = Math.round(rect.height * want)
    return { ...rect, left: rect.left + Math.floor((rect.width - width) / 2), width }
  }
  const height = Math.round(rect.width / want)
  return { ...rect, top: rect.top + Math.floor((rect.height - height) / 2), height }
}

export async function processImage(
  entry: ImageEntry,
  productRoot: string,
  emit: EmitAsset,
): Promise<ImageSet> {
  const source = join(productRoot, entry.source)
  const sourceBytes = await readFile(source)
  const sourceHash = createHash('sha256').update(sourceBytes).digest('hex')
  const meta = await sharp(sourceBytes).metadata()
  const rect = frame(entry, meta.width, meta.height)
  const fit = entry.widths.filter((w) => w <= rect.width)
  const widths = fit.length > 0 ? fit : [rect.width]
  const fallbackWidth = widths.includes(entry.fallbackWidth)
    ? entry.fallbackWidth
    : (widths.at(-1) ?? rect.width)
  const heightOf = (w: number) => Math.round((w * rect.height) / rect.width)

  const dir = memoDir(productRoot)
  const files: ImageFile[] = []
  for (const format of FORMATS) {
    for (const width of widths) {
      const key = createHash('sha256')
        .update(
          JSON.stringify([
            MEMO_VERSION,
            sharp.versions,
            sourceHash,
            rect,
            entry.aspect,
            width,
            format,
            entry.encoders[format],
          ]),
        )
        .digest('hex')
      const bytes = await memoised(key, dir, () =>
        encode(
          sharp(sourceBytes).extract(rect).resize({ width, withoutEnlargement: true }),
          format,
          entry,
        ).toBuffer(),
      )
      const ext = format === 'jpeg' ? 'jpg' : format
      const path = emit(`${entry.name}-${String(width)}.${ext}`, bytes)
      files.push({ format, width, height: heightOf(width), path, bytes: bytes.length })
    }
  }

  const { limit } = entry
  const limited = files.find((f) => f.format === limit.format && f.width === limit.width)
  if (limited !== undefined && limited.bytes > limit.bytes)
    throw new ImageLimitError(
      `${entry.source}: ${limited.path} is ${String(limited.bytes)} bytes, over its limit of ${String(limit.bytes)} (R8)`,
    )

  const srcset = (format: ImageFormat) =>
    files
      .filter((f) => f.format === format)
      .map((f) => `${f.path} ${String(f.width)}w`)
      .join(', ')
  const fallback = files.find((f) => f.format === 'jpeg' && f.width === fallbackWidth)
  if (fallback === undefined) throw new Error(`${entry.name}: no fallback file`)
  const sources = (['avif', 'webp'] as const).map((format) => ({
    type: MIME[format],
    srcset: srcset(format),
  }))

  return {
    name: entry.name,
    width: fallback.width,
    height: fallback.height,
    sizes: entry.sizes,
    sources,
    src: fallback.path,
    srcset: srcset('jpeg'),
    preload: { type: MIME.avif, imagesrcset: srcset('avif'), imagesizes: entry.sizes },
    files,
  }
}

export async function processImages(
  entries: readonly ImageEntry[],
  productRoot: string,
  emit: EmitAsset,
): Promise<Map<string, ImageSet>> {
  const sets = await Promise.all(entries.map((e) => processImage(e, productRoot, emit)))
  return new Map(sets.map((s) => [s.name, s]))
}
