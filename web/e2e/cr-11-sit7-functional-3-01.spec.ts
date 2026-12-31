// (bug cr-11-sit7-functional-3-01; R20b, BA-140; openapi Q2) With the script off, one part changed
// beside a stored number counts, on the first send and after a refusal. The pages are the gallery's
// states with the stored numbers put in; a send is read by the contract's own reader, and a refused
// one comes back drawn with what was sent, as the Worker does.
import {
  changeRequestForm,
  recordForm,
  staffEditForm,
  type FormResult,
  type FormValues,
  type RecordDetailsVM,
} from '@clinic/shared'
import { testConfig } from '@clinic/shared/fixtures'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { portalStates } from '../dist/fixtures/portal.js'
import { portalStaffStates } from '../dist/fixtures/staff.js'
import { createRenderer } from '../dist/renderer.js'
import { changedVm } from '../test/support/changed-vm.js'
import { baseUrl, outDir } from './support/env.js'

type Body = Record<string, string>
type Field = 'tel' | 'landline' | 'em_tel'
type Refused = Extract<FormResult<unknown>, { ok: false }>
const config = testConfig('sample')
/** The gallery's people lack things of their own; only the numbers are of interest here. */
const PERSON = {
  first: 'Sara',
  last: 'Sample',
  em_first: 'Reza',
  em_last: 'Sample',
  nid: '',
  email: 'patient@example.com',
}
const DATA = { tel: 'tel', landline: 'landline', em_tel: 'emTel' } as const
const numbers = (field: Field, stored: string): Partial<RecordDetailsVM> => ({
  tel: null,
  landline: null,
  emTel: null,
  [DATA[field]]: stored,
})
let made: ReturnType<typeof createRenderer> | undefined
const renderer = () => (made ??= createRenderer(outDir('sample')))
const refilled = (refused: Refused | null) =>
  refused === null ? {} : { values: refused.values, errors: refused.errors }

const FORMS: {
  name: string
  fields: Field[]
  draw: (field: Field, stored: string, refused: Refused | null) => string
  read: (body: Body) => FormResult<unknown>
}[] = [
  {
    name: 'the record',
    fields: ['tel', 'landline', 'em_tel'],
    draw: (field, stored, refused) =>
      portalStaffStates(config, 'en')
        .find((s) => s.id === 'record-details')
        ?.render(
          changedVm(renderer(), 'record', (vm) => {
            const x = vm as { body: { details: RecordDetailsVM; form: object } }
            const details = { ...x.body.details, ...numbers(field, stored) }
            const form = { ...x.body.form, ...refilled(refused) }
            return { ...x, body: { ...x.body, details, form } }
          }),
        ) ?? '',
    read: (body) => recordForm(config, body, 'en'),
  },
  {
    name: 'the patient’s change request',
    fields: ['tel', 'landline', 'em_tel'],
    draw: (field, stored, refused) =>
      portalStates()
        .find((s) => s.id === 'portal-patient-change')
        ?.render(
          changedVm(renderer(), 'change', (vm) => {
            const x = vm as { details: RecordDetailsVM; form: object }
            const details = { ...x.details, ...numbers(field, stored) }
            return { ...x, details, form: { ...x.form, ...refilled(refused) } }
          }),
          'en',
        ) ?? '',
    read: (body) => changeRequestForm(config, body, 'en'),
  },
  {
    name: 'the booking’s edit',
    fields: ['tel'],
    draw: (_field, stored, refused) =>
      portalStaffStates(config, 'en')
        .find((s) => s.id === 'portal-staff-edit-booking')
        ?.render(
          changedVm(renderer(), 'edit', (vm) => {
            const x = vm as { form: { values: FormValues } }
            const values = { ...x.form.values, tel: stored }
            return { ...x, form: { ...x.form, values, ...refilled(refused) } }
          }),
        ) ?? '',
    read: (body) => staffEditForm(body, 'booking', false, config),
  },
]

const part = (page: Page, field: Field) => ({
  country: page.locator(`[name="${field}_country"]`),
  code: page.locator(`[name="${field}_cc"]`),
  number: page.locator(`[name="${field}"]`),
  was: page.locator(`[name="${field}_was"]`),
})

/** The form with a stored number, answered here. `send` gives the number it would store, or the
 *  code beside the field. */
async function open(browser: Browser, form: (typeof FORMS)[number], field: Field, stored: string) {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  let last: FormResult<unknown> | null = null
  await page.route('**/*', (route) => {
    const request = route.request()
    if (request.resourceType() !== 'document') return route.continue()
    last = null
    if (request.method() === 'POST')
      last = form.read({
        ...Object.fromEntries(new URLSearchParams(request.postData() ?? '')),
        ...PERSON,
      })
    if (last?.ok) return route.fulfill({ contentType: 'text/html', body: '<p>saved</p>' })
    return route.fulfill({ contentType: 'text/html', body: form.draw(field, stored, last) })
  })
  await page.goto(`${baseUrl('sample')}/en/stored/`)
  // The record's form stands behind "Edit details" until it comes back refused.
  if (await part(page, field).number.isHidden())
    await page.locator('details:has([name=tel]) > summary').click()
  const send = async () => {
    last = null
    await part(page, field).number.press('Enter')
    await expect.poll(() => last !== null).toBe(true)
    await page.waitForLoadState()
    const got = last as unknown as FormResult<Record<string, { e164: string } | null>>
    if (!got.ok) return got.errors
    return got.data[DATA[field]]?.e164 ?? got.data.phone?.e164
  }
  return { page, p: part(page, field), send, close: () => context.close() }
}

