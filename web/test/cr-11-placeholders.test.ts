// (cr-11 cycle 1, item 9) Every function of the contract's Cr11Renderer answers, in Persian and
// English, so the backend can wire its routes before the pages are built; and no page links to
// one that is not built yet.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CoreLang, Cr11Renderer } from '@clinic/shared'
import { PRODUCT_ROOT, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalChrome } from '../src/fixtures/portal.js'
import { THEATRE } from '../src/images/manifest.js'
import { portalDict } from '../src/i18n/portal.js'
import { CR11_PLACES } from '../src/pages/portal/placeholder.js'
import { createRenderer } from '../src/renderer.js'
import type { WebRenderer } from '../src/renderer-core.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-cr11-'))
let r: WebRenderer

beforeAll(async () => {
  const outDir = tmp()
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir,
    states: false,
    contentDir: fixtureContent(join(tmp(), 'content')),
    images: () => [THEATRE],
  })
  r = createRenderer(outDir)
})

/** The contract's functions, by name: the type check fails here when one is added. */
const FUNCTIONS: { [G in keyof Cr11Renderer]: Record<keyof Cr11Renderer[G], true> } = {
  account: { profile: true },
  staff: { days: true, closeDay: true, openDay: true, unlink: true, move: true, hours: true },
  staffPortal: {
    home: true,
    suggest: true,
    linkLogin: true,
    newMessage: true,
    switches: true,
    switchConfirm: true,
  },
  admin: { profile: true, erase: true, sealed: true, sealedRecord: true },
}
const LANGS: CoreLang[] = ['fa', 'en']

/** One function of the renderer, called as the backend does, with only what a placeholder reads. */
const call = (group: keyof Cr11Renderer, name: string, vm: unknown): string => {
  const fn: unknown = Reflect.get(r[group], name)
  if (typeof fn !== 'function') throw new Error(`no renderer ${group}.${name}`)
  return String(Reflect.apply(fn, undefined, [vm]))
}

describe('item 9: a page for every function of Cr11Renderer', () => {
  for (const [group, names] of Object.entries(FUNCTIONS))
    for (const name of Object.keys(names))
      it(`${group}.${name}`, () => {
        for (const lang of LANGS) {
          const g = group as keyof Cr11Renderer
          const chrome = portalChrome(lang, 'admin')
          // built: combo.test.ts (cr-11-T88); cr-11-home.test.ts (cr-11-T38); cr-11-hours.test.ts;
          // cr-11-switches.test.ts (cr-11-T128); cr-11-c8-link-login.test.ts (cr-11-T90);
          // cr-11-c9-relink.test.ts (cr-11-T146);
          // cr-11-c9-move.test.ts (cr-11-T133)
          if (
            [
              'suggest',
              'home',
              'profile',
              'hours',
              'days',
              'closeDay',
              'openDay',
              'newMessage',
              'switches',
              'switchConfirm',
              'linkLogin',
              'unlink',
              'move',
            ].includes(name)
          )
            continue
          const place = Object.entries(CR11_PLACES).find(([k]) => k === name)?.[1]
          const html = call(g, name, { chrome })
          expect(html).toMatch(/^<!doctype html>/i)
          expect(html).toContain(`<html lang="${lang}"`)
          expect(html).toMatch(/<meta name="robots" content="noindex/)
          expect(html).toContain(`<h1>${place?.heading[lang] ?? 'no heading'}</h1>`)
          expect(html).toContain(portalDict(lang).placeholder)
          // chrome only: a page not built yet offers nothing to send of its own
          expect(/<main[\s\S]*<\/main>/.exec(html)?.[0]).not.toMatch(/<(form|a)\b/)
        }
      })
})
