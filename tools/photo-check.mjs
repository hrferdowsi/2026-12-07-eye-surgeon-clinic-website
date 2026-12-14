#!/usr/bin/env node
// T2, D11, cr-2-T1 and cr-4-T1: content/photos holds exactly the five committed photographs, none
// with metadata (the cr-4 Dushanbe photograph's colour profile was stripped, pixels in sRGB).
// Usage: node tools/photo-check.mjs content/photos
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

const dir = process.argv[2] ?? 'content/photos'
const expected = [
  'building-front.jpg',
  'doctor-panel.jpg',
  'dushanbe-visit.webp',
  'portrait-garden.jpg',
  'theatre.png',
]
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
}
if (problems.length > 0) {
  process.stderr.write(`${problems.join('\n')}\n`)
  process.exit(1)
}
process.stdout.write(`photo-check: ${names.length} photographs, no metadata\n`)
