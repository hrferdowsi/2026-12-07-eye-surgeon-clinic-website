#!/usr/bin/env node
// T2, D11, cr-2-T1, cr-4-T1 and cr-5-T1: content/photos holds exactly the six committed photographs, none
// with metadata (the cr-4 Dushanbe photograph's colour profile was stripped, pixels in sRGB). The cr-5
// photographs must have the designer's prepared pixel sizes (design/photos/cr-5/, D30), so a re-copied
// original of the user's (other sizes, unblurred) is refused.
// Usage: node tools/photo-check.mjs content/photos
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

const dir = process.argv[2] ?? 'content/photos'
const expected = [
  'building-front.jpg',
  'doctor-panel.jpg',
  'dushanbe-visit.webp',
  'exam.png',
  'portrait-garden.jpg',
  'theatre.png',
]
/** cr-5-T1: the prepared files' pixel sizes (theatre.png 4:5, exam.png 4:3 with the sign and screen blurred). */
const prepared = { 'theatre.png': [730, 912], 'exam.png': [1126, 845] }
const problems = []
const names = readdirSync(dir)
  .filter((n) => !n.startsWith('.'))
  .sort()
if (names.join() !== expected.join())
  problems.push(`${dir} holds ${names.join(', ')}; expected ${expected.join(', ')}`)
for (const name of names) {
  const m = await sharp(join(dir, name)).metadata()
  const found = ['exif', 'icc', 'xmp', 'iptc', 'comments'].filter((key) => m[key] !== undefined)
  if (found.length > 0) problems.push(`${name}: carries ${found.join(', ')}`)
  const size = prepared[name]
  if (size !== undefined && (m.width !== size[0] || m.height !== size[1]))
    problems.push(
      `${name}: ${String(m.width)} by ${String(m.height)}; only the prepared ${String(size[0])} by ${String(size[1])} file from design/photos/cr-5/ may be committed (D30)`,
    )
}
if (problems.length > 0) {
  process.stderr.write(`${problems.join('\n')}\n`)
  process.exit(1)
}
process.stdout.write(`photo-check: ${names.length} photographs, no metadata\n`)
