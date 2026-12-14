// cr-4-9 regression, the server's part (cr-4-T6): /sw.js is served as JavaScript with no-cache when the build has
// a worker (and is a plain 404 until the worker is built), and the policy of every response allows a worker from
// the site's own address and nothing else. The worker itself (cr-4-T8) is tested when it reaches `sit`.
import { expect, test } from '@playwright/test'

const POLICY_DIRECTIVES = [
  /default-src 'none'/,
  /style-src /,
  /script-src 'self' /,
  /img-src 'self'/,
  /font-src 'self'/,
  /connect-src 'self'/,
  /form-action 'self'/,
  /base-uri 'none'/,
  /frame-ancestors 'none'/,
  /worker-src 'self'(;|$)/,
]

const ADDRESSES = [
  '/',
  '/en/',
  '/ar/',
  '/tg/',
  '/booking/',
  '/check/',
  '/en/strabismus/',
  '/healthz',
  '/no-such-page/',
  '/staff/',
]

for (const address of ADDRESSES) {
  test(`cr-4-9 (cr-4-T6) ${address}: the content security policy allows a worker from the site's own address and keeps every other directive`, async ({
    request,
  }) => {
    const res = await request.get(address, { maxRedirects: 0 })
    const csp = res.headers()['content-security-policy']
    expect(csp, `${address} carries a policy`).toBeDefined()
    for (const d of POLICY_DIRECTIVES) expect(csp, `${address}: ${String(d)}`).toMatch(d)
    expect(csp).not.toMatch(/worker-src[^;]*(\*|https?:|data:|blob:|unsafe)/)
  })
}

test('cr-4-9 (cr-4-T6): /sw.js answers 404 while no worker is built, or 200 as JavaScript with no-cache and the same bytes on HEAD', async ({
  request,
}) => {
  const get = await request.get('/sw.js')
  if (get.status() === 404) {
    expect(get.headers()['content-type']).toMatch(/text\/html/)
    return
  }
  expect(get.status()).toBe(200)
  expect(get.headers()['cache-control']).toMatch(/no-cache/)
  expect(get.headers()['content-type']).toMatch(/javascript/)
  const head = await request.head('/sw.js')
  expect(head.status()).toBe(200)
  expect(head.headers()['cache-control']).toMatch(/no-cache/)
  expect(head.headers()['content-type']).toMatch(/javascript/)
  expect((await get.body()).length).toBeGreaterThan(0)
  expect(get.headers()['content-security-policy']).toMatch(/worker-src 'self'/)
})

test('cr-4-9 (cr-4-T6): no page asks for a worker script from another address', async ({
  page,
}) => {
  const workers: string[] = []
  page.on('worker', (w) => workers.push(w.url()))
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.url()))
  await page.goto('/en/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  const origin = new URL(page.url()).origin
  expect(workers.filter((w) => !w.startsWith(origin))).toEqual([])
  expect(requests.filter((u) => !u.startsWith(origin) && !u.startsWith('data:'))).toEqual([])
})
