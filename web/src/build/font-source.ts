// (cr-7-T1) The path on disk of a font file, resolved from its package only when the build reads
// it. Kept out of styles/fonts.ts so the renderer core loads no `node:` module.
import { createRequire } from 'node:module'
import type { FontFile } from '../styles/fonts.js'

const require = createRequire(import.meta.url)

export function fontSource(font: FontFile): string {
  return require.resolve(font.file)
}
