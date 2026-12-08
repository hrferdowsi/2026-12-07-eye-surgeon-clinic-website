import type { Lang } from '@clinic/shared'
import { en } from './en.js'
import { fa } from './fa.js'
import type { Dict } from './types.js'

export type { Dict, PhotoSlotName } from './types.js'

const DICTS: Record<Lang, Dict> = { fa, en }

export function dict(lang: Lang): Dict {
  return DICTS[lang]
}

export function otherLang(lang: Lang): Lang {
  return lang === 'fa' ? 'en' : 'fa'
}
