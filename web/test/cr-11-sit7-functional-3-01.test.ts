// (bug cr-11-sit7-functional-3-01; R20b, BA-140; openapi Q2) What a phone field is served with, on
// every form that is filled from a stored number, and what it shows after a refusal: with the
// script off, `X_was` alone tells the server which part the person changed.
import {
  DEFAULT_PHONE_RULES,
  callingCodeOf,
  phoneReader,
  type FormValues,
  type RecordDetailsVM,
} from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { phoneShown } from '../src/components/phone-field.js'
import { portalStates } from '../src/fixtures/portal.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import type { WebRenderer } from '../src/renderer-core.js'
import { changedVm } from './support/changed-vm.js'
import { fixtureContent } from './support/content-fixture.js'

const read = phoneReader(DEFAULT_PHONE_RULES)
let renderer: WebRenderer
const config = testConfig('sample')

beforeAll(async () => {
  const tmp = () => mkdtempSync(join(tmpdir(), 'web-phone-was-'))
  const outDir = tmp()
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir,
    contentDir: fixtureContent(join(tmp(), 'content')),
    images: () => [THEATRE],
  })
  renderer = createRenderer(outDir)
})

const served = (html: string, field: string) => {
  const value = (name: string) =>
    new RegExp(`<input\\b(?=[^>]*\\sname="${name}")[^>]*\\svalue="([^"]*)"`).exec(html)?.[1]
  const select = new RegExp(`<select\\b[^>]*name="${field}_country"[\\s\\S]*?</select>`).exec(html)
  return {
    country: /<option value="(\w+)"[^>]*selected=""/.exec(select?.[0] ?? '')?.[1],
    cc: value(`${field}_cc`),
    was: value(`${field}_was`),
  }
}
const withValues = (values: FormValues) => (vm: never) => {
  const x = vm as { form: { values: FormValues } }
  return { ...x, form: { ...x.form, values: { ...x.form.values, ...values } } }
}
const NUMBERS = [
  ['+491511234567', 'DE', '49'],
  ['+9647701112233', 'IQ', '964'],
  ['+12015550111', 'US', '1'],
  ['+989120000011', 'IR', '98'],
  ['+870772123456', 'other', '870'],
] as const

describe('bug cr-11-sit7-functional-3-01: X_was is the country of the stored number', () => {
  const staff = (id: string, page: string, values: FormValues) =>
    portalStaffStates(config, 'en')
      .find((s) => s.id === id)
      ?.render(changedVm(renderer, page, withValues(values))) ?? ''
  it('on every staff form that is filled from one', () => {
    for (const [stored, country, cc] of NUMBERS) {
      const want = { country, cc, was: country }
      const three = { tel: stored, landline: stored, em_tel: stored }
      const record = staff('record-new-desk', 'newPatient', three)
      for (const field of ['tel', 'landline', 'em_tel'])
        expect(served(record, field), `new record ${field}`).toEqual(want)
      for (const [id, page] of [
        ['portal-staff-edit-booking', 'edit'],
        ['portal-staff-edit-request', 'edit'],
        ['portal-staff-booking-request', 'bookingForm'],
      ] as const)
        expect(served(staff(id, page, { tel: stored }), 'tel'), `${id} ${stored}`).toEqual(want)
    }
  })
  it('on the record’s own details', () => {
    const state = portalStaffStates(config, 'en').find((s) => s.id === 'record-details')
    for (const [stored, country, cc] of NUMBERS) {
      const over = { tel: stored, landline: stored, emTel: stored } as Partial<RecordDetailsVM>
      const html =
        state?.render(
          changedVm(renderer, 'record', (vm) => {
            const x = vm as { body: { details: RecordDetailsVM } }
            return { ...x, body: { ...x.body, details: { ...x.body.details, ...over } } }
          }),
        ) ?? ''
      for (const field of ['tel', 'landline', 'em_tel'])
        expect(served(html, field), field).toEqual({ country, cc, was: country })
    }
  })
  it('on the patient’s change request, all three numbers', () => {
    const state = portalStates().find((s) => s.id === 'portal-patient-change')
    for (const [stored, country, cc] of NUMBERS) {
      const over = { tel: stored, landline: stored, emTel: stored } as Partial<RecordDetailsVM>
      const html =
        state?.render(
          changedVm(renderer, 'change', (vm) => {
            const x = vm as { details: RecordDetailsVM }
            return { ...x, details: { ...x.details, ...over } }
          }),
          'en',
        ) ?? ''
      for (const field of ['tel', 'landline', 'em_tel'])
        expect(served(html, field), field).toEqual({ country, cc, was: country })
    }
  })
})

describe('bug cr-11-sit7-functional-3-01: the page after a refusal', () => {
  it('country and code agree, with the part that was not changed brought after the other', () => {
    expect(phoneShown({ country: 'DE', cc: '98', was: 'IR' })).toEqual({
      country: 'DE',
      cc: '49',
      was: 'DE',
    })
    expect(phoneShown({ country: 'DE', cc: '964', was: 'DE' })).toEqual({
      country: 'IQ',
      cc: '964',
      was: 'IQ',
    })
    expect(phoneShown({ country: 'IR', cc: '+999', was: 'IR' }).country).toBe('other')
  })
  it('an empty code and letters come back as sent', () => {
    for (const sent of [
      { country: 'IR', cc: '', was: 'IR' },
      { country: 'IR', cc: 'abc', was: 'IR' },
    ])
      expect(phoneShown(sent)).toEqual(sent)
  })
  it('two parts that disagree, and "another country", come back as sent with `was` naming no country', () => {
    for (const sent of [
      { country: 'IQ', cc: '992', was: 'IR' },
      { country: 'DE', cc: '964', was: 'IR' },
      { country: 'DE', cc: '964', was: 'other' },
      { country: 'other', cc: '870', was: 'IR' },
    ])
      expect(phoneShown(sent)).toEqual({ ...sent, was: 'other' })
  })
  it('no code that the person did not choose is stored after a refusal, whatever was sent', () => {
    const all = ['IR', 'DE', 'IQ', 'US', 'other']
    const codes = ['98', '49', '964', '1', '870']
    const number = '2015550111'
    for (const was of all)
      for (const country of all)
        for (const cc of codes) {
          const page = phoneShown({ country, cc, was })
          // The country alone is changed: its own code, or the form asks again.
          for (const next of all) {
            if (next === page.country || next === 'other') continue
            const got = read({ ...page, country: next, number })
            const at = JSON.stringify({ was, country, cc, next })
            if (got.ok) expect(got.cc, at).toBe(callingCodeOf(next))
            else expect(got.code, at).toBe('mismatch')
          }
        }
  })
  it('whatever one part is changed next, that part counts', () => {
    const all = ['IR', 'DE', 'IQ', 'US', 'KZ', 'CA']
    for (const was of all)
      for (const country of all)
        for (const cc of all.map((c) => callingCodeOf(c) ?? '')) {
          const page = phoneShown({ country, cc, was })
          if (callingCodeOf(page.country) !== page.cc) continue
          const at = JSON.stringify({ was, country, cc })
          for (const next of all) {
            const own = callingCodeOf(next)
            expect(read({ ...page, country: next, number: '2015550111' }), at).toMatchObject({
              cc: own,
            })
            expect(read({ ...page, cc: own ?? '', number: '2015550111' }), at).toMatchObject({
              cc: own,
            })
          }
        }
  })
})
