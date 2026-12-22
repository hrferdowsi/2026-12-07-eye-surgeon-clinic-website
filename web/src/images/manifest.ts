// The image manifest (architecture section 3.6; R8): every photograph the build serves, with its
// framing rectangle, output widths, encoder settings and byte limit. Paths are relative to the
// product root. The settings were fixed in W2 by measurement (cycle 1 report): the portrait at
// 720 px AVIF must stay at or under 45 000 bytes, and AVIF quality 50 gave 45 608.
import type { SiteConfig } from '@clinic/shared/core'

export type ImageFormat = 'avif' | 'webp' | 'jpeg'
export const FORMATS: readonly ImageFormat[] = ['avif', 'webp', 'jpeg']
export const MIME: Record<ImageFormat, string> = {
  avif: 'image/avif',
  webp: 'image/webp',
  jpeg: 'image/jpeg',
}

export interface Rect {
  left: number
  top: number
  width: number
  height: number
}

export interface EncoderSetting {
  quality: number
  /** AVIF and WebP effort; JPEG uses mozjpeg. */
  effort: number
}

export interface ImageEntry {
  name: string
  source: string
  /** The part of the source to use. Null: the whole file. Never upscaled beyond it. */
  rect: Rect | null
  /** Output aspect, width over height; the rectangle is centred on it when the two differ. */
  aspect: number | null
  widths: readonly number[]
  /** The width whose file is the `img` fallback and gives `width` and `height`. */
  fallbackWidth: number
  sizes: string
  encoders: Record<ImageFormat, EncoderSetting>
  /** R8: the build fails when this output is larger. */
  limit: { format: ImageFormat; width: number; bytes: number }
}

const PHOTO: Record<ImageFormat, EncoderSetting> = {
  avif: { quality: 48, effort: 6 },
  webp: { quality: 72, effort: 6 },
  jpeg: { quality: 72, effort: 0 },
}

/** Portrait at 720 px AVIF (R8, design "Performance"). */
export const PORTRAIT_LIMIT = 45_000
/** Any other photograph at 800 px (or its largest width when smaller). */
export const PHOTO_LIMIT = 60_000

export const HERO_SIZES = '(min-width: 60rem) 34rem, 60vw'

export const PORTRAIT: ImageEntry = {
  name: 'portrait',
  source: 'content/photos/portrait-garden.jpg',
  rect: null,
  aspect: null,
  widths: [480, 720, 1080],
  fallbackWidth: 720,
  sizes: HERO_SIZES,
  encoders: PHOTO,
  limit: { format: 'avif', width: 720, bytes: PORTRAIT_LIMIT },
}

/** (cr-5-T2, cr-5-1; DS-45, DS-47, D31) The print: the user's photograph 1, prepared by the designer
 *  (cropped to the doctor alone, 730 by 912, no metadata; D30). Served at 320 and 640 px, 4:5. A home
 *  page can select the 640 px AVIF, so that file is held to 12 000 bytes to keep the home budget
 *  (standards 13d): AVIF quality 38 for this entry (48 gives about 16.8 kB). */
export const THEATRE_LIMIT = 12_000
/** The print's slot (design "Components", `.snap`): `min(13.5rem, 62%)`, from 60rem `min(17rem, 80%)`. */
export const THEATRE_SIZES = '(min-width: 60rem) 17rem, 13.5rem'

export const THEATRE: ImageEntry = {
  name: 'theatre',
  source: 'content/photos/theatre.png',
  rect: null,
  aspect: 4 / 5,
  widths: [320, 640],
  fallbackWidth: 320,
  sizes: THEATRE_SIZES,
  encoders: { ...PHOTO, avif: { quality: 38, effort: 6 } },
  limit: { format: 'avif', width: 640, bytes: THEATRE_LIMIT },
}

/** (cr-5-T3, cr-5-2; DS-46, DS-47) The examination photograph: the user's photograph 2, prepared by
 *  the designer (sign, screen and monitor maker blurred into the pixels, 1126 by 845, no metadata).
 *  Always served (no configuration key, no consent gate: architecture 3.6, cr-5); rendered by the
 *  about page, as wide as its text column (at most 38rem), and (cr-6-T2, DS-50) by the office page,
 *  last in "At the office", which passes its own `sizes` (OFFICE_EXAM_SIZES in pages/office.tsx). */
export const EXAM = 'exam'
export const EXAM_LIMIT = 35_000

