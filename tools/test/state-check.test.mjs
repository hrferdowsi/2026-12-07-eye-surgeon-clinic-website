// (cr-11-T149) Each rule of tools/state-check.mjs: a fault planted in a small built site is named
// with its file and state.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { SWITCH_ROWS } from '@clinic/shared/core'
import {
  FOOTER_LINK,
  FORBIDDEN,
  PRIVACY_OPENING,
  SENTENCES,
  checkStates,
  readPage,
  statesFor,
} from '../state-check.mjs'

const LANGS = ['fa', 'en', 'ar', 'tg']
const PHONE = '+98 21 2284 5812'
const prefix = (l) => (l === 'fa' ? '' : `/${l}`)
const fill = (s) => s.replace('{phone}', PHONE).replace('{hours}', 'Saturday, 16:00 to 19:30')

/** A page of the site as it should be, in state `code` ('' is the normal one). */
function page(lang, kind, code) {
  const p = prefix(lang)
  const words = SENTENCES[lang]
  const off = (letter) => code.includes(letter)
  const normal = (letter) =>
    off(letter) ? '' : (FORBIDDEN[letter][lang] ?? []).map((phrase) => `<p>${phrase}</p>`).join('')
  const said = Object.entries(words)
    .filter(([row]) => off(row[2]) && row[0] !== 'D' && !row.endsWith('form is on'))
    .map(([, s]) => `<p>${fill(s)}</p>`)
    .join('')
  let main = `<h1>${kind}</h1>${normal('b')}${normal('c')}${normal('a')}${said}`
  if (lang === 'fa' || lang === 'en')
    main += off('c') ? '' : `<p><a href="${p}/request/">call</a></p>`
  if (kind === 'abroad' && !off('a'))
    main += `<p><a href="#h-form">to the form</a></p><form action="${p}/abroad/request/"><input name="first"><button type="submit">go</button></form>`
  let ld = ''
  if (kind === 'questions') {
    const questions = [
      ['book', 'How?', off('b') ? fill(words['D.b:"How do I book?"']) : 'Online.'],
      ...(off('c') ? [] : [['call-back', 'Call?', 'Yes.']]),
    ]
    main += `<ul>${questions
      .map(
        ([id, name, text]) =>
          `<li><details><summary><h2>${name}</h2><svg><path d="M1"></path></svg></summary><div id="${id}" class="prose"><p>${text}</p></div></details></li>`,
      )
      .join('')}</ul>`
    const data = {
      '@type': ['WebPage', 'FAQPage'],
      mainEntity: questions.map(([, name, text]) => ({
        name,
        acceptedAnswer: { text },
      })),
    }
    ld = `<script type="application/ld+json">${JSON.stringify(data)}</script>`
  }
  const foot = off('a') ? FOOTER_LINK[lang] : 'Ask'
  return `<!DOCTYPE html><html><head><title>${kind}</title>${ld}</head><body><main>${main}</main><footer><ul><li><span>${off('a') ? fill(words['C.a:footer']).replace(FOOTER_LINK[lang], '') : ''}<a href="${p}/abroad/">${foot}</a></span></li></ul></footer></body></html>`
}

const dirs = []
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })))

/** A small build that passes, then changed by `edit(files, manifest)`; the findings. */
function check(edit = () => {}) {
  const files = {}
  const pages = []
  for (const lang of LANGS)
    for (const kind of [
      'home',
      'abroad',
      ...(lang === 'fa' || lang === 'en' ? ['questions'] : []),
    ]) {
      const path = `${prefix(lang)}/${kind}/`
      pages.push({ lang, path, type: kind })
      files[`public${path}index.html`] = page(lang, kind, '')
      for (const code of statesFor(SWITCH_ROWS, lang))
        files[`public/_state/${code}${path}index.html`] = page(lang, kind, code)
    }
  const manifest = {
    publicDir: 'public',
    pages,
    states: Object.fromEntries(LANGS.map((l) => [l, statesFor(SWITCH_ROWS, l)])),
  }
  edit(files, manifest)
  const out = mkdtempSync(join(tmpdir(), 'state-check-'))
  dirs.push(out)
  files['manifest.json'] = JSON.stringify(manifest)
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(out, path)), { recursive: true })
    writeFileSync(join(out, path), body)
  }
  return checkStates(out, SWITCH_ROWS).findings
}

