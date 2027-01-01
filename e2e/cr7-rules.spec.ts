// cr-7: the rules that hold on every path (contracts/openapi.yaml rules 1 to 5, 8, 9 and 15), asked
// over HTTP of whichever server the run starts: the Cloudflare Worker or the Node server.
import { expect, test, type APIResponse } from '@playwright/test'

function secured(res: APIResponse, what: string) {
  const h = res.headers()
  expect(h['content-security-policy'], what).toContain("frame-ancestors 'none'")
  expect(h['content-security-policy'], what).toContain("form-action 'self'")
  expect(h['referrer-policy'], what).toBe('same-origin')
  expect(h['x-content-type-options'], what).toBe('nosniff')
}

test('contract rules 8 and 9: security headers and caching on pages, files, forms and errors', async ({
  request,
}) => {
  const cases: [string, number, RegExp][] = [
    // (cr-11, Q18) `/` differs by visitor: only that visitor's browser may keep it.
    ['/', 200, /^private, no-cache$/],
    ['/fa/', 200, /^no-cache$/],
    ['/en/about/', 200, /^no-cache$/],
    ['/sitemap.xml', 200, /^no-cache$/],
    ['/robots.txt', 200, /^no-cache$/],
    ['/sw.js', 200, /^no-cache$/],
    ['/booking/', 200, /^no-store$/],
    ['/check/', 200, /^no-store$/],
    ['/staff/sign-in/', 200, /^no-store$/],
    ['/no-such-page/', 404, /^no-store$/],
  ]
  for (const [path, status, cache] of cases) {
    const res = await request.get(path)
    expect(res.status(), path).toBe(status)
    secured(res, path)
    expect(res.headers()['cache-control'], path).toMatch(cache)
  }
  const html = await (await request.get('/')).text()
  const asset = /\/assets\/[\w.-]+\.woff2/.exec(html)?.[0]
  expect(asset, 'a font under /assets/').toBeDefined()
  const file = await request.get(asset ?? '')
  expect(file.status()).toBe(200)
  secured(file, 'asset')
  expect(file.headers()['cache-control']).toBe('public, max-age=31536000, immutable')
})

test('contract rules 1 to 4: query ignored, slash added, wrong method, unknown and malformed paths', async ({
  request,
}) => {
  expect((await request.get('/about/?name=x', { maxRedirects: 0 })).status()).toBe(200)

  for (const [from, to] of [
    ['/about', '/about/'],
    ['/en', '/en/'],
    ['/booking', '/booking/'],
  ]) {
    const res = await request.get(from ?? '', { maxRedirects: 0 })
    expect(res.status(), from).toBe(308)
    expect(res.headers().location, from).toBe(to)
  }

  const head = await request.head('/booking/')
  expect(head.status()).toBe(200)
  expect((await head.body()).length).toBe(0)

  for (const path of ['/about/', '/booking/']) {
    const res = await request.fetch(path, { method: 'DELETE' })
    expect(res.status(), path).toBe(405)
    expect(res.headers().allow, path).toContain('GET')
    secured(res, path)
  }
  const postOnly = await request.get('/check/cancel/', { maxRedirects: 0 })
  expect(postOnly.status()).toBe(303)
  expect(postOnly.headers().location).toBe('/check/')

  const english = await request.get('/en/no-such-page/')
  expect(english.status()).toBe(404)
  expect(await english.text()).toContain('lang="en"')
  const persian = await request.get('/no-such-page/')
  expect(await persian.text()).toContain('lang="fa"')

  const malformed = await request.get('/%zz')
  expect(malformed.status()).toBe(400)
  expect(malformed.headers()['x-robots-tag']).toBe('noindex')
  secured(malformed, 'malformed')
})

test('contract rule 5: a POST of another content type is 415, an over-long one 413', async ({
  request,
}) => {
  const json = await request.post('/booking/', { data: { name: 'x' } })
  expect(json.status()).toBe(415)
  const long = await request.post('/check/', { form: { ref: 'x'.repeat(17_000) } })
  expect(long.status()).toBe(413)
})

test('contract rule 15: /healthz answers ok from the database', async ({ request }) => {
  const res = await request.get('/healthz')
  expect(res.status()).toBe(200)
  expect(await res.text()).toBe('ok')
})

// Bug cr-7-sit1-functional-2: a field named like an Object member made the Worker answer 500.
const MEMBER_NAMES = 'constructor=a&__proto__=b&toString=c&toString=d&valueOf=1&hasOwnProperty=e'

test('contract rule 5 (bug cr-7-sit1-functional-2): unknown fields named like Object members are ignored', async ({
  request,
  baseURL,
}) => {
  // Each POST has its own client address, so no per-client limit answers for the parser.
  let client = 0
  const post = (path: string, data: string) =>
    request.post(path, {
      data,
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'x-forwarded-for': `10.77.${String(test.info().workerIndex)}.${String(++client)}`,
        origin: baseURL ?? '',
      },
      maxRedirects: 0,
    })

  for (const [path, status] of [
    ['/booking/', 422],
    ['/request/', 422],
    ['/abroad/request/', 422],
    ['/en/check/', 422],
    // cr-8 (openapi 1.8.1): on the Worker staff sign in at /sign-in/; /staff/sign-in/ answers 308.
    [process.env.E2E_TARGET === 'worker' ? '/sign-in/' : '/staff/sign-in/', 401],
  ] as const) {
    expect((await post(path, '')).status(), `${path}, empty form`).toBe(status)
    const res = await post(path, MEMBER_NAMES)
    expect(res.status(), path).toBe(status)
    secured(res, path)
  }

  // Beside real fields too: the form is read as if the extra ones were not there.
  const pair = 'ref=00000000&tel=09120000999'
  const plain = await post('/check/', pair)
  const extra = await post('/check/', `${pair}&${MEMBER_NAMES}`)
  expect(plain.status()).toBeLessThan(500)
  expect(extra.status()).toBe(plain.status())
  expect(await extra.text()).toBe(await plain.text())
})