export const EXAM_ENTRY: ImageEntry = {
  name: EXAM,
  source: 'content/photos/exam.png',
  rect: null,
  aspect: 4 / 3,
  widths: [640, 960],
  fallbackWidth: 640,
  sizes: '(min-width: 42rem) 38rem, 100vw',
  encoders: PHOTO,
  limit: { format: 'avif', width: 960, bytes: EXAM_LIMIT },
}

/** cr-2-4c (design "Photographs", DS-15, DS-16): the building's front at 600 and 900 px, 15:11,
 *  the 900 px AVIF at most 35 000 bytes; the doctor's panel at 492 px, at most 12 000 bytes.
 *  Both are the designer's crops, already free of metadata; the pipeline writes them anew. */
export const FRONT_LIMIT = 35_000
export const PANEL_LIMIT = 12_000

function frontEntry(source: string): ImageEntry {
  return {
    name: 'slot_3',
    source,
    rect: null,
    aspect: 15 / 11,
    widths: [600, 900],
    fallbackWidth: 600,
    sizes: '(min-width: 60rem) 38rem, 100vw',
    encoders: PHOTO,
    limit: { format: 'avif', width: 900, bytes: FRONT_LIMIT },
  }
}

function panelEntry(source: string): ImageEntry {
  return {
    name: 'slot_4',
    source,
    rect: null,
    aspect: 492 / 382,
    widths: [492],
    fallbackWidth: 492,
    sizes: '(min-width: 60rem) 26rem, 100vw',
    encoders: PHOTO,
    limit: { format: 'avif', width: 492, bytes: PANEL_LIMIT },
  }
}

/** Slot 5 (3:2) and the licence box images, when the configuration supplies them. */
function slotEntry(name: string, source: string): ImageEntry {
  return {
    name,
    source,
    rect: null,
    aspect: 3 / 2,
    widths: [480, 800, 1200],
    fallbackWidth: 800,
    sizes: '(min-width: 60rem) 34rem, calc(100vw - 2rem)',
    encoders: PHOTO,
    limit: { format: 'avif', width: 800, bytes: PHOTO_LIMIT },
  }
}

function smallEntry(name: string, source: string, width: number): ImageEntry {
  return {
    name,
    source,
    rect: null,
    aspect: null,
    widths: [width],
    fallbackWidth: width,
    sizes: `${String(width / 2)}px`,
    encoders: PHOTO,
    limit: { format: 'avif', width, bytes: PHOTO_LIMIT },
  }
}

/** (cr-4-T15, R15c, DS-41) The photograph of the doctor with a patient: used whole (no crop, no
 *  aspect), at most 800 px wide, every served file at most 60 kB (DS-41; checked by the build
 *  test), written anew from the pixels so it carries no metadata. Only in a build whose
 *  configuration confirms the patient's consent: otherwise no file is made at all. */
export const DUSHANBE = 'dushanbe'
export const DUSHANBE_WIDTHS = [480, 800] as const
/** (cr-6-T4, D33) The drawn size still comes from the stylesheet. Below 30rem the set claims 160px,
 *  so a 3x phone (360 px) takes the 480 px file, not 800: the Tajik home stays within 215 kB on a
 *  phone (standards section 10). A 1x or 2x phone and every window from 30rem choose as before. */
export const DUSHANBE_SIZES =
  '(min-width: 60rem) 30rem, (min-width: 30rem) calc(100vw - 2rem), 160px'

function dushanbeEntry(source: string): ImageEntry {
  return {
    name: DUSHANBE,
    source,
    rect: null,
    aspect: null,
    widths: DUSHANBE_WIDTHS,
    fallbackWidth: 800,
    sizes: DUSHANBE_SIZES,
    encoders: PHOTO,
    limit: { format: 'avif', width: 800, bytes: PHOTO_LIMIT },
  }
}

/** Every image a build of this configuration serves. */
export function imageEntries(config: SiteConfig): ImageEntry[] {
  const entries = [PORTRAIT, THEATRE, EXAM_ENTRY]
  for (const [slot, state] of Object.entries(config.photos.slots)) {
    if (typeof state !== 'object') continue
    if (slot === 'slot_3') entries.push(frontEntry(state.photo))
    else if (slot === 'slot_4') entries.push(panelEntry(state.photo))
    else entries.push(slotEntry(slot, state.photo))
  }
  const dushanbe = config.photos.dushanbe
  if (dushanbe.consent_confirmed) entries.push(dushanbeEntry(dushanbe.file))
  const box = config.licence.box
  if (box !== null) {
    entries.push(smallEntry('licence-qr', box.qr, 176))
    entries.push(smallEntry('licence-side', box.side, 176))
  }
  return entries
}
