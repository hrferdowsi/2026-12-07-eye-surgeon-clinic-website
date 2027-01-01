// (cr-11 cycle 1, item 9) Every function of the contract's Cr11Renderer is there for the backend.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Cr11Renderer } from '@clinic/shared'
import { PRODUCT_ROOT, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { THEATRE } from '../src/images/manifest.js'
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

describe('item 9: a page for every function of Cr11Renderer', () => {
  // Each has its own test: every page is built (the last with cr-11-T55, T133 and T146).
  for (const [group, names] of Object.entries(FUNCTIONS))
    for (const name of Object.keys(names))
      it(`${group}.${name}`, () => {
        expect(typeof Reflect.get(r[group as keyof Cr11Renderer], name)).toBe('function')
      })
})
