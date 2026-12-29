#!/usr/bin/env node
// (cr-11-T149; architecture section 10, item 42) Reads every built page in every state of the
// online services. Usage: node tools/state-check.mjs [OUT_DIR] (default $OUT_DIR, then `out`),
// after the build. Exits 1 and prints one line per finding: the state, the file, the fault.
//
// It reads only the files. What a state must not offer is found by links, form fields and the
// sentences below, copied from content/messages.md (its tables A to C are named by row) and from
// the text of the normal state. The code that draws the pages is not asked; the one import is the
// list of services, which says which states there must be.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

/** A state's letter and the public row it turns off; a state's code has them in this order. */
export const LETTERS = [
  ['b', 'booking.public'],
  ['c', 'call.public'],
  ['a', 'abroad.public'],
]

/** The states a language has, from the rows of the list of services (SWITCH_ROWS). */
export function statesFor(rows, lang) {
  let codes = ['']
  for (const [letter, key] of LETTERS)
    if (rows.some((r) => r.key === key && r.langs.includes(lang)))
      codes = codes.flatMap((c) => [c, c + letter])
  return codes.filter((c) => c !== '')
}

// ---------- marketing's words ----------

/** What a state may say that the normal page does not: content/messages.md, "Online services
 *  switched off". {phone} is a telephone number, {hours} the office's days and hours. A row is
 *  named `table.letter of the state:where it stands in the table`. */
export const SENTENCES = {
  fa: {
    'A.b:card heading': 'نوبت خود را تلفنی بگیرید',
    'A.b:card sentence':
      'فعلاً از اینجا نمی‌توانید آنلاین نوبت بگیرید. برای گرفتن نوبت با مطب تماس بگیرید.',
    'A.b:hours': 'روزها و ساعت‌های مطب: {hours}',
    'A.b:call button': 'تماس با مطب: {phone}',
    'B.c:cannot find a time': 'وقت مناسبی پیدا نکردید؟ با مطب تماس بگیرید.',
    'C.a:heading': 'تماس با مطب',
    'C.a:in place of the form': 'فرم پرسش فعلاً در این صفحه نیست. لطفاً با مطب تماس بگیرید.',
    'C.a:hours': 'روزها و ساعت‌های مطب: {hours}',
    'C.a:home lead': 'معاینه و جراحی در تهران انجام می‌شود.',
    'C.a:footer': 'خارج از ایران زندگی می‌کنید؟ راهنمای بیماران خارج از ایران',
    'D.b:"How do I book?"':
      'فعلاً از اینجا نمی‌توانید آنلاین نوبت بگیرید. برای گرفتن نوبت با مطب تماس بگیرید: {phone}',
  },
  en: {
    'A.b:card heading': 'Book your visit by phone',
    'A.b:card sentence':
      'You cannot book online here at the moment. To book a visit, call the office.',
    'A.b:hours': 'Office hours: {hours}',
    'A.b:call button': 'Call the office: {phone}',
    'B.c:cannot find a time': "Can't find a time that suits you? Call the office.",
    'C.a:heading': 'Call the office',
    'C.a:in place of the form':
      'The question form is not on this page at the moment. Please call the office.',
    'C.a:hours': 'Office hours: {hours}',
    'C.a:home lead': 'Visits are in Tehran, and Dr Ferdousi also sees patients in Dushanbe.',
    'C.a:call line': 'Call the office: {phone}',
    'C.a:footer': 'Living outside Iran? Patients from abroad',
    'D.b:"How do I book?"':
      'You cannot book online here at the moment. To book a visit, call the office: {phone}',
  },
  ar: {
    'A.b:card heading': 'احجز موعدك بالهاتف',
    'A.b:card sentence': 'لا يمكنك الحجز عبر الإنترنت من هنا حاليًا. لحجز موعد، اتصل بالعيادة.',
    'A.b:hours': 'مواعيد العيادة: {hours}',
    'A.b:call button': 'اتصل بالعيادة: {phone}',
    'C.a:heading': 'اتصل بالعيادة',
    'C.a:in place of the form':
      'نموذج الأسئلة غير متاح في هذه الصفحة حاليًا. يُرجى الاتصال بالعيادة.',
    'A.b:second action, while the form is on': 'أرسل سؤالك إلى العيادة',
    'C.a:hours': 'مواعيد العيادة: {hours}',
    'C.a:call line': 'اتصل بالعيادة: {phone}',
    'C.a:home lead':
      'يُجرى الفحص والجراحة في طهران، ويستقبل الدكتور فردوسي المرضى أيضًا في دوشنبه. التواريخ في هذه الصفحات ميلادية، والأوقات بتوقيت طهران.',
    'C.a:footer': 'تعيش خارج إيران؟ المرضى من خارج إيران',
    'C.a:Dushanbe on the home page': 'لمعرفة موعد وجوده القادم في دوشنبه، اتصل بالعيادة: {phone}',
    'C.a:cannot find a time': 'لم تجد وقتًا يناسبك؟ اتصل بالعيادة.',
  },
  tg: {
    'A.b:card heading': 'Бо телефон ба қабул сабт шавед',
    'A.b:card sentence':
      'Ҳоло аз ин ҷо онлайн сабт шудан мумкин нест. Барои сабт ба кабинет занг занед.',
    'A.b:hours': 'Вақти кори кабинет: {hours}',
    'A.b:call button': 'Ба кабинет занг занед: {phone}',
    'C.a:heading': 'Ба кабинет занг занед',
    'C.a:in place of the form':
      'Ҳоло дар ин саҳифа формаи савол нест. Лутфан ба кабинет занг занед.',
    'A.b:second action, while the form is on': 'Саволи худро ба кабинет фиристед',
    'C.a:hours': 'Вақти кори кабинет: {hours}',
    'C.a:call line': 'Ба кабинет занг занед: {phone}',
    'C.a:home lead':
      'Муоина ва ҷарроҳӣ дар Теҳрон анҷом дода мешаванд ва духтур Фирдавсӣ дар Душанбе низ беморонро қабул мекунад. Санаҳо дар ин саҳифаҳо мелодӣ ва вақтҳо бо вақти Теҳрон мебошанд.',
    'C.a:footer': 'Берун аз Эрон зиндагӣ мекунед? Беморони берун аз Эрон',
    'C.a:Dushanbe on the home page':
      'Барои донистани он ки ӯ боз кай дар Душанбе мешавад, ба кабинет занг занед: {phone}',
    'C.a:cannot find a time': 'Вақти мувофиқ наёфтед? Ба кабинет занг занед.',
  },
}

