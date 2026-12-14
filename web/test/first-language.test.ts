// (cr-4-T7, architecture 3.8 "Tests", standards 13c) The first-language rule run on the shipped
// script's own text in node:vm, for both values of first_language.persian_if_listed: every row of
// BA-26 and MK-23, the stored choice (BA-28), the crawler guard, BA-27's addresses and the note's
// tab flag (DS-33).
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { seenScript } from '../src/build/scripts.js'

interface Run {
  /** Where `location.replace` was sent, or null for "stayed". */
  moved: string | null
  classes: string[]
  /** The links the script appended to the head (D28: the root's font preload). */
  links: Record<string, string>[]
  local: Map<string, string>
  session: Map<string, string>
}

interface Visit {
  path?: string
  languages?: readonly string[] | undefined
  userAgent?: string
  local?: Record<string, string>
  session?: Record<string, string>
  now?: number
  /** The served font path the build writes in ('' : none). */
  font?: string
}

const NOW = Date.UTC(2026, 11, 14, 9)
const CHROME = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36'
const FONT = '/assets/vazirmatn-nl.0123abcd.woff2'

class Store {
  constructor(readonly map: Map<string, string>) {}
  getItem(k: string): string | null {
    return this.map.get(k) ?? null
  }
  setItem(k: string, v: string): void {
    this.map.set(k, v)
  }
  removeItem(k: string): void {
    this.map.delete(k)
  }
}

function run(flag: boolean, v: Visit = {}): Run {
  const local = new Map(Object.entries(v.local ?? {}))
  const session = new Map(Object.entries(v.session ?? {}))
  const classes = new Set<string>()
  let moved: string | null = null
  const links: Record<string, string>[] = []
  const now = v.now ?? NOW
  runInNewContext(seenScript(flag, v.font ?? FONT), {
    location: {
      pathname: v.path ?? '/',
      replace: (to: string) => {
        moved = to
      },
    },
    navigator: { languages: v.languages, userAgent: v.userAgent ?? CHROME },
    document: {
      documentElement: { classList: { add: (c: string) => classes.add(c) } },
      createElement: () => ({}),
      head: { appendChild: (l: Record<string, string>) => links.push({ ...l }) },
    },
    localStorage: new Store(local),
    sessionStorage: new Store(session),
    Date: { now: () => now },
  })
  return { moved, classes: [...classes], links, local, session }
}

const HOME: Record<string, string | null> = { fa: null, en: '/en/', ar: '/ar/', tg: '/tg/' }

/** Each row: the browser's list (the Accept-Language of BA-26 in its order), the expected home
 *  page with the flag on (true) and off (false). */
const ROWS: readonly {
  row: string
  languages: readonly string[] | undefined
  on: string
  off: string
}[] = [
  { row: 'BA-26 no header', languages: undefined, on: 'fa', off: 'fa' },
  { row: 'BA-26 empty list', languages: [], on: 'fa', off: 'fa' },
  { row: 'BA-26 fa-IR,fa;q=0.9', languages: ['fa-IR', 'fa'], on: 'fa', off: 'fa' },
  { row: 'BA-26 de-DE,fa;q=0.5', languages: ['de-DE', 'fa'], on: 'fa', off: 'fa' },
  { row: 'BA-26 ar-IQ,ar;q=0.9', languages: ['ar-IQ', 'ar'], on: 'ar', off: 'ar' },
  { row: 'BA-26 tg-TJ', languages: ['tg-TJ'], on: 'tg', off: 'tg' },
  { row: 'BA-26 en-GB,en;q=0.9', languages: ['en-GB', 'en'], on: 'en', off: 'en' },
  { row: 'BA-26 en-US,en;q=0.9,fa;q=0.8', languages: ['en-US', 'en', 'fa'], on: 'fa', off: 'en' },
  { row: 'BA-26 ru-RU,ru;q=0.9', languages: ['ru-RU', 'ru'], on: 'en', off: 'en' },
  { row: 'MK-23 fa', languages: ['fa'], on: 'fa', off: 'fa' },
  { row: 'MK-23 en, fa', languages: ['en', 'fa'], on: 'fa', off: 'en' },
  { row: 'MK-23 ar-IQ', languages: ['ar-IQ'], on: 'ar', off: 'ar' },
  { row: 'MK-23 tg', languages: ['tg'], on: 'tg', off: 'tg' },
  { row: 'MK-23 ru', languages: ['ru'], on: 'en', off: 'en' },
  { row: 'MK-23 de', languages: ['de'], on: 'en', off: 'en' },
  { row: 'MK-23 en', languages: ['en'], on: 'en', off: 'en' },
  { row: 'R1a fa-AF', languages: ['fa-AF'], on: 'fa', off: 'fa' },
  { row: 'R1a upper case AR-iq', languages: ['AR-iq'], on: 'ar', off: 'ar' },
]

