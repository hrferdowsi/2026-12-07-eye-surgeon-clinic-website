// (cr-11-T174; openapi 1.27.17 Q25; R2b, BA-167) A patient's name on a page: the one rule for the
// server and web/. An English page shows the English spelling when both its parts are there; every
// other page, and an English one without a whole spelling, shows the name as typed.
import type { Lang } from './types.js'

export interface PersonNames {
  first: string
  last: string
  firstEn?: string | undefined
  lastEn?: string | undefined
}

const joined = (first: string, last: string): string => `${first} ${last}`.trim()

const spelling = (lang: Lang, p: PersonNames): string => {
  const first = p.firstEn?.trim() ?? ''
  const last = p.lastEn?.trim() ?? ''
  return lang === 'en' && first !== '' && last !== '' ? joined(first, last) : ''
}

export const nameFor = (lang: Lang, p: PersonNames): string =>
  spelling(lang, p) || joined(p.first, p.last)

/** The name as typed, to stand beside `nameFor` where staff choose or confirm one person; '' when
 *  it would only repeat it. */
export const typedBeside = (lang: Lang, p: PersonNames): string => {
  const typed = joined(p.first, p.last)
  return nameFor(lang, p) === typed ? '' : typed
}
