// (cr-11-T117) The message box: its four kinds, the hidden first word in each language, the two red
// boxes that are not errors, and no page drawing a box of its own (design-spec "Messages
// (cr-11-59)"; DS-156, DS-157, MK-84).
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Lang } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Notice, Say, StopNotice, type NoticeKind } from '../src/components/notice.js'

const SRC = join(import.meta.dirname, '../src')
const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((f) =>
  /\.(tsx?|css|js)$/.test(f),
)
const read = (f: string) => readFileSync(join(SRC, f), 'utf8')
const html = (el: ReactElement) => renderToStaticMarkup(el)

/** content/messages.md, "The first word of a message". */
const WORDS: Record<Lang, Record<NoticeKind, string>> = {
  fa: {
    information: 'برای اطلاع:',
    success: 'انجام شد:',
    warning: 'هشدار:',
    error: 'خطا:',
  },
  en: { information: 'Information:', success: 'Done:', warning: 'Warning:', error: 'Error:' },
  ar: { information: 'للعلم:', success: 'تم:', warning: 'تنبيه:', error: 'خطأ:' },
  tg: {
    information: 'Маълумот:',
    success: 'Иҷро шуд:',
    warning: 'Огоҳӣ:',
    error: 'Хато:',
  },
}
const LANGS: Lang[] = ['fa', 'en', 'ar', 'tg']
const KINDS: NoticeKind[] = ['information', 'success', 'warning', 'error']
const BOX = {
  information: 'notice',
  success: 'notice notice--ok',
  warning: 'notice notice--warn',
  error: 'notice notice--danger',
}

describe('the message box', () => {
  it('each kind has its class, its own icon and its word, before the text, in each language', () => {
    for (const lang of LANGS) {
      const icons = new Set<string>()
      for (const kind of KINDS) {
        const box = html(
          <Notice lang={lang} kind={kind}>
            <p>TEXT</p>
          </Notice>,
        )
        expect(box).toMatch(new RegExp(`^<div class="${BOX[kind]}"><svg`))
        expect(box).toContain(`<span class="vh">${WORDS[lang][kind]} </span><div class="stack-s">`)
        icons.add(/<svg[\s\S]*?<\/svg>/.exec(box)?.[0] ?? '')
      }
      expect(icons.size).toBe(4)
    }
  })
  it('the allergy line has the triangle and no added word; the last step of merging says "Warning"', () => {
    const icon = (s: string) => /<svg[\s\S]*?<\/svg>/.exec(s)?.[0]
    const warning = html(
      <Notice lang="en" kind="warning">
        x
      </Notice>,
    )
    const allergy = html(
      <StopNotice lang="en" kind="allergy">
        Allergy: penicillin.
      </StopNotice>,
    )
    const last = html(
      <StopNotice lang="fa" kind="last">
        x
      </StopNotice>,
    )
    for (const box of [allergy, last]) {
      expect(box).toContain('notice notice--danger')
      expect(icon(box)).toBe(icon(warning))
    }
    expect(allergy).not.toContain('class="vh"')
    expect(last).toContain('<span class="vh">هشدار: </span>')
  })
  it('a message beside a control: its class, icon and word', () => {
    expect(html(<Say lang="en">x</Say>)).toMatch(/^<p class="say"><svg.*Information: </)
    expect(
      html(
        <Say lang="en" kind="success">
          x
        </Say>,
      ),
    ).toMatch(/^<p class="say say--ok"><svg.*Done: </)
    expect(
      html(
        <Say lang="en" kind="warning">
          x
        </Say>,
      ),
    ).toMatch(/^<p class="say say--warn".*Warning: </)
  })
})

describe('one message box in web/src', () => {
  it('the old classes and the old alert icon are gone', () => {
    expect(files.length).toBeGreaterThan(100)
    for (const f of files) expect(read(f), f).not.toMatch(/notice--(key|note)|name="alert"/)
  })
  it('no page writes the box itself: components/notice.tsx alone does', () => {
    const own = files.filter((f) => /className=(\{?["'`])notice\b/.test(read(f)))
    expect(own).toEqual([join('components', 'notice.tsx')])
  })
  it('the drawing of a box is in parts.css alone, which every stylesheet has', () => {
    const drawn = files.filter((f) => f.endsWith('.css') && /^\.notice(--\w+)? \{/m.test(read(f)))
    expect(drawn).toEqual([join('styles', 'parts.css')])
  })
})