describe('first language at / (BA-26, MK-23), the shipped script in node:vm', () => {
  for (const flag of [true, false])
    for (const r of ROWS)
      it(`persian_if_listed=${String(flag)}: ${r.row} -> ${flag ? r.on : r.off}`, () => {
        const want = flag ? r.on : r.off
        const got = run(flag, { languages: r.languages })
        expect(got.moved).toBe(HOME[want])
        // The tab flag for the note names the language it moved to, and only when it moved.
        expect(got.session.get('autoLang')).toBe(want === 'fa' ? undefined : want)
        expect(got.local.size, 'nothing is written to local storage').toBe(0)
      })

  it('the flag changes exactly two rows: BA-26 "en-US,en;q=0.9,fa;q=0.8" and MK-23 "en, fa" (Persian when on, English when off)', () => {
    const changed = ROWS.filter((r) => r.on !== r.off).map((r) => r.row)
    expect(changed).toEqual(['BA-26 en-US,en;q=0.9,fa;q=0.8', 'MK-23 en, fa'])
    for (const r of ROWS)
      expect(
        run(true, { languages: r.languages }).moved ===
          run(false, { languages: r.languages }).moved,
        r.row,
      ).toBe(r.on === r.off)
  })

  it('the shipped text carries the flag it was built with, and nothing else differs', () => {
    const on = seenScript(true)
    const off = seenScript(false)
    expect(on).toContain('/*persian_if_listed*/ true')
    expect(off).toContain('/*persian_if_listed*/ false')
    expect(off.replace('/*persian_if_listed*/ false', '/*persian_if_listed*/ true')).toBe(on)
  })
})

describe('(cr-4-performance-p1-1, D28) the root adds its font preload only for a visitor who stays', () => {
  const preload = {
    rel: 'preload',
    as: 'font',
    type: 'font/woff2',
    href: FONT,
    crossOrigin: 'anonymous',
  }

  it('a Persian visitor on `/`: exactly one font preload, the same file, crossorigin', () => {
    expect(run(true, { languages: ['fa-IR', 'fa'] }).links).toEqual([preload])
  })

  it('a crawler on `/` stays and gets the preload too', () => {
    const got = run(true, { languages: ['en-US'], userAgent: 'GoogleOther' })
    expect(got.moved).toBeNull()
    expect(got.links).toEqual([preload])
  })

  for (const languages of [['en-US', 'en'], ['ar-IQ'], ['tg-TJ'], ['ru']])
    it(`a visitor moved away (${languages.join(',')}): no preload`, () => {
      const got = run(true, { languages })
      expect(got.moved).not.toBeNull()
      expect(got.links).toEqual([])
    })

  for (const path of ['/en/', '/ar/', '/tg/'])
    it(`${path} adds nothing (its preload is static)`, () => {
      expect(run(true, { path, languages: ['fa'] }).links).toEqual([])
    })

  it('no font written in: no preload', () => {
    expect(run(true, { languages: ['fa'], font: '' }).links).toEqual([])
  })
})

const stored = (code: unknown, until: unknown) => ({ lang: JSON.stringify({ code, until }) })

describe('the stored choice (BA-28, contract "What the browser keeps")', () => {
  for (const flag of [true, false]) {
    it(`flag ${String(flag)}: a stored Persian keeps an English browser on /, with no note flag`, () => {
      const got = run(flag, { languages: ['en-GB'], local: stored('fa', NOW + 1000) })
      expect(got.moved).toBeNull()
      expect(got.session.has('autoLang')).toBe(false)
    })
    it(`flag ${String(flag)}: a stored Arabic moves a Persian browser to /ar/, with no note flag`, () => {
      const got = run(flag, {
        languages: ['fa-IR'],
        local: stored('ar', NOW + 1000),
        session: { autoLang: 'en' },
      })
      expect(got.moved).toBe('/ar/')
      expect(got.session.has('autoLang')).toBe(false)
    })
  }

  const bad: [string, Record<string, string>][] = [
    ['expired', stored('ar', NOW - 1)],
    ['expiring now', stored('ar', NOW)],
    ['unknown code', stored('ru', NOW + 1000)],
    ['a path as code', stored('/evil/', NOW + 1000)],
    ['no expiry', stored('ar', undefined)],
    ['a string expiry', stored('ar', String(NOW + 1000))],
    ['not JSON', { lang: 'ar' }],
    ['JSON null', { lang: 'null' }],
    ['an array', { lang: '["ar"]' }],
  ]
  for (const [what, local] of bad)
    it(`${what}: ignored and removed; the browser's list decides`, () => {
      const got = run(true, { languages: ['fa'], local })
      expect(got.moved).toBeNull()
      expect(got.local.has('lang')).toBe(false)
    })
})

