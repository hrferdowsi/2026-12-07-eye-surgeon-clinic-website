// cr-11-T74, cr-11-T102 (cr-11-41, cr-11-54, BA-135, BA-156): the photographs in the repository are
// the approved ones, byte for byte. The retired files are not here to be tried, so another picture
// stands in for each.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import sharp from 'sharp'

const PHOTOS = 'content/photos'
const check = (dir) =>
  spawnSync(process.execPath, ['tools/photo-check.mjs', dir], { encoding: 'utf8' })

function withCopy(change) {
  const dir = mkdtempSync(join(tmpdir(), 'photo-check-'))
  cpSync(PHOTOS, dir, { recursive: true })
  return Promise.resolve(change(dir))
    .then(() => check(dir))
    .finally(() => rmSync(dir, { recursive: true, force: true }))
}

test('the committed photographs pass', () => {
  const run = check(PHOTOS)
  assert.equal(run.status, 0, run.stderr)
})

for (const retired of ['building-front.jpg', 'doctor-panel.jpg', 'portrait-garden.jpg'])
  test(`a file named ${retired} is refused`, async () => {
    const run = await withCopy((dir) => cpSync(join(dir, 'cliff.jpg'), join(dir, retired)))
    assert.equal(run.status, 1)
    assert.match(run.stderr, new RegExp(retired))
  })

test('another picture under an approved name is refused, a crop of the portrait included', async () => {
  const run = await withCopy((dir) =>
    sharp(join(PHOTOS, 'portrait.png'))
      .extract({ left: 0, top: 0, width: 1500, height: 1875 })
      .toFile(join(dir, 'portrait.png')),
  )
  assert.equal(run.status, 1)
  assert.match(run.stderr, /portrait\.png: not the photograph that was approved/)
})

test('metadata is named', async () => {
  const run = await withCopy((dir) =>
    sharp(join(PHOTOS, 'cliff.jpg'))
      .withExif({ IFD0: { Make: 'PhoneMaker' } })
      .toFile(join(dir, 'cliff.jpg')),
  )
  assert.equal(run.status, 1)
  assert.match(run.stderr, /cliff\.jpg: carries exif/)
})