for (const form of FORMS)
  for (const field of form.fields) {
    const [iran, want] =
      field === 'landline' ? ['02100001234', '+982100001234'] : ['09120001234', '+989120001234']
    test(`BA-140, script off: beside a stored number the one part that was changed counts (${form.name}, ${field})`, async ({
      browser,
    }) => {
      for (const [stored, country, cc] of [
        ['+491511234567', 'DE', '49'],
        ['+9647701112233', 'IQ', '964'],
        ['+12015550111', 'US', '1'],
      ] as const) {
        // The country alone, back to Iran and to a third one; then the code alone.
        for (const [choose, type, number, result] of [
          ['IR', null, iran, want],
          ['KW', null, '50001234', '+96550001234'],
          [null, '98', iran, want],
          [null, '965', '50001234', '+96550001234'],
          [null, null, '2015550199', `+${cc}2015550199`],
        ] as const) {
          const { p, send, close } = await open(browser, form, field, stored)
          await expect(p.country).toHaveValue(country)
          await expect(p.code).toHaveValue(cc)
          await expect(p.was).toHaveValue(country)
          if (choose !== null) await p.country.selectOption(choose)
          if (type !== null) await p.code.fill(type)
          await p.number.fill(number)
          expect(await send(), `${stored}, ${choose ?? type ?? 'the number alone'}`).toBe(result)
          await close()
        }
      }
      const { p, send, close } = await open(browser, form, field, want)
      await expect(p.was).toHaveValue('IR')
      await p.country.selectOption('KW')
      await p.number.fill('50001234')
      expect(await send()).toBe('+96550001234')
      await close()
    })

    test(`BA-140, script off: a second send after a refusal (${form.name}, ${field})`, async ({
      browser,
    }) => {
      const refused = [{ field, code: 'invalid' }]
      // Germany alone chosen, the number too short: Germany and 49 come back, then each way on.
      for (const [choose, type, number, result] of [
        [null, null, '1511234567', '+491511234567'],
        ['IR', null, iran, want],
        [null, '98', iran, want],
        ['KW', null, '50001234', '+96550001234'],
      ] as const) {
        const { p, send, close } = await open(browser, form, field, want)
        await p.country.selectOption('DE')
        await p.number.fill('12')
        expect(await send()).toEqual(refused)
        await expect(p.country).toHaveValue('DE')
        await expect(p.code).toHaveValue('49')
        await expect(p.number).toHaveValue('12')
        if (choose !== null) await p.country.selectOption(choose)
        if (type !== null) await p.code.fill(type)
        await p.number.fill(number)
        expect(await send(), choose ?? type ?? 'the number alone').toBe(result)
        await close()
      }
      // Two parts that disagree are asked about again, as often as they are sent.
      const { p, send, close } = await open(browser, form, field, '+491511234567')
      await p.country.selectOption('IQ')
      await p.code.fill('992')
      for (let i = 0; i < 2; i++) {
        expect(await send()).toEqual([{ field: `${field}_cc`, code: 'mismatch' }])
        await expect(p.country).toHaveValue('IQ')
        await expect(p.code).toHaveValue('992')
        // (contract 1.27.15) No country explains the two.
        await expect(p.was).toHaveValue('other')
      }
      await p.code.fill('964')
      await p.number.fill('7701112233')
      expect(await send()).toBe('+9647701112233')
      await close()
    })
  }

// The rest of the bug (manager decision 36): Germany and 964 are refused beside each other, then the
// country alone is put back to Iran, and the 964 nobody chose with it must not be stored.
for (const form of FORMS)
  for (const field of form.fields)
    test(`BA-140, script off: after "do not match", one part alone is not enough (${form.name}, ${field})`, async ({
      browser,
    }) => {
      const mismatch = [{ field: `${field}_cc`, code: 'mismatch' }]
      const iran = field === 'landline' ? '02100001234' : '09120001234'
      const { p, send, close } = await open(browser, form, field, `+98${iran.slice(1)}`)
      await p.country.selectOption('DE')
      await p.code.fill('964')
      await p.number.fill(iran)
      expect(await send()).toEqual(mismatch)
      await expect(p.was).toHaveValue('other')
      for (const country of ['IR', 'KW', 'IR']) {
        await p.country.selectOption(country)
        expect(await send(), country).toEqual(mismatch)
        await expect(p.country).toHaveValue(country)
        await expect(p.code).toHaveValue('964')
      }
      await p.code.fill('98')
      expect(await send()).toBe(`+98${iran.slice(1)}`)
      await close()
    })
