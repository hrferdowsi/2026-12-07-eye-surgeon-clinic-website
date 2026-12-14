// cr-4-T15 (R15b, R15c; BA-32 to BA-34, MK-25, MK-26, DS-39 to DS-41): the `{{dushanbe_*}}`
// tokens, the Dushanbe section and panel, and the photograph's two states.
import { configTree, testConfig } from '@clinic/shared/fixtures'
import { parseConfig, type Lang } from '@clinic/shared'
import { describe, expect, it } from 'vitest'
import { parseBody } from '../src/content/markdown.js'
import { prune } from '../src/content/prune.js'
import { tokenValue } from '../src/content/tokens.js'
import { formatPhoneIntl } from '../src/format.js'

const sample = testConfig('sample')
const filled = testConfig('filled')

describe('cr-4-T15 tokens', () => {
  it('the four tokens are known, so the abroad files load', () => {
    const { problems } = parseBody(
      '{{dushanbe_place}} {{dushanbe_address}} {{dushanbe_phone}}\n\n{{dushanbe_days}}\n',
    )
    expect(problems).toEqual([])
  })

  it('an unknown dushanbe token still fails', () => {
    expect(parseBody('{{dushanbe_fax}}\n').problems).toEqual(['unknown token {{dushanbe_fax}}'])
  })

  it('place and address in the page language; the phone is international, Persian digits on fa', () => {
    for (const lang of ['fa', 'en', 'ar', 'tg'] as const) {
      expect(tokenValue('dushanbe_address', sample, lang)).toEqual({
        kind: 'text',
        text: sample.dushanbe.address[lang],
      })
      expect(tokenValue('dushanbe_place', sample, lang)).toEqual({
        kind: 'text',
        text: sample.dushanbe.place?.[lang],
      })
      expect(tokenValue('dushanbe_phone', sample, lang)).toEqual({
        kind: 'phone',
        e164: '+992446400102',
        international: true,
      })
    }
    expect(formatPhoneIntl('+992446400102', 'en')).toBe('+992 44 640 0102')
    expect(formatPhoneIntl('+992446400102', 'tg')).toBe('+992 44 640 0102')
    expect(formatPhoneIntl('+992446400102', 'fa')).toBe('+۹۹۲ ۴۴ ۶۴۰ ۰۱۰۲')
  })

  it('days unset: the paragraph is left out; set: it stays', () => {
    const { blocks } = parseBody('A.\n\n{{dushanbe_days}}\n\nB.\n')
    expect(sample.dushanbe.days).toBeNull()
    expect(prune(blocks, sample, 'en')).toHaveLength(2)
    expect(prune(blocks, filled, 'en')).toHaveLength(3)
    expect(tokenValue('dushanbe_days', filled, 'en')).toEqual({
      kind: 'text',
      text: filled.dushanbe.days?.en,
    })
  })

  it('place unset: a paragraph naming it is left out', () => {
    const tree = configTree('sample') as { dushanbe: { place: { value: unknown } } }
    tree.dushanbe.place.value = null
    const config = parseConfig(tree, 'place unset')
    const { blocks } = parseBody('At {{dushanbe_place}}.\n\n{{dushanbe_address}}\n')
    const lang: Lang = 'en'
    expect(prune(blocks, config, lang)).toHaveLength(1)
  })
})
