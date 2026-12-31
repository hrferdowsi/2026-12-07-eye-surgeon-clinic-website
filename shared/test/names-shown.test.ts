// (cr-11-T174) openapi Q25; R2b, BA-167: a patient's name on a page. Test data only.
import { describe, expect, it } from 'vitest'
import { nameFor, typedBeside } from '../src/core.js'

const both = { first: 'آرمان', last: 'تستی', firstEn: 'Arman', lastEn: 'Testi' }
const typed = 'آرمان تستی'

describe('nameFor and typedBeside (Q25, BA-167)', () => {
  it('an English page shows the English spelling, the name as typed beside it', () => {
    expect(nameFor('en', both)).toBe('Arman Testi')
    expect(typedBeside('en', both)).toBe(typed)
  })

  it.each(['fa', 'ar', 'tg'] as const)('a page in %s shows the name as typed, once', (lang) => {
    expect(nameFor(lang, both)).toBe(typed)
    expect(typedBeside(lang, both)).toBe('')
  })

  it.each([
    ['no spelling', { firstEn: '', lastEn: '' }],
    ['no field', { firstEn: undefined, lastEn: undefined }],
    ['the first part only', { firstEn: 'Arman', lastEn: '' }],
    ['the last part only', { firstEn: '', lastEn: 'Testi' }],
  ])('English, %s: the name as typed, never one part of each', (_, en) => {
    const person = { first: both.first, last: both.last, ...en }
    expect(nameFor('en', person)).toBe(typed)
    expect(typedBeside('en', person)).toBe('')
  })

  it('a name typed in English is not written twice', () => {
    const same = { first: 'Sara', last: 'Sample', firstEn: 'Sara', lastEn: 'Sample' }
    expect(typedBeside('en', same)).toBe('')
  })

  it('a row from before the name was split has one part', () => {
    expect(nameFor('en', { first: typed, last: '' })).toBe(typed)
  })
})
