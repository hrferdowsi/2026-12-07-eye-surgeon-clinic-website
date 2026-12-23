// cr-7-sit1-functional-2: a form field named like an Object member (`constructor`, `__proto__`,
// `toString`, `valueOf`) is an ordinary unknown field (openapi.yaml rule 5), so the Worker answers
// as the Node server does for that body, never 500. backend/test/http.test.ts holds the Node side.
// (cr-8-T4) The sign-in case moved from /staff/sign-in/, now a 308, to /sign-in/ and /en/sign-in/.
import { describe, expect, it } from 'vitest'
import { parseForm } from '../src/http/body.js'
import { FORM, SAME, staffWorker } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

const OBJECT_NAMES = ['constructor=a', '__proto__=a', 'toString=a&toString=b', 'valueOf=1']

describe('parseForm (rule 5)', () => {
  it('keeps a field named like an Object member as an own field, and a repeat as a list', () => {
    const fields = parseForm('constructor=a&__proto__=b&toString=c&toString=d&valueOf=1&name=x')
    expect(Object.getPrototypeOf(fields)).toBeNull()
    expect({ ...fields }).toEqual({
      constructor: 'a',
      ['__proto__']: 'b',
      toString: ['c', 'd'],
      valueOf: '1',
      name: 'x',
    })
    expect(Object.keys(fields)).toEqual(['constructor', '__proto__', 'toString', 'valueOf', 'name'])
  })

  it('reads no inherited member: an absent field is undefined', () => {
    const fields = parseForm('')
    for (const name of ['constructor', '__proto__', 'toString', 'valueOf', 'hasOwnProperty']) {
      expect(fields[name], name).toBeUndefined()
    }
  })
})

describe('cr-7-sit1-functional-2: Object member names through the fetch handler', () => {
  // The Node server's answers for these bodies (backend/test/http.test.ts, same bug).
  const PATHS: [string, number][] = [
    ['/booking/', 422],
    ['/request/', 422],
    ['/en/check/', 422],
    // (cr-8-T4) /staff/sign-in/ is a 308 to /sign-in/ (openapi.yaml 1.8.1); sign-in is here now.
    ['/sign-in/', 401],
    ['/en/sign-in/', 401],
  ]
  for (const [url, status] of PATHS) {
    it(`${url}: each body answers ${String(status)}, as Node does, never 500`, async () => {
      const t = await staffWorker(d1())
      for (const payload of OBJECT_NAMES) {
        const res = await t.app.inject({
          method: 'POST',
          url,
          headers: { 'content-type': FORM, ...SAME },
          payload,
        })
        expect(res.statusCode, payload).toBe(status)
      }
      expect(t.logs.join('\n')).not.toMatch(/"status":500/)
    })
  }
})
