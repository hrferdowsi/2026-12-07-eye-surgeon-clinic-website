// (cr-11-T51; DS-125, MK-63) "Practical questions": the page's body as questions with their
// answers. The page and its `FAQPage` data are both drawn from this list, so they cannot differ.
import type { Lang, SiteConfig, SwitchesVM } from '@clinic/shared/core'
import { dict } from '../i18n/index.js'
import type { Block, Inline } from './markdown.js'
import { prune } from './prune.js'
import { shownPhone, tokenValue } from './tokens.js'

export interface Question {
  id: string
  heading: Inline[]
  answer: Block[]
}

/** The two questions whose answers promise a service that can be switched off, by their ids in
 *  content/<lang>/pages/questions.md. */
const BOOK = 'book'
const CALL_BACK = 'call-back'

const bookByPhone = (lang: Lang): Block => ({
  t: 'p',
  c: [
    { t: 'text', v: `${dict(lang).bookingOff.text}: ` },
    { t: 'token', name: 'office_phone' },
  ],
})

/** One question per `##`, unset values left out (M5); `before`: what stands above the first.
 *  (cr-11-T122; BA-161, MK-86, MK-87) While booking is off in the page's language, the whole answer
 *  to "How do I book?" is the one sentence with the number; while call requests are off, "Can the
 *  office call me?" is not there. */
export function questionsOf(
  blocks: readonly Block[],
  { config, lang, switches }: { config: SiteConfig; lang: Lang; switches?: SwitchesVM },
): { before: Block[]; questions: Question[] } {
  const before: Block[] = []
  const questions: Question[] = []
  for (const b of prune(blocks, config, lang)) {
    if (b.t === 'h2') questions.push({ id: b.id, heading: b.c, answer: [] })
    else (questions.at(-1)?.answer ?? before).push(b)
  }
  const now = questions
    .filter((q) => q.id !== CALL_BACK || switches?.call !== 'off')
    .map((q) =>
      q.id === BOOK && switches?.booking === 'off' ? { ...q, answer: [bookByPhone(lang)] } : q,
    )
  return { before, questions: now }
}

function inlineText(c: readonly Inline[], config: SiteConfig, lang: Lang): string {
  return c
    .map((n) => {
      if (n.t === 'text') return n.v
      if (n.t === 'br') return '\n'
      if (n.t !== 'token') return inlineText(n.c, config, lang)
      const value = tokenValue(n.name, config, lang)
      if (value === null) return ''
      return value.kind === 'text' ? value.text : shownPhone(value, lang)
    })
    .join('')
}

/** The question and the visible answer as plain text, a line for each paragraph and list item. */
export function plainQuestion(
  q: Question,
  config: SiteConfig,
  lang: Lang,
): { name: string; text: string } {
  const lines = q.answer.flatMap((b) => {
    if (b.t === 'ul' || b.t === 'ol') return b.items.map((i) => inlineText(i, config, lang))
    // A pull quote repeats a sentence of the text and is hidden from assistive technology.
    return b.t === 'pull' ? [] : [inlineText(b.c, config, lang)]
  })
  return { name: inlineText(q.heading, config, lang), text: lines.join('\n') }
}
