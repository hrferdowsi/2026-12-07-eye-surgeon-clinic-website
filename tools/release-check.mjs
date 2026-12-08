#!/usr/bin/env node
// R5, R14: refuses to pass while the configuration is not ready to publish. Not part of `npm test`.
// Usage: node tools/release-check.mjs [--write-list]   (--write-list regenerates config/TO-CONFIRM.md)
import { writeFileSync } from 'node:fs'
import { readMapDrawing, readYaml, releaseProblems, toConfirmMarkdown } from '@clinic/shared'

const tree = readYaml('config/site.yaml')
if (process.argv.includes('--write-list')) {
  writeFileSync('config/TO-CONFIRM.md', toConfirmMarkdown(tree))
  console.log('wrote config/TO-CONFIRM.md')
  process.exit(0)
}
const problems = releaseProblems(tree, readMapDrawing('config/map-drawing.yaml'))
for (const p of problems) console.error(p)
console.error(
  problems.length ? `release-check: ${String(problems.length)} problems` : 'release-check: ready',
)
process.exit(problems.length ? 1 : 0)
