// (cr-11-T118; R1a, D56, architecture 3.11) The language of `/` is the server's choice; the shipped
// `seen` script, run here from its own text in node:vm, only shows the note (DS-33): at `/`, on a
// page that is not Persian, once on a device. The rule itself is tested in shared/ and the Worker.
import { readFileSync, readdirSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { seenScript } from '../src/build/scripts.js'
import { dict } from '../src/i18n/index.js'

class Store {
  constructor(readonly map: Map<string, string>) {}
  getItem(k: string): string | null {
    return this.map.get(k) ?? null
  }
  setItem(k: string, v: string): void {
    this.map.set(k, v)
  }
}
const refused = {
  getItem: () => {
    throw new Error('denied')
  },
  setItem: () => {
    throw new Error('denied')
  },
}

/** Opens one page on a device; returns the classes the script put on <html>. The page's own address
 *  has no `replace`, and there is no `navigator`: the script would throw if it asked for either. */
function open(
  path: string,
  lang: string,
  local: Store | typeof refused = new Store(new Map()),
  session: Store | typeof refused = new Store(new Map()),
): string[] {
  const classes: string[] = []
  runInNewContext(seenScript(), {
    location: { pathname: path },
    document: {
      documentElement: { lang, classList: { add: (c: string) => classes.push(c) } },
    },
    localStorage: local,
    sessionStorage: session,
  })
  return classes
}

describe('cr-11-T118, DS-33: the note at `/`', () => {
  for (const lang of ['en', 'ar', 'tg'])
    it(`${lang} at /: shown once on this device, and what is kept says only that`, () => {
      const local = new Map<string, string>()
      expect(open('/', lang, new Store(local))).toEqual(['autolang'])
      expect([...local]).toEqual([['langNote', '1']])
      expect(open('/', lang, new Store(local))).toEqual([])
    })
  it('never on Persian, and never at an address that names its language', () => {
    const local = new Map<string, string>()
    for (const [path, lang] of [
      ['/', 'fa'],
      ['/fa/', 'fa'],
      ['/en/', 'en'],
      ['/ar/', 'ar'],
      ['/tg/', 'tg'],
    ] as const)
      expect(open(path, lang, new Store(local)), path).toEqual([])
    expect(local.size).toBe(0)
  })
  it('a country that changes after the note was shown does not bring it back', () => {
    const local = new Store(new Map())
    open('/', 'en', local)
    expect(open('/', 'tg', local)).toEqual([])
  })
  it('the hero entrance plays once per visit', () => {
    const session = new Store(new Map())
    expect(open('/en/', 'en', undefined, session)).toEqual([])
    expect(open('/en/', 'en', undefined, session)).toEqual(['seen'])
  })
  it('with storage refused: no note, and nothing throws', () => {
    expect(open('/', 'en', refused, refused)).toEqual([])
  })
})

describe('cr-11-T118: no language is chosen in the browser any more', () => {
  it('no script asks the browser for its languages or its name, or moves the page', () => {
    const scripts = ['seen.js', 'site.js', 'sw.js'].map((f) =>
      readFileSync(new URL(`../src/scripts/${f}`, import.meta.url), 'utf8'),
    )
    for (const js of scripts)
      expect(js).not.toMatch(/navigator\.(?:languages?|userAgent)|location\.replace|crawler/)
  })
  it('cr-11-T121: the scripts store nothing in the browser but the note’s mark and the entrance', () => {
    const files = readdirSync(new URL('../src/scripts/', import.meta.url))
    const kept = files.flatMap((f) =>
      [
        ...readFileSync(new URL(`../src/scripts/${f}`, import.meta.url), 'utf8').matchAll(
          /(?:Storage\.setItem\('(\w+)'|document\.cookie)/g,
        ),
      ].map((m) => m[1] ?? 'a cookie'),
    )
    expect([...new Set(kept)].sort()).toEqual(['langNote', 'seen'])
  })
  it('the note’s words are true whatever the reason was (content/messages.md, cr-11-65)', () => {
    expect(dict('fa').autoNote).toBeNull()
    expect(dict('en').autoNote?.text).toBe(
      'This page opened in English. You can choose another language here.',
    )
    expect(dict('tg').autoNote?.text).toBe(
      'Ин саҳифа бо забони тоҷикӣ кушода шуд. Забони дигарро аз ин ҷо интихоб кунед.',
    )
    // The Arabic is messages.md's; no typed Arabic letters here (R2 scan): its length and its end.
    expect(dict('ar').autoNote?.text).toMatch(/^\S+ \S+ \S+ \S+ \S+ \S+ \S+ \S+ \S+ \S+$/u)
  })
})
