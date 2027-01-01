// Bug cr-11-sit11-functional-3-1 (R24, BA-137): the values of a refused public form carry the
// "Remember this country" tick when it was sent, and not when it was not. Test data only.
import { describe, expect, it } from 'vitest'
import { abroadForm, bookingForm, requestForm } from '../src/forms.js'
import { BODIES, testConfig } from '../src/fixtures/index.js'
import type { FormBody } from '../src/form-fields.js'
import { signUpForm } from '../src/portal-forms.js'

const config = testConfig()

const FORMS: [string, (body: FormBody) => ReturnType<typeof bookingForm>['values'], FormBody][] = [
  ['booking', (b) => bookingForm(config, b).values, BODIES.booking],
  ['request', (b) => requestForm(config, b).values, BODIES.request],
  ['abroad', (b) => abroadForm(config, b).values, BODIES.abroad],
  ['sign-up', (b) => signUpForm(b, config).values, { tel: '09120000011', consent: 'on' }],
]

describe.each(FORMS)('the %s form, refused', (_, values, body) => {
  // A number that is too short, and no number at all.
  it.each(['12', ''])('carries the tick as sent (number "%s")', (tel) => {
    const refused = { ...body, tel, consent: '' }
    expect(values({ ...refused, remember_country: 'on' }).remember_country).toBe('on')
    expect(values(refused).remember_country).toBeUndefined()
    expect(values({ ...refused, remember_country: '' }).remember_country).toBeUndefined()
  })
})
