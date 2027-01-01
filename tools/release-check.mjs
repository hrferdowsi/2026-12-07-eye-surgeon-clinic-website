#!/usr/bin/env node
// R5, R14, R48: refuses to pass while the configuration is not ready to publish, an Arabic or
// Tajik unit is not reviewed, or a page holds statements the doctor has not confirmed (cr-11-T32).
// Not part of `npm test`.
// Usage: node tools/release-check.mjs [--write-list]   (--write-list regenerates config/TO-CONFIRM.md)
import { writeFileSync } from 'node:fs'
import {
  readMapDrawing,
  readReviews,
  readYaml,
  releaseProblems,
  statementProblems,
  statementUnits,
  toConfirmMarkdown,
  translationProblems,
  translationUnits,
  unreviewed,
} from '@clinic/shared'

const tree = readYaml('config/site.yaml')
const units = translationUnits('.', tree)
const pages = statementUnits('.')
const reviews = readReviews('config/translations-reviewed.yaml')
if (process.argv.includes('--write-list')) {
  writeFileSync(
    'config/TO-CONFIRM.md',
    toConfirmMarkdown(tree, unreviewed(units, reviews), unreviewed(pages, reviews)),
  )
  console.log('wrote config/TO-CONFIRM.md')
  process.exit(0)
}
const problems = [
  ...releaseProblems(tree, readMapDrawing('config/map-drawing.yaml')),
  ...translationProblems(units, reviews),
  ...statementProblems(pages, reviews),
]
for (const p of problems) console.error(p)
console.error(
  problems.length ? `release-check: ${String(problems.length)} problems` : 'release-check: ready',
)
process.exit(problems.length ? 1 : 0)