/** Plants `html` before </main> of one file. */
const plant = (file, html) =>
  check((files) => {
    assert.ok(files[file], file)
    files[file] = files[file].replace('</main>', `${html}</main>`)
  })

/** One finding names the state, the file and the fault. */
function named(findings, state, file, fault) {
  assert.ok(
    findings.some((f) => f.startsWith(`state ${state}: ${file}: `) && f.includes(fault)),
    `no "${fault}" for ${file} in ${state}:\n${findings.join('\n')}`,
  )
}

test('the states are those of the list of services', () => {
  assert.deepEqual(statesFor(SWITCH_ROWS, 'fa').sort(), ['a', 'b', 'ba', 'bc', 'bca', 'c', 'ca'])
  assert.deepEqual(statesFor(SWITCH_ROWS, 'tg').sort(), ['a', 'b', 'ba'])
})

test('a site that keeps the rules has no finding', () => {
  assert.deepEqual(check(), [])
})

test('a missing and an extra set, state file and language are named', () => {
  const findings = check((files, manifest) => {
    manifest.states.ar = ['b', 'a', 'x']
    delete files['public/_state/ba/tg/home/index.html']
    files['public/_state/bz/en/home/index.html'] = '<p></p>'
    manifest.pages.push({ lang: 'de', path: '/de/', type: 'home' })
  })
  named(findings, 'ba', 'manifest.json', 'the states of ar lack it')
  named(findings, 'x', 'manifest.json', 'does not give')
  named(findings, 'ba', '_state/ba/tg/home/index.html', 'missing')
  named(findings, 'bz', '_state/bz/en/home/index.html', 'not a page of the manifest')
  named(findings, 'normal', 'manifest.json', 'does not have: de')
})

test('booking off: a promise of a booking at once, in every language', () => {
  for (const lang of LANGS) {
    const file = `_state/b${prefix(lang)}/home/index.html`
    const phrase = FORBIDDEN.b[lang][0]
    named(plant(`public/${file}`, `<p>x ${phrase}.</p>`), 'b', file, 'promises that a visit')
  }
})

test('calls off: the privacy page may say what a call request holds, and nothing more (cr-11-T62)', () => {
  const opening = `<p>${PRIVACY_OPENING.text}your name.</p>`
  const add = (kind, words) =>
    check((files, manifest) => {
      const normal = manifest.pages.find((p) => p.lang === 'en' && p.path === '/en/home/')
      const path = `/en/${kind}/`
      if (kind !== 'home') manifest.pages.push({ ...normal, path })
      for (const file of Object.keys(files).filter((f) => f.endsWith('en/home/index.html')))
        files[file.replace('en/home/', `en/${kind}/`)] = files[file].replace(
          '</main>',
          `${words}</main>`,
        )
    }).filter((f) => f.includes('offers a call request'))
  assert.deepEqual(add('privacy', opening), [])
  assert.notDeepEqual(add('privacy', '<p>You can request a call.</p>'), [])
  assert.notDeepEqual(add('privacy', opening.replace('your name', 'or request a call')), [])
  assert.notDeepEqual(add('home', opening), [])
})

test('booking off: another answer to "How do I book?"', () => {
  const findings = check((files) => {
    const file = 'public/_state/b/en/questions/index.html'
    files[file] = files[file].replaceAll('call the office', 'try later')
  })
  named(findings, 'b', '_state/b/en/questions/index.html', 'not the one sentence')
})

test('call requests off: a link, a form, the question and the words of the offer', () => {
  const file = '_state/c/en/home/index.html'
  const path = `public/${file}`
  named(plant(path, '<a href="/en/request/#h">x</a>'), 'c', file, 'links to the request page')
  named(plant(path, '<form action="/en/request/"></form>'), 'c', file, 'asks for a call')
  named(plant(path, '<div id="call-back"></div>'), 'c', file, '#call-back')
  named(plant(path, '<p>Request a call</p>'), 'c', file, 'offers a call request')
  named(
    plant('public/_state/c/home/index.html', '<p>درخواست تماس بدهید</p>'),
    'c',
    '_state/c/home/index.html',
    'offers a call request',
  )
})

