#!/usr/bin/env node
// T2, D11, D30; cr-11-T74, cr-11-T102: content/photos holds exactly these five photographs, byte for
// byte, and none carries metadata. A retired photograph (the building's front, the name sign, the
// earlier portrait), a crop of the portrait, or an original of the user's is refused under any name.
// Usage: node tools/photo-check.mjs content/photos
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

const dir = process.argv[2] ?? 'content/photos'
const EXPECTED = {
  'cliff.jpg': 'cfc9593e8ac3723035f4305f4ca41bd0c50129ebb45babb99a8cae9cf71d1916',
  'dushanbe-visit.webp': 'aca593fbc8123292d0d67ebeedf995987bf76354424cb557cfc9cb254fd48297',
  'exam.png': '3ca933dd64c5fcfc7af6d3b4da6ff90bcec155a08d1bb5bf5c116c45d57efd30',
  'portrait.png': 'a81c38f178f7a668692f7124ebcda5fb95fd46ed262794ddad1f91ee61025458',
  'theatre.png': '2c4f577b13e1acd1b66b7f7dafb4739ad30a41cdaed55922461c6ebac9d2b353',
}
const problems = []
const names = readdirSync(dir)
  .filter((n) => !n.startsWith('.'))
  .sort()
const expected = Object.keys(EXPECTED)
if (names.join() !== expected.join())
  problems.push(`${dir} holds ${names.join(', ')}; expected ${expected.join(', ')}`)
for (const name of names) {
  const bytes = readFileSync(join(dir, name))
  const meta = await sharp(bytes).metadata()
  const found = ['exif', 'icc', 'xmp', 'iptc', 'comments'].filter((key) => meta[key] !== undefined)
  if (found.length > 0) problems.push(`${name}: carries ${found.join(', ')}`)
  if (EXPECTED[name] !== undefined && sha256(bytes) !== EXPECTED[name])
    problems.push(`${name}: not the photograph that was approved (its SHA-256 differs)`)
}
if (problems.length > 0) {
  process.stderr.write(`${problems.join('\n')}\n`)
  process.exit(1)
}
process.stdout.write(`photo-check: ${names.length} photographs, as approved, no metadata\n`)

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}