/** Said by both states of a page but not a claim: the first word of a message for screen readers
 *  (messages.md, "The first word of a message") and the map's link, which stands alone once the
 *  button beside it is gone. */
const FIRST_WORD = { fa: 'برای اطلاع:', en: 'Information:', ar: 'للعلم:', tg: 'Маълумот:' }
const ALSO = {
  fa: ['نقشه (Google Maps)'],
  en: ['Map (Google Maps)'],
  ar: ['الخريطة (خرائط Google)'],
  tg: ['Харита (Google Maps)'],
}

/** The link of the footer's line with the abroad form off (table C, "footer.outside.link"). */
export const FOOTER_LINK = {
  fa: 'راهنمای بیماران خارج از ایران',
  en: 'Patients from abroad',
  ar: 'المرضى من خارج إيران',
  tg: 'Беморони берун аз Эрон',
}

/** Words of the normal state that a state with that letter must not say. Each is looked for in
 *  the normal pages too: a phrase no normal page says any more fails, or the rule would be empty. */
export const FORBIDDEN = {
  b: {
    rule: 'promises that a visit is booked online (BA-159)',
    fa: ['همان لحظه ثبت می‌شود', 'نوبت خود را آنلاین بگیرید'],
    en: ['booked at once', 'booked at that moment', 'Book your visit online'],
    ar: ['ويُثبَّت موعدك فورًا', 'احجز موعدك عبر الإنترنت'],
    tg: ['қабули шумо дарҳол сабт мешавад', 'Онлайн ба қабул сабт шавед'],
  },
  c: {
    rule: 'offers a call request (BA-148, BA-161)',
    // Not the two words alone: the privacy page says what a call request holds, which offers none.
    fa: ['درخواست تماس بدهید', 'می‌تواند با من تماس بگیرد؟'],
    en: ['Request a call', 'request a call', 'Can the office call me?'],
  },
  a: {
    rule: 'says that something can be sent (BA-159, BA-161)',
    fa: ['پرسش خود را برای مطب بفرستید', 'فرستادن پرسش', 'از اینجا بنویسید'],
    en: ['Send the office your question', 'Send question', 'write here'],
    ar: ['أرسل سؤالك', 'إليها سؤالك', 'أرسل السؤال', 'فاكتب هنا'],
    tg: ['Саволи худро ба кабинет фиристед', 'Фиристодани савол', 'аз ин ҷо нависед'],
  },
}