test('abroad form off: a field, a link to the form and the words, in every language', () => {
  for (const lang of LANGS) {
    const p = prefix(lang)
    const file = `_state/a${p}/abroad/index.html`
    const path = `public/${file}`
    named(plant(path, '<textarea name="note"></textarea>'), 'a', file, 'has a form field')
    named(plant(path, '<button type="submit">x</button>'), 'a', file, 'has a form field')
    named(plant(path, `<a href="${p}/abroad/#h-form">x</a>`), 'a', file, 'links to the abroad form')
    named(plant(path, `<p>${FORBIDDEN.a[lang][0]}</p>`), 'a', file, 'something can be sent')
  }
})

test("abroad form off: the footer's line must be there", () => {
  for (const lang of LANGS) {
    const file = `_state/a${prefix(lang)}/home/index.html`
    const findings = check((files) => {
      files[`public/${file}`] = files[`public/${file}`].replace(/<footer>.*<\/footer>/, '')
    })
    named(findings, 'a', file, 'the footer lacks the line')
  }
})

test('FAQPage data that is not the visible questions, in a state and in the normal page', () => {
  for (const [state, file] of [
    ['normal', 'en/questions/index.html'],
    ['c', '_state/c/en/questions/index.html'],
  ]) {
    const findings = check((files) => {
      const path = `public/${file}`
      files[path] = files[path].replace('"name":"How?"', '"name":"Why?"')
    })
    named(findings, state, file, 'FAQPage data differs')
  }
  const findings = check((files) => {
    const path = 'public/questions/index.html'
    files[path] = files[path].replace(
      '</ul></main>',
      '<li><details><summary><h2>More</h2></summary><div class="prose"><p>x</p></div></details></li></ul></main>',
    )
  })
  named(findings, 'normal', 'questions/index.html', 'FAQPage data differs')
})

test('(BA-160) a claim of its own: off everywhere, no time free, on elsewhere', () => {
  const arabic = { ar: '<p>يمكنك الحجز بالفارسية.</p>' }
  const claims = [
    ['b', 'en', '<p>Online booking is not available anywhere.</p>'],
    ['b', 'fa', '<p>هیچ زمان خالی نیست.</p>'],
    ['b', 'ar', arabic.ar],
    ['a', 'tg', '<img alt="Ба форсӣ фиристед" src="x">'],
    // Marketing's sentence for another state: booking is not what is off here.
    ['c', 'en', `<p>${SENTENCES.en['A.b:card sentence']}</p>`],
  ]
  for (const [code, lang, html] of claims) {
    const file = `_state/${code}${prefix(lang)}/home/index.html`
    named(plant(`public/${file}`, html), code, file, 'BA-160')
  }
})

test('the second action of table A is refused while the form is off', () => {
  const file = '_state/ba/ar/home/index.html'
  const sentence = SENTENCES.ar['A.b:second action, while the form is on']
  named(plant(`public/${file}`, `<p>${sentence}</p>`), 'ba', file, 'BA-160')
})

test('a watched phrase that no normal page says any more fails', () => {
  const findings = check((files) => {
    for (const path of Object.keys(files))
      files[path] = files[path].replaceAll('booked at once', 'booked')
  })
  named(findings, 'normal', 'tools/state-check.mjs', '"booked at once" any more')
})

test('a page is read with its entities, buttons and drawings', () => {
  const p = readPage(
    '<main><p>Can&#x27;t &amp; <a href="/x/">won&#39;t</a></p><div><a class="btn" href="/y/"><svg><path></path></svg>Go</a></div><!-- no --><script>var a = "<p>no</p>"</script></main>',
  )
  assert.deepEqual(p.shown, ["Can't & won't", 'Go'])
})

test('CI and npm test run the check after the build', () => {
  const root = new URL('../../', import.meta.url)
  const { scripts } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))
  assert.equal(scripts['check:states'], 'node tools/state-check.mjs')
  assert.match(scripts['test:built'], /npm run build && .*npm run check:states/)
  assert.match(scripts['test:static'], /test:built/)
  assert.match(
    readFileSync(new URL('.github/workflows/ci.yml', root), 'utf8'),
    /run: npm run test:built/,
  )
})
