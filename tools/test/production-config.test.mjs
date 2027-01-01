// cr-11-T134: the production configuration holds no test switch. A DEV_ variable or FAKE_NOW in
// wrangler.toml or in the deploy workflow would reach the live site. Comments may name them.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from 'yaml'

const read = (name) => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8')
const TEST_ONLY = /\bDEV_[A-Z0-9_]*|\bFAKE_NOW\b/

/** The configuration without its comments: what Wrangler and GitHub actually read. */
const settings = {
  'wrangler.toml': (text) =>
    text.replace(/^((?:[^#"'\n]|"(?:[^"\\\n]|\\.)*"|'[^'\n]*')*)#.*$/gm, '$1'),
  '.github/workflows/deploy.yml': (text) => JSON.stringify(parse(text)),
}

for (const [file, strip] of Object.entries(settings)) {
  test(`${file} holds no DEV_ value and no FAKE_NOW`, () => {
    assert.doesNotMatch(strip(read(file)), TEST_ONLY)
  })
}

test('the check sees a test switch, and passes over a comment', () => {
  const toml = settings['wrangler.toml']
  assert.match(toml('[vars]\nDEV_COUNTRY_HEADER = "x-test-country" # x\n'), TEST_ONLY)
  assert.match(toml('vars = { NOTE = "#", FAKE_NOW = "2026-01-01" }\n'), TEST_ONLY)
  assert.doesNotMatch(toml('# FAKE_NOW and DEV_CLIENT_HEADER are refused\n'), TEST_ONLY)
  const yml = settings['.github/workflows/deploy.yml']
  assert.match(yml('env:\n  DEV_CLIENT_HEADER: x\n'), TEST_ONLY)
  assert.match(
    yml('jobs:\n  d:\n    steps:\n      - run: wrangler deploy --var FAKE_NOW:1\n'),
    TEST_ONLY,
  )
  assert.doesNotMatch(yml('# FAKE_NOW\nname: deploy\n'), TEST_ONLY)
})
