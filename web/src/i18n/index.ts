import type { CoreLang, Lang } from '@clinic/shared/core'
import { ar } from './ar.js'
import { en } from './en.js'
import { fa } from './fa.js'
import { tg } from './tg.js'
import type { Dict, KeyDict } from './types.js'

export type { BuildingSlot, Dict, KeyDict, PageText } from './types.js'

const DICTS: Record<Lang, KeyDict> = { fa, en, ar, tg }
const CORE: Record<CoreLang, Dict> = { fa, en }

/** The dictionary of a page in any of the four languages (key pages, booking, check, abroad). */
export function dict(lang: Lang): KeyDict {
  return DICTS[lang]
}

/** The whole dictionary of a Persian or English page: topics, articles, the call request. */
export function coreDict(lang: CoreLang): Dict {
  return CORE[lang]
}
