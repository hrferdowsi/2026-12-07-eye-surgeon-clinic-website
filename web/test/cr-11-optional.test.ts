// cr-11-T119: required fields first, every optional one in one folded group (R20e, BA-138, DS-160;
// words of content/messages.md, "The optional group, and the likely record").
import type { FieldError, FormValues, Lang } from '@clinic/shared'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { FormCtx } from '../src/components/form-parts.js'
import { OptionalGroup } from '../src/components/optional-group.js'
import { dict } from '../src/i18n/index.js'

const group = (values: FormValues, errors: FieldError[] = []) => {
  const f: FormCtx = { lang: 'en', form: 'booking', prefix: 'b', values, errors }
  const html = renderToStaticMarkup(
    createElement(OptionalGroup, {
      f,
      fields: ['email', 'days'],
      words: ['Optional: email', 'You can leave this closed.'],
      children: 'fields',
    }),
  )
  return /<details[^>]*>/.exec(html)?.[0] ?? ''
}

describe('cr-11-T119: the optional group', () => {
  it('BA-138: closed at first; open with a value or an error in it, and marked as opened by the page', () => {
    expect(group({})).not.toMatch(/open|data-kept/)
    expect(group({ email: '', days: [] })).not.toContain('open')
    expect(group({ first: 'Sara' })).not.toContain('open')
    for (const tag of [
      group({ email: 'a@example.com' }),
      group({ days: ['sat'] }),
      group({}, [{ field: 'email', code: 'invalid' }]),
    ])
      expect(tag).toMatch(/data-kept=""[^>]*open|open=""[^>]*data-kept/)
    expect(group({}, [{ field: 'tel', code: 'invalid' }])).not.toContain('open')
  })

  it('the words are messages.md; Arabic and Tajik name only the fields their form has', () => {
    const line = (lang: Lang) => dict(lang).forms.booking.group
    expect(line('fa')).toEqual([
      'موارد اختیاری: شمارهٔ پرونده، ایمیل، توضیح و …',
      'می‌توانید این بخش را باز نکنید و نوبت بگیرید.',
    ])
    expect(line('en')).toEqual([
      'Optional: patient number, email, note and more',
      'You can leave this closed and still book.',
    ])
    expect(line('ar')[0]).toBe(
      'اخت\u064Aار\u064A: البر\u064Aد الإل\u0643ترون\u064A، ملاحظة وغ\u064Aرها',
    )
    expect(line('tg')[0]).toBe('Ихтиёрӣ: почтаи электронӣ, эзоҳ ва ғайра')
  })
})
