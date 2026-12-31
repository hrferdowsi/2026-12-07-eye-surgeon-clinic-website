// Bug cr-11-sit9-functional-2-01 (contract P12): a sign-up with an email, sent again, says the form
// was already used, not that the email is taken. Test data only.
import { describe, expect, it } from 'vitest'
import { encode, row } from './helpers/forms.js'
import { vm } from './helpers/portal.js'
import { FORM, SAME, staffWorker } from './helpers/staff.js'
import { useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

const BODY = { first: 'سارا', last: 'نمونه‌فر', consent: 'on', email: 'sample.again@example.com' }

const signUp = (t: TestWorker, body: Record<string, string>, url = '/sign-up/') =>
  t.app.inject({
    method: 'POST',
    url,
    headers: { 'content-type': FORM, ...SAME },
    payload: encode(body),
  })

describe('cr-11-sit9-functional-2-01: sign-up with an email, sent again (P12)', () => {
  it.each(['/sign-up/', '/en/sign-up/'])(
    '%s answers 409 token_reused and makes nothing',
    async (url) => {
      const t = await staffWorker(d1())
      const body = { ...BODY, form_token: 'signup-again-0001' }
      expect((await signUp(t, body, url)).statusCode).toBe(200)

      expect((await signUp(t, body, url)).statusCode).toBe(409)
      const form = vm(t.calls, 'account.signUp').form
      expect(form.problem).toBe('token_reused')
      expect(form.errors).toEqual([])
      expect(await row(t.db, "SELECT count(*) AS n FROM login WHERE role = 'patient'")).toEqual({
        n: 1,
      })
    },
  )

  it('another form with the same email is told it is taken, and keeps its token', async () => {
    const t = await staffWorker(d1())
    expect((await signUp(t, { ...BODY, form_token: 'signup-again-0002' })).statusCode).toBe(200)

    const other = { ...BODY, form_token: 'signup-again-0003' }
    expect((await signUp(t, other)).statusCode).toBe(422)
    expect(vm(t.calls, 'account.signUp').form.errors).toEqual([{ field: 'email', code: 'taken' }])
    // Back, the address corrected, and sent with the same token: nothing was made with it.
    const corrected = { ...other, email: 'sample.other@example.com' }
    expect((await signUp(t, corrected)).statusCode).toBe(200)
  })
})
