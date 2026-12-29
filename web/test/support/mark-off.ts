// (cr-11-T97) The sample configuration with one value changed: `identity.mark` is false.
import { readFileSync, writeFileSync } from 'node:fs'
import { writeConfig } from '@clinic/shared/fixtures'

/** Writes it into `dir` and returns its path (for SITE_CONFIG). */
export function writeMarkOffConfig(dir: string): string {
  const path = writeConfig(dir, 'sample')
  const text = readFileSync(path, 'utf8')
  const off = text.replace('\n  mark:\n    value: true\n', '\n  mark:\n    value: false\n')
  if (off === text) throw new Error('the configuration has no identity.mark to switch off')
  writeFileSync(path, off)
  return path
}
