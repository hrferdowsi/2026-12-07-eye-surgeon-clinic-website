// What must hold for a preview folder (build.mjs). Each function reads the folder and returns
// the problems it found, one line each, so a test can assert "none" on the real folder and show
// on a seeded one that the check can fail.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { INDEX, MOVED, NOTE, neverStored, ROOT_STUB } from './rules.mjs'

const served = (dir, path) => `/${relative(dir, path).split(sep).join('/')}`

function filesOf(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
}

function pagesOf(dir) {
  return filesOf(dir)
    .filter((path) => path.endsWith('.html'))
    .map((path) => ({ file: served(dir, path), html: readFileSync(path, 'utf8') }))
}

function isFile(dir, reference) {
  let path
  try {
    path = decodeURIComponent(reference.replace(/[?#].*$/, ''))
  } catch {
    return false
  }
  const target = join(dir, path)
  if (!existsSync(target)) return false
  return statSync(target).isFile() || existsSync(join(target, 'index.html'))
}

/** Attributes a browser follows or fetches, per element. `link` is decided by its `rel`. */
const FETCHED = {
  script: ['src'],
  img: ['src', 'srcset'],
  source: ['src', 'srcset'],
  link: ['href', 'imagesrcset'],
  video: ['src', 'poster'],
  audio: ['src'],
  iframe: ['src'],
  use: ['href'],
}
const FOLLOWED = { a: ['href'], area: ['href'], form: ['data-preview-next'] }
/** Links a browser never fetches: they name the live site's address of the page. */
const NAMES_ONLY = /^(canonical|alternate)$/

/** (a) Every internal link, asset and form target is a file of the folder; nothing is fetched
 *  from anywhere else. */
export function brokenReferences(dir) {
  const problems = []
  for (const { file, html } of pagesOf(dir)) {
    const check = (reference, what, mayLeave) => {
      if (reference === '' || reference.startsWith('#')) return
      if (/^(tel|mailto|data):/.test(reference)) return
      if (/^(https?:)?\/\//.test(reference)) {
        if (!mayLeave) problems.push(`${file}: ${what} from another origin: ${reference}`)
      } else if (!reference.startsWith('/'))
        problems.push(`${file}: ${what} is not written from the root: ${reference}`)
      else if (!isFile(dir, reference))
        problems.push(`${file}: ${what} is not in the folder: ${reference}`)
    }
    for (const [, tag, rest] of html.matchAll(/<([a-zA-Z][\w-]*)\b([^>]*)>/g)) {
      const name = tag.toLowerCase()
      const attrs = new Map(
        [...rest.matchAll(/\s([\w:-]+)="([^"]*)"/g)].map(([, k, v]) => [k.toLowerCase(), v]),
      )
      const value = (attr) => (attrs.get(attr) ?? '').replaceAll('&amp;', '&')
      for (const attr of FOLLOWED[name] ?? [])
        check(value(attr), `${name} ${attr}`, name !== 'form')
      for (const attr of FETCHED[name] ?? []) {
        const named = name === 'link' && NAMES_ONLY.test(attrs.get('rel') ?? '')
        const list = attr.endsWith('srcset')
          ? value(attr)
              .split(',')
              .map((part) => part.trim().split(/\s+/)[0] ?? '')
          : [value(attr)]
        for (const reference of list) check(reference, `${name} ${attr}`, named)
      }
    }
    for (const [, css] of html.matchAll(/<style>([\s\S]*?)<\/style>/g))
      for (const [, reference] of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g))
        check(reference, 'style url', false)
  }
  return problems
}

const NOINDEX = /<meta name="robots" content="noindex"\s*\/?>/
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g
const TEXT = /\.(html|txt|js|ics|svg|xml|json|css)$/

/** (c) and the rest: it cannot be taken for the live site, no form can send, and it holds no
 *  address of a real person. `allowedEmails` are the configuration's own. */
export function ruleBreaks(dir, allowedEmails = []) {
  const problems = []
  const robots = join(dir, 'robots.txt')
  if (!existsSync(robots) || readFileSync(robots, 'utf8') !== 'User-agent: *\nDisallow: /\n')
    problems.push('/robots.txt: does not refuse every path, or names a sitemap')
  if (!existsSync(join(dir, INDEX, 'index.html'))) problems.push(`${INDEX}: no index of states`)

  const worker = join(dir, 'sw.js')
  if (!existsSync(worker)) problems.push('/sw.js: no service worker')
  else {
    const line = /\/\*settings\*\/ (\{[^\n]*\})/.exec(readFileSync(worker, 'utf8'))
    let pages
    try {
      pages = JSON.parse(line?.[1] ?? '').pages
    } catch {
      pages = undefined
    }
    if (!Array.isArray(pages)) problems.push('/sw.js: no readable allow-list')
    else
      for (const page of pages)
        if (neverStored(String(page)))
          problems.push(`/sw.js: lists ${String(page)}, which must not be stored`)
  }

  for (const path of filesOf(dir)) {
    const file = served(dir, path)
    if (/sitemap/i.test(file)) problems.push(`${file}: a sitemap`)
    if (/\.(br|gz)$/.test(file)) problems.push(`${file}: a compressed copy`)
    if (!TEXT.test(file)) continue
    for (const [email] of readFileSync(path, 'utf8')
      .replace(/^UID:.*$/gm, '')
      .matchAll(EMAIL))
      if (!/[@.]example(\.com|\.org|\.net)?$/.test(email) && !allowedEmails.includes(email))
        problems.push(`${file}: an email address that is not an example: ${email}`)
  }

  for (const { file, html } of pagesOf(dir)) {
    if (!NOINDEX.test(html)) problems.push(`${file}: no noindex`)
    // (cr-6-4) Only the stubs of moved pages (rules.mjs) may refresh, and only to the new address.
    const stub =
      file === '/index.html'
        ? ROOT_STUB
        : MOVED.find(([from]) => file.endsWith(from + 'index.html'))
    const refresh = /http-equiv="refresh" content="0; url=([^"]*)"/i.exec(html)?.[1]
    if (/http-equiv="refresh"/i.test(html) && (stub === undefined || !refresh?.endsWith(stub[1])))
      problems.push(`${file}: a refresh`)
    if (/rel="sitemap"/i.test(html)) problems.push(`${file}: names a sitemap`)
    const lang = /<html lang="(fa|en|ar|tg)"/.exec(html)?.[1]
    const notes = file === `${INDEX}index.html` ? [NOTE.fa.text, NOTE.en.text] : [NOTE[lang]?.text]
    if (notes.some((note) => note === undefined || !html.includes(note)))
      problems.push(`${file}: no preview note in its language`)

    const forms = [...html.matchAll(/<form\b[^>]*>/g)].map(([open]) => open)
    for (const open of forms)
      if (!/\smethod="dialog"/.test(open) || !/\sdata-preview-next="\/[^"]*"/.test(open))
        problems.push(`${file}: a form that could send: ${open}`)
    if (/\s(method|formmethod)="(post|get)"/i.test(html) || /\sformaction=/i.test(html))
      problems.push(`${file}: a control that could send`)
    const scripts = [...html.matchAll(/<script\b[^>]*\ssrc="([^"]*)"/g)].map(([, src]) => src)
    if (forms.length > 0 && scripts[0] !== `${INDEX}preview.js`)
      problems.push(`${file}: the preview script is not the first script`)
  }
  return problems
}
