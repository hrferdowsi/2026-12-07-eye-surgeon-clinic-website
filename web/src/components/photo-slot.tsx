// A building photograph on the office page (cr-2-2, cr-2-4c; design-spec S5 and "Photographs",
// DS-15): set and shown with its caption, or not set and absent. It never draws a placeholder.
import type { Lang } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { dict, type BuildingSlot } from '../i18n/index.js'
import type { ImageSet } from '../images/pipeline.js'
import { Picture } from './picture.js'

export interface BuildingShotProps {
  slot: BuildingSlot
  lang: Lang
  /** The doctor's name in the page's language, for the panel's alternative text. */
  name: string
  /** The pipeline's output for the slot; undefined when the slot holds no photograph. */
  image: ImageSet | undefined
}

export function BuildingShot({ slot, lang, name, image }: BuildingShotProps): ReactElement | null {
  if (image === undefined) return null
  const t = dict(lang).building[slot]
  return (
    <figure className={`shot shot--${slot === 'slot_3' ? 'front' : 'panel'}`}>
      <Picture image={image} alt={t.alt(name)} />
      <figcaption>{t.caption}</figcaption>
    </figure>
  )
}
