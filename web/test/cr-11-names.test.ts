// cr-11-T16: the name pair and its refusals, from the renderer's components (DS-100, BA-91, BA-92,
// MK-52; the sentences are content/messages.md, "The names on every form").
import type { Lang } from '@clinic/shared'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { EnglishName, NamePair } from '../src/components/name-pair.js'
import type { FormCtx } from '../src/components/form-parts.js'
import { dict } from '../src/i18n/index.js'

const FORMS = ['booking', 'request', 'abroad', 'signup'] as const
const ctx = (lang: Lang, over: Partial<FormCtx> = {}): FormCtx => ({
  lang,
  form: 'booking',
  prefix: 'x',
  values: {},
  errors: [],
  ...over,
})
const pair = (f: FormCtx) => renderToStaticMarkup(createElement(NamePair, { f }))
const english = (f: FormCtx) => renderToStaticMarkup(createElement(EnglishName, { f }))
/** The tag of one field and the text of the error it is described by. */
const field = (html: string, id: string) => {
  const tag = new RegExp(`<input[^>]*id="${id}"[^>]*>`).exec(html)?.[0] ?? ''
  const error = new RegExp(`id="${id}-e"[^>]*>(.*?)</p>`).exec(html)?.[1] ?? ''
  return { tag, error: error.replace(/<[^>]+>/g, '') }
}

describe('cr-11-T16: the name pair', () => {
  it('BA-91, DS-100: each refusal stands beside its own field, on every form and in every language', () => {
    for (const lang of ['fa', 'en', 'ar', 'tg'] as const)
      for (const form of FORMS) {
        const errors = [
          { field: 'first', code: 'chars' },
          { field: 'last', code: 'script' },
        ] as const
        const html = pair(ctx(lang, { form, errors: [...errors] }))
        const words = dict(lang).forms.errors[form] as Record<string, Record<string, string>>
        for (const { field: k, code } of errors) {
          const got = field(html, `x-${k}`)
          expect(got.error, `${lang} ${form} ${k}`).toBe(words[k]?.[code])
          expect(got.error).not.toBe('')
          expect(got.tag).toContain('aria-invalid="true"')
          expect(got.tag).toMatch(new RegExp(`aria-describedby="[^"]*x-${k}-e`))
        }
      }
  })

  it('BA-91: the four refusals are the words of messages.md, in English', () => {
    const { first, last } = dict('en').forms.errors.booking as Record<
      string,
      Record<string, string>
    > as { first: Record<string, string>; last: Record<string, string> }
    expect([first.required, first.chars, last.required, last.script]).toEqual([
      'Enter the first name.',
      'Use only Persian, Arabic or English letters, with no numbers or symbols.',
      'Enter the last name.',
      'Enter both names in the same letters, both Persian or both English.',
    ])
  })

  it('MK-52: only the Tajik form has the hint about letters, and both fields are described by it', () => {
    const html = pair(ctx('tg'))
    expect(html.match(/class="hint"/g)).toHaveLength(1)
    expect(html.match(/aria-describedby="x-first-h"/g)).toHaveLength(2)
    for (const lang of ['fa', 'en', 'ar'] as const) expect(pair(ctx(lang))).not.toContain('hint')
  })

  it('BA-92: only the Persian form offers the English spelling: closed, open when it holds something, away from a Latin name', () => {
    for (const lang of ['en', 'ar', 'tg'] as const) expect(english(ctx(lang))).toBe('')
    const tag = (values: Record<string, string>) =>
      /<details[^>]*>/.exec(english(ctx('fa', { values })))?.[0] ?? ''
    expect(tag({ first: 'مریم' })).not.toMatch(/open|hidden/)
    expect(tag({ first: 'مریم', first_en: 'Maryam' })).toContain('open')
    expect(tag({ first: 'Sample' })).toContain('hidden')
    expect(tag({ first: 'Sample', last_en: 'Adult' })).not.toContain('hidden')
  })
})