describe('where the script never moves (MK-22, BA-27, architecture 3.8)', () => {
  const crawlers = [
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0) Chrome/140 Safari/537.36',
    'Mozilla/5.0 (compatible; YandexBot/3.0)',
    'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17 Safari/605.1.15 (Applebot/0.1)',
    'SomeCrawler/1.0',
    'a-spider/2',
    // cr-4-seo-p1-1: fetchers that do not say "bot"
    'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36 (compatible; Google-InspectionTool/1.0;)',
    'Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)',
    'GoogleOther',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GoogleOther) Chrome/140.0 Safari/537.36',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Google-Read-Aloud',
    'Mozilla/5.0 (compatible; Yahoo! Slurp; http://help.yahoo.com/help/us/ysearch/slurp)',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0',
    'chatgpt-user',
  ]
  for (const ua of crawlers)
    it(`a crawler stays on the Persian root: ${ua.slice(0, 50)}`, () => {
      expect(run(true, { languages: ['en-US'], userAgent: ua }).moved).toBeNull()
      expect(
        run(true, { languages: ['ar'], userAgent: ua, local: stored('tg', NOW + 9) }).moved,
      ).toBeNull()
    })

  const browsers = [
    CHROME,
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:140.0) Gecko/20100101 Firefox/140.0',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0',
  ]
  for (const ua of browsers)
    it(`an ordinary browser is still moved (cr-4-seo-p1-1 matches no browser): ${ua.slice(13, 60)}`, () => {
      expect(run(true, { languages: ['en-US'], userAgent: ua }).moved).toBe('/en/')
    })

  for (const path of [
    '/en/',
    '/ar/',
    '/tg/',
    '/office/',
    '/en/strabismus/children/',
    '/strabismus/children/',
  ])
    it(`${path} never moves, whatever the browser or the memory says`, () => {
      for (const languages of [['fa'], ['ar'], ['tg'], ['en'], ['ru']])
        for (const local of [{}, stored('ar', NOW + 9), stored('fa', NOW + 9)])
          expect(run(true, { path, languages, local }).moved).toBeNull()
    })
})

describe('the note (DS-33): a class on <html> before paint, once, only where the root moved', () => {
  it('on the home page the root moved to: the class is set and the tab flag is used up', () => {
    const got = run(true, { path: '/en/', languages: ['en'], session: { autoLang: 'en' } })
    expect(got.classes).toContain('autolang')
    expect(got.session.has('autoLang')).toBe(false)
  })
  it('on another home page, or with no flag, or with a stored choice: no note', () => {
    expect(run(true, { path: '/ar/', session: { autoLang: 'en' } }).classes).not.toContain(
      'autolang',
    )
    expect(run(true, { path: '/en/' }).classes).not.toContain('autolang')
    const withChoice = run(true, {
      path: '/en/',
      session: { autoLang: 'en' },
      local: stored('en', NOW + 9),
    })
    expect(withChoice.classes).not.toContain('autolang')
  })
  it('on the Persian root: never', () => {
    expect(
      run(true, { path: '/', languages: ['fa'], session: { autoLang: 'fa' } }).classes,
    ).not.toContain('autolang')
  })
  it('the hero entrance still plays once per visit', () => {
    expect(run(true, { path: '/en/' }).classes).not.toContain('seen')
    expect(run(true, { path: '/en/', session: { seen: '1' } }).classes).toContain('seen')
  })
  it('with storage refused, the browser list still decides and nothing throws', () => {
    const refuse = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
      removeItem: () => {
        throw new Error('denied')
      },
    }
    let moved = ''
    runInNewContext(seenScript(true), {
      location: { pathname: '/', replace: (to: string) => (moved = to) },
      navigator: { languages: ['ar'], userAgent: CHROME },
      document: {
        documentElement: { classList: { add: () => undefined } },
        createElement: () => ({}),
        head: { appendChild: () => undefined },
      },
      localStorage: refuse,
      sessionStorage: refuse,
      Date,
    })
    expect(moved).toBe('/ar/')
  })
})