// ---------- reading a page ----------

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (all, name) => {
    if (name[0] !== '#') return ENTITIES[name] ?? all
    const hex = name[1] === 'x' || name[1] === 'X'
    return String.fromCodePoint(parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10))
  })
const clean = (s) => decode(s).replace(/\s+/g, ' ').trim()

const BLOCKS = new Set(
  'address article aside br button dd details div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header label legend li main nav ol option p section summary table td th tr ul'.split(
    ' ',
  ),
)
const TOKEN =
  /<!--[\s\S]*?-->|<(script|style)\b([^>]*)>([\s\S]*?)<\/\1\s*>|<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s"'=<>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*\/?>|<![^>]*>|[^<]+|</g
const ATTRIBUTE = /([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g

/** The parts of a built page that the rules look at.
 *  `shown`: the visible text, a string per block; `said`: also titles, descriptions, names for
 *  screen readers; `links`: {href, text, footer}; `fields`: form, input, textarea, select and
 *  send buttons; `ids`; `ld`: the structured data; `questions`: {id, name, text} of the list of
 *  questions. */
export function readPage(html) {
  const page = { shown: [], said: [], links: [], fields: [], ids: [], ld: [], questions: [] }
  let block = ''
  let svg = 0
  let footer = 0
  let link = null
  let question = null
  let part = null // 'name' or 'text' of the open question
  let divs = 0
  const flush = () => {
    const text = clean(block)
    if (text !== '') {
      page.shown.push(text)
      page.said.push(text)
    }
    block = ''
  }
  for (const m of html.matchAll(TOKEN)) {
    const [token, rawTag, rawAttributes, raw, closing, tagName, attributeText] = m
    if (rawTag !== undefined) {
      if (rawTag.toLowerCase() === 'script' && rawAttributes.includes('application/ld+json'))
        page.ld.push(JSON.parse(raw))
      continue
    }
    if (tagName === undefined) {
      if (token.startsWith('<!') || svg > 0) continue
      block += token
      if (link !== null) link.text += token
      if (question !== null && part !== null) question[part] += token
      continue
    }
    const tag = tagName.toLowerCase()
    if (tag === 'svg') {
      svg = Math.max(0, svg + (closing ? -1 : token.endsWith('/>') ? 0 : 1))
      continue
    }
    if (svg > 0) continue
    const a = {}
    for (const x of (attributeText ?? '').matchAll(ATTRIBUTE))
      a[x[1].toLowerCase()] = decode(x[2] ?? x[3] ?? x[4] ?? '')
    // A button-like link is a block of its own; a link in a sentence is part of the sentence.
    const isButton = tag === 'a' && /(^|\s)btn(\s|$|--)/.test(a.class ?? '')
    if (BLOCKS.has(tag) || isButton || (tag === 'a' && closing && link?.button)) flush()
    if (closing) {
      if (tag === 'footer') footer -= 1
      if (tag === 'a' && link !== null) {
        page.links.push({ href: link.href, text: clean(link.text), footer: link.footer })
        link = null
      }
      if (question !== null) {
        if (tag === 'h2') part = null
        if (tag === 'p' || tag === 'li') question.text += ' '
        if (tag === 'div' && part === 'text' && --divs === 0) {
          page.questions.push({
            id: question.id,
            name: clean(question.name),
            text: clean(question.text),
          })
          question = null
          part = null
        }
      }
      continue
    }
    if (a.id !== undefined) page.ids.push(a.id)
    for (const name of ['aria-label', 'title', 'alt', 'placeholder'])
      if (a[name]) page.said.push(clean(a[name]))
    if (tag === 'meta' && a.content) page.said.push(clean(a.content))
    if (tag === 'footer') footer += 1
    if (tag === 'a' && a.href !== undefined)
      link = { href: a.href, text: '', footer: footer > 0, button: isButton }
    if (
      ['form', 'input', 'textarea', 'select'].includes(tag) ||
      (tag === 'button' && a.type === 'submit')
    )
      page.fields.push({ tag, name: a.name ?? '', action: a.action ?? '' })
    if (tag === 'summary') question = { id: '', name: '', text: '' }
    if (question !== null) {
      if (tag === 'h2') part = 'name'
      if (tag === 'div') {
        if (part !== 'text' && (a.class ?? '').split(' ').includes('prose')) {
          part = 'text'
          question.id = a.id ?? ''
          divs = 1
        } else if (part === 'text') divs += 1
      }
    }
  }
  flush()
  return page
}

/** A sentence with its placeholders as a pattern. */
function pattern(sentence, firstWord) {
  const escaped = sentence
    .replace(/[.*+?^$()|[\]\\]/g, '\\$&')
    .replace('{phone}', '\\+?[0-9۰-۹٠-٩][0-9۰-۹٠-٩ ]{6,}')
    .replace('{hours}', '.{10,120}')
  return new RegExp(`^(${firstWord} )?${escaped}$`)
}

// ---------- the rules ----------

/** The faults of one page in one state (`code`, '' for the normal state) beside the same page
 *  with everything on (`base`). Returns lines without the file's name. */
export function faultsOf(page, base, { lang, path, code }) {
  const found = []
  const prefix = lang === 'fa' ? '' : `/${lang}`
  const faq = page.ld
    .flatMap((d) => d['@graph'] ?? [d])
    .filter((d) => [d['@type']].flat().includes('FAQPage'))
  const bare = (s) => s.replace(/\s+/g, '')
  for (const data of faq) {
    const listed = (data.mainEntity ?? []).map((q) => [q.name, q.acceptedAnswer?.text ?? ''])
    const shown = page.questions.map((q) => [q.name, q.text])
    const same = (i) => bare(String(listed[i])) === bare(String(shown[i]))
    if (listed.length !== shown.length || !listed.every((_, i) => same(i))) {
      const at = listed.findIndex((_, i) => !same(i))
      const name = listed[at]?.[0] ?? shown[listed.length]?.[0] ?? ''
      found.push(
        `FAQPage data differs from the visible questions (BA-161): ${String(listed.length)} in the data, ${String(shown.length)} on the page, first at "${name}"`,
      )
    }
  }
  if (code === '') return found

  for (const letter of code) {
    const { rule, [lang]: phrases = [] } = FORBIDDEN[letter]
    // Titles and descriptions stay as they are (messages.md, "Rules"): the visible text only.
    for (const phrase of phrases) {
      const line = page.shown.find((s) => s.includes(phrase))
      if (line !== undefined) found.push(`${rule}: "${phrase}" in "${line}"`)
    }
  }
  const target = (href) => href.split(/[?#]/)[0]
  if (code.includes('c')) {
    for (const l of page.links)
      if (target(l.href) === `${prefix}/request/`)
        found.push(`links to the request page (BA-159): ${l.href} "${l.text}"`)
    for (const f of page.fields)
      if (f.action.startsWith(`${prefix}/request/`))
        found.push(`has a form that asks for a call (BA-159): ${f.action}`)
    if (page.ids.includes('call-back'))
      found.push('has the question about a call back (BA-161): #call-back')
  }
  if (code.includes('a')) {
    for (const l of page.links)
      if (l.href.endsWith('#h-form') || target(l.href).startsWith(`${prefix}/abroad/request/`))
        found.push(`links to the abroad form (BA-159): ${l.href} "${l.text}"`)
    const onAbroad = path === `${prefix}/abroad/`
    for (const f of page.fields)
      if (onAbroad || f.action.includes('/abroad/'))
        found.push(`has a form field (BA-159): <${f.tag}> ${f.name || f.action}`)
    const line = page.links.find(
      (l) => l.footer && l.href === `${prefix}/abroad/` && l.text === FOOTER_LINK[lang],
    )
    if (line === undefined)
      found.push(
        `the footer lacks the line for visitors outside Iran (BA-161): a link to ${prefix}/abroad/ saying "${FOOTER_LINK[lang]}"`,
      )
  }
  if (code.includes('b') && path === `${prefix}/questions/`) {
    const answer = page.questions.find((q) => q.id === 'book')
    const whole = pattern(SENTENCES[lang]['D.b:"How do I book?"'] ?? '', '')
    if (answer === undefined || !new RegExp(whole.source.replace('^( )?', '^')).test(answer.text))
      found.push(
        `the answer to "How do I book?" is not the one sentence with the number (BA-161): "${answer?.text ?? 'no such question'}"`,
      )
  }

  // (BA-160) A state says nothing of its own: what the normal page does not say is one of
  // marketing's sentences for what is off. So no file can say that a service is off everywhere,
  // that no time is free, or that it is on in another language or place.
  const before = new Set(base.said)
  const allowed = Object.entries(SENTENCES[lang])
    // The second action of table A is offered only while its own service is on.
    .filter(([row]) => code.includes(row[2]) && !(row.endsWith('form is on') && code.includes('a')))
    .map(([, sentence]) => pattern(sentence, FIRST_WORD[lang]))
  for (const text of new Set(page.said))
    if (!before.has(text) && !ALSO[lang].includes(text) && !allowed.some((p) => p.test(text)))
      found.push(`says what is not one of marketing's sentences for this state (BA-160): "${text}"`)
  return found
}

// ---------- the build ----------

const htmlFiles = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile() && e.name.endsWith('.html'))
        .map((e) => relative(dir, join(e.parentPath, e.name)).split(sep).join('/'))
    : []

/** Checks a build (`out`: the folder with manifest.json and public/) against the list of
 *  services. Returns {findings, counts}. */
export function checkStates(out, rows) {
  const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'))
  const site = join(out, manifest.publicDir)
  const findings = []
  const say = (state, file, fault) => findings.push(`state ${state || 'normal'}: ${file}: ${fault}`)

  const langs = [...new Set(rows.filter((r) => r.key.endsWith('.public')).flatMap((r) => r.langs))]
  const inManifest = [...new Set(manifest.pages.map((p) => p.lang))]
  for (const l of langs.filter((x) => !inManifest.includes(x)))
    say('', 'manifest.json', `no page of the language ${l}`)
  for (const l of inManifest.filter((x) => !langs.includes(x)))
    say('', 'manifest.json', `pages of a language the list does not have: ${l}`)
  for (const l of langs) {
    const want = statesFor(rows, l)
    const has = manifest.states[l] ?? []
    for (const c of want.filter((x) => !has.includes(x)))
      say(c, 'manifest.json', `the states of ${l} lack it`)
    for (const c of has.filter((x) => !want.includes(x)))
      say(c, 'manifest.json', `a state of ${l} that the list of services does not give`)
  }

  const expected = new Set()
  for (const p of manifest.pages)
    for (const c of statesFor(rows, p.lang)) expected.add(`${c}${p.path}index.html`)
  const present = new Set(htmlFiles(join(site, '_state')))
  for (const f of expected) if (!present.has(f)) say(f.split('/')[0], `_state/${f}`, 'missing')
  for (const f of present)
    if (!expected.has(f))
      say(f.split('/')[0], `_state/${f}`, 'not a page of the manifest in a state')

  const said = {}
  let files = 0
  for (const p of manifest.pages) {
    const file = `${p.path.slice(1)}index.html`
    if (!existsSync(join(site, file))) {
      say('', file, 'missing')
      continue
    }
    const base = readPage(readFileSync(join(site, file), 'utf8'))
    files += 1
    ;(said[p.lang] ??= []).push(...base.shown)
    const at = { lang: p.lang, path: p.path }
    for (const fault of faultsOf(base, base, { ...at, code: '' })) say('', file, fault)
    for (const code of statesFor(rows, p.lang)) {
      const stateFile = `_state/${code}/${file}`
      if (!present.has(`${code}/${file}`)) continue
      const page = readPage(readFileSync(join(site, stateFile), 'utf8'))
      files += 1
      for (const fault of faultsOf(page, base, { ...at, code })) say(code, stateFile, fault)
    }
  }

  // A phrase that no normal page says watches nothing.
  for (const l of langs) {
    const all = (said[l] ?? []).join('\n')
    for (const [letter, key] of LETTERS) {
      if (!rows.some((r) => r.key === key && r.langs.includes(l))) continue
      for (const phrase of FORBIDDEN[letter][l] ?? [])
        if (!all.includes(phrase))
          say(
            '',
            'tools/state-check.mjs',
            `no normal page of ${l} says "${phrase}" any more: copy the new words`,
          )
    }
  }

  const counts = {
    languages: langs.length,
    states: Object.fromEntries(langs.map((l) => [l, statesFor(rows, l).length])),
    pages: manifest.pages.length,
    stateFiles: expected.size,
    files,
  }
  return { findings, counts }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const dir = process.argv[2] || process.env.OUT_DIR || 'out'
  const out = isAbsolute(dir) ? dir : join(root, dir)
  const started = performance.now()
  const { SWITCH_ROWS } = await import('@clinic/shared/core')
  const { findings, counts } = checkStates(out, SWITCH_ROWS)
  for (const line of findings) process.stdout.write(`${line}\n`)
  const states = Object.entries(counts.states)
    .map(([l, n]) => `${l} ${String(n)}`)
    .join(', ')
  process.stdout.write(
    `state-check: ${String(counts.languages)} languages, states beside the normal one: ${states}; ` +
      `${String(counts.pages)} pages, ${String(counts.stateFiles)} state files, ${String(counts.files)} files read ` +
      `in ${((performance.now() - started) / 1000).toFixed(1)} s; ${String(findings.length)} findings\n`,
  )
  process.exit(findings.length === 0 ? 0 : 1)
}
