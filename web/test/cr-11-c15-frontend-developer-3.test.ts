// (bug cr-11-sit8-functional-3-03, MK-60) A patient has a "patient number"; the retired word stands in
// no string of the interface.
import { readFileSync, readdirSync } from 'node:fs'
import { expect, it } from 'vitest'
import { admin2Dict } from '../src/i18n/admin-2.js'

const dir = new URL('../src/i18n/', import.meta.url)

it('bug cr-11-sit8-functional-3-03: the history filter says "Patient number", and no string "record number"', () => {
  expect(admin2Dict('en').audit.patientNo).toBe('Patient number')
  expect(admin2Dict('fa').audit.patientNo).toBe('شمارهٔ پرونده')
  const files = readdirSync(dir).filter((f) => f.endsWith('.ts'))
  expect(files.length).toBeGreaterThan(20)
  expect(files.filter((f) => /record number/i.test(readFileSync(new URL(f, dir), 'utf8')))).toEqual(
    [],
  )
})
