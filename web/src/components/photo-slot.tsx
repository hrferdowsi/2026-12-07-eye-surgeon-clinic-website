// A photograph slot (design-spec "Photographs", R8): three configured states. A photograph is
// shown through the pipeline; a placeholder is one labelled picture saying what will be there;
// hidden renders nothing.
import type { Lang } from '@clinic/shared'
import type { ReactElement } from 'react'
import { dict, type PhotoSlotName } from '../i18n/index.js'
import type { ImageSet } from '../images/pipeline.js'
import { Picture } from './picture.js'

export type SlotState = 'placeholder' | 'hidden' | { photo: string }

export interface PhotoSlotProps {
  slot: PhotoSlotName
  state: SlotState
  lang: Lang
  /** The pipeline's output for the slot, present when the state is a photograph. */
  image: ImageSet | undefined
}

export function PhotoSlot({ slot, state, lang, image }: PhotoSlotProps): ReactElement | null {
  const t = dict(lang).photoSlot
  if (state === 'hidden') return null
  if (state === 'placeholder' || image === undefined) {
    return (
      <div className="slot-photo" role="img" aria-label={`${t.placeholder}: ${t.what[slot]}`}>
        <b>{t.placeholder}</b>
        <span>{`${t.what[slot]}${lang === 'fa' ? '، ' : ', '}${t.ratio}`}</span>
      </div>
    )
  }
  return (
    <div className="slot-photo slot-photo--set">
      <Picture image={image} alt={t.what[slot]} />
    </div>
  )
}
