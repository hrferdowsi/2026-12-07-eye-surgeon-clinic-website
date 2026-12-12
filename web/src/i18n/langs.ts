// (cr-2-T6, standards 13b) What each of the four languages is, in one place: a choice by language
// is a lookup in a `Record<Lang, …>` here or in the dictionaries, never a two-way branch, so the
// type checker names every place a language must be handled.
import { ALL_LANGS, CORE_LANGS, type CoreLang, type Lang } from '@clinic/shared'

export interface LangInfo {
  dir: 'rtl' | 'ltr'
  /** The language's own name, in its own script (the switch, DS-3). */
  name: string
  /** The page's word for "language", before the current name in the switch's accessible name. */
  languageWord: string
  /** Digits of the page (R2, R41; manager decision 2): Persian on Persian pages, Latin elsewhere. */
  digits: 'persian' | 'latin'
  /** `og:locale`. */
  ogLocale: string
}

export const LANG_INFO: Record<Lang, LangInfo> = {
  fa: { dir: 'rtl', name: 'فارسی', languageWord: 'زبان', digits: 'persian', ogLocale: 'fa_IR' },
  en: { dir: 'ltr', name: 'English', languageWord: 'Language', digits: 'latin', ogLocale: 'en_GB' },
  ar: { dir: 'rtl', name: 'العربية', languageWord: 'اللغة', digits: 'latin', ogLocale: 'ar_IQ' },
  tg: { dir: 'ltr', name: 'Тоҷикӣ', languageWord: 'Забон', digits: 'latin', ogLocale: 'tg_TJ' },
}

/** The switch's fixed order, whatever the page's language (DS-3). */
export const SWITCH_ORDER: readonly Lang[] = ALL_LANGS

export function isCoreLang(lang: Lang): lang is CoreLang {
  return (CORE_LANGS as readonly Lang[]).includes(lang)
}

/** A page that exists only in Persian and English (topics, articles, questions, the call
 *  request). The content loader refuses such a file under ar/ or tg/, and no route serves one,
 *  so reaching this with ar or tg is a programming error, not a fall-back. */
export function coreLang(lang: Lang): CoreLang {
  if (!isCoreLang(lang)) throw new Error(`${lang}: this page exists in Persian and English only`)
  return lang
}

/** The other language of a two-language page (the single word in the header, DS-4). */
export const OTHER_CORE: Record<CoreLang, CoreLang> = { fa: 'en', en: 'fa' }

/** The languages a page exists in, each with its address (the page itself included). Four on a
 *  key page, fa and en on every other page. */
export type Alternates = Partial<Record<Lang, string>>

/** A key page in all four languages. */
export function keyAlternates(href: (lang: Lang) => string): Record<Lang, string> {
  return Object.fromEntries(ALL_LANGS.map((l) => [l, href(l)])) as Record<Lang, string>
}

/** A two-language page. */
export function coreAlternates(href: (lang: CoreLang) => string): Record<CoreLang, string> {
  return Object.fromEntries(CORE_LANGS.map((l) => [l, href(l)])) as Record<CoreLang, string>
}

/** The languages of `alternates` in the switch's order. */
export function langsOf(alternates: Alternates): Lang[] {
  return SWITCH_ORDER.filter((l) => alternates[l] !== undefined)
}
