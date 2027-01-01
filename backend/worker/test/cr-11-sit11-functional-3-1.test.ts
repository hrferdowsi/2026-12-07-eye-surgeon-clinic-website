// Bug cr-11-sit11-functional-3-1 (R24, R1b, BA-137): a refused public form comes back with
// "Remember this country" as it was sent, so the corrected send keeps the country. The pages are
// drawn by the real renderer. Test data only.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BODIES, FIXED_NOW, testConfig } from '@clinic/shared/fixtures'
import { createRendererFrom, parseRenderData } from '@clinic/web/renderer'
import { describe, expect, it } from 'vitest'
import { createWorker } from '../src/app.js'
import { encode, type Body } from './helpers/forms.js'
import { FIXTURE_OUT, fixtureManifest, testWorker, useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

async function realPages() {
  const { env } = await testWorker(d1())
  const config = testConfig()
  const manifest = fixtureManifest()
  const renderData = parseRenderData(
    JSON.parse(readFileSync(join(FIXTURE_OUT, 'web-render.json'), 'utf8')),
  )
  const renderer = createRendererFrom({ manifest, config, renderData })
  const worker = createWorker({
    renderer,
    portal: renderer,
    config,
    manifest,
    clock: { now: () => Date.parse(FIXED_NOW) },
    sink: () => undefined,
  })
  return (url: string, body: Body) =>
    worker.fetch(
      new Request(`http://localhost${url}`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: encode(body),
      }),
      env,
    )
}

const TJ = { tel_country: 'TJ', tel_cc: '992', tel_was: 'IR', remember_country: 'on' }
const tick = (html: string): string =>
  /<input[^>]*name="remember_country"[^>]*>/.exec(html)?.[0] ?? ''

describe('bug cr-11-sit11-functional-3-1: the tick after a refusal', () => {
  it.each([
    ['/booking/', BODIES.booking],
    ['/request/', BODIES.request],
    [
      '/abroad/request/',
      { ...BODIES.abroad, first: 'Sample', last: 'Abroad', name: '', country: 'IQ', via: 'call' },
    ],
  ] as [string, Body][])('%s: the 422 page has it checked, and it is kept', async (url, body) => {
    const post = await realPages()
    const refused = await post(url, { ...body, ...TJ, tel: '12' })
    expect(refused.status).toBe(422)
    expect(tick(await refused.text())).toContain('checked')
    const sent = await post(url, { ...body, ...TJ, tel: '901 000 011' })
    expect(sent.status).toBe(303)
    expect(sent.headers.get('set-cookie')).toContain('prefs=1.-.TJ;')
  })

  it('a form sent without the tick comes back without it', async () => {
    const post = await realPages()
    const refused = await post('/booking/', { ...BODIES.booking, tel: '12' })
    expect(refused.status).toBe(422)
    const box = tick(await refused.text())
    expect(box).toContain('remember_country')
    expect(box).not.toContain('checked')
  })
})
