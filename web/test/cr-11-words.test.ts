// cr-11-T84 (cr-11-48, cr-11-61, cr-11-31; MK-74, MK-75, MK-85, DS-140): marketing's words on the built
// home and reading pages in four languages, and none of the retired English in the dictionaries.
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { paths, type Lang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { formatPhone, hoursLine } from '../src/format.js'
import { dict } from '../src/i18n/index.js'
import { THEATRE } from '../src/images/manifest.js'
import { fixtureContent } from './support/content-fixture.js'

const LANGS = ['fa', 'en', 'ar', 'tg'] as const
const config = testConfig('sample')
let out = ''
beforeAll(async () => {
  const tmp = () => mkdtempSync(join(tmpdir(), 'web-words-'))
  out = tmp()
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir: out,
    states: false,
    contentDir: fixtureContent(join(tmp(), 'content')),
    images: () => [THEATRE],
  })
})
const page = (path: string) => readFileSync(join(out, 'public', path, 'index.html'), 'utf8')
const band = (lang: Lang) => {
  const html = page(paths.home(lang))
  const from = html.indexOf('<div class="band ')
  return html.slice(from, html.indexOf('</section>', from)).replaceAll('&#x27;', "'")
}
// Word for word from content/messages.md, "The green booking card (cr-11-48)".
const CARD: Record<Lang, [heading: string, lead: string, hours: string]> = {
  fa: [
    'نوبت خود را آنلاین بگیرید',
    'روز و ساعت را انتخاب کنید؛ نوبتتان همان لحظه ثبت می‌شود. مطب فقط اگر زمان نوبت باید تغییر کند با شما تماس می‌گیرد.',
    'روزها و ساعت‌های مطب: ',
  ],
  en: [
    'Book your visit online',
    'Choose a day and time, and your visit is booked at once. The office will phone only if the time has to change.',
    'Office hours: ',
  ],
  ar: [dict('ar').home.bookHeading, dict('ar').home.bookLead, `${dict('ar').home.bookHours} `],
  tg: [
    'Онлайн ба қабул сабт шавед',
    'Рӯз ва соатро интихоб кунед, қабули шумо дарҳол сабт мешавад. Кабинет танҳо дар сурате занг мезанад, ки вақт бояд тағйир ёбад.',
    'Вақти кори кабинет: ',
  ],
}

describe('cr-11-T84: the booking card (MK-74, DS-140)', () => {
  it('heading, lead, the hours with their words; the seven circles hidden from screen readers', () => {
    for (const lang of LANGS) {
      const html = band(lang)
      const [heading, lead, hours] = CARD[lang]
      expect(html).toContain(`<h2 id="h-book">${heading}</h2>`)
      expect(html).toContain(`<p class="lead">${lead}</p>`)
      expect(html).toContain(`<p>${hours}${hoursLine(config, lang)}</p>`)
      expect(html).toContain('<ol class="week" aria-hidden="true">')
      // One string with the visit panel of the reading pages.
      expect(dict(lang).reading.visitLead).toBe(lead)
    }
  })

  it('MK-85: beside it the sentence, the call link in digits and the second action of the language', () => {
    for (const lang of LANGS) {
      const html = band(lang)
      const t = dict(lang).cant
      expect(html).toContain(`<p>${t.ask} ${t.ways}</p>`)
      expect(html).toContain(`href="tel:${config.office.phone}"`)
      expect(html).toContain(`<bdi dir="ltr">${formatPhone(config.office.phone, lang)}</bdi>`)
      const to =
        lang === 'fa' || lang === 'en' ? paths.request(lang) : `${paths.abroad(lang)}#h-form`
      expect(html).toContain(`<a class="btn btn--line" href="${to}">${t.go}</a>`)
    }
  })
})

describe('cr-11-T84: the English, polished (cr-11-31, MK-75)', () => {
  const dir = fileURLToPath(new URL('../src/i18n/', import.meta.url))
  /** The dictionaries without their comments. */
  const words = readdirSync(dir)
    .filter((f) => f.endsWith('.ts'))
    .map(
      (f) =>
        [
          f,
          readFileSync(join(dir, f), 'utf8').replace(
            /\/\*[\s\S]*?\*\/|^\s*\/\/.*$|\s\/\/ .*$/gm,
            '',
          ),
        ] as const,
    )
  const RETIRED = [
    'Ask to be called',
    'Write the first name',
    'Write the whole',
    'is not right',
    'dministrator',
    'record number',
    'postcode',
    'Did not come',
    'Could have been better',
    'Where you are',
    'The office in short',
    'Still here?',
    'I am continuing',
    'This time is kept for you',
    'Nothing more is needed',
    'Gone in for examination',
    'Close this span',
    'Work as them',
    'Bring the record back',
    'patients abroad',
  ]
  const found = (text: string) => RETIRED.filter((r) => text.includes(r))

  it('no retired wording is left in a dictionary', () => {
    expect(words.flatMap(([f, text]) => found(text).map((r) => `${f}: ${r}`))).toEqual([])
  })

  it('the check itself finds a seeded one', () => {
    expect(found("wrong: 'This code is not right.'")).toEqual(['is not right'])
  })

  it('one field, several fields', () => {
    const summary = dict('en').forms.notice.summary
    expect(summary('1')).toBe('1 field needs your attention')
    expect(summary('3')).toBe('3 fields need your attention')
  })
})
