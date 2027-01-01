import type { CoreLang, Lang } from '@clinic/shared/core'
import { ar } from './ar.js'
import { en } from './en.js'
import { fa } from './fa.js'
import { tg } from './tg.js'
import type { Dict, DushanbeLang, DushanbeWords, KeyDict } from './types.js'

export type { Dict, DushanbeLang, KeyDict, PageText } from './types.js'

const DICTS: Record<Lang, KeyDict> = { fa, en, ar, tg }
const CORE: Record<CoreLang, Dict> = { fa, en }

const DUSHANBE: Record<DushanbeLang, { dushanbe: DushanbeWords }> = { en, ar, tg }

/** The dictionary of a page in any of the four languages (key pages, booking, check, abroad). */
export function dict(lang: Lang): KeyDict {
  return DICTS[lang]
}

/** The whole dictionary of a Persian or English page: topics, articles, the call request. */
export function coreDict(lang: CoreLang): Dict {
  return CORE[lang]
}

/** (cr-11-T85) The words about his practice in Dushanbe; none are written in Persian. */
export function dushanbeWords(lang: DushanbeLang): DushanbeWords {
  return DUSHANBE[lang].dushanbe
}

export function tellsOfDushanbe(lang: Lang): lang is DushanbeLang {
  return lang in DUSHANBE
}
