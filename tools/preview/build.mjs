#!/usr/bin/env node
// `npm run build:preview`: every page of the site as static files, for showing the client on a
// static host. Nothing is sent from it: there is no server behind it.
//
// It runs the real static build and the fixture gallery into a scratch directory, never into
// OUT_DIR, and assembles PREVIEW_DIR (default out/preview) from them:
//   - the built pages as they are, and every fixture state under /preview/<state>/;
//   - the addresses only the server answers, each holding one fixture state (rules.mjs);
//   - every form made unable to send (method="dialog") and given the page its answer would
//     lead to (rules.mjs); client.js moves there by plain navigation;
//   - on every page `noindex` and a note in the page's language; robots.txt refuses everything;
//     no sitemap, no compressed copies.
// It fails on any form or internal link it has no rule for, so the preview cannot drift from
// the pages without someone noticing.
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSite } from '../../web/dist/build/build.js'
import { GALLERY, writeGallery } from '../../web/dist/build/gallery.js'
import { NEVER_STORED, minifyScript, serviceWorker } from '../../web/dist/build/scripts.js'
import {
  INDEX,
  MOVED,
  ROOT_STUB,
  NEXT,
  NOTE,
  REDIRECTS,
  ROUTES,
  SCRIPT,
  STAND_INS,
  STATES,
  neverStored,
} from './rules.mjs'

const NOINDEX = '<meta name="robots" content="noindex"/>'
const CHARSET = '<meta charSet="utf-8"/>'
const here = (name) => readFileSync(new URL(name, import.meta.url), 'utf8')
const oneLine = (css) =>
  css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => line.trim())
    .join('')

// Arabic and Tajik pages (cr-2) have no fixture states of their own yet: where one is missing,
// the English state stands in (ensure).
const PREFIXES = ['', '/en', '/ar', '/tg']
const prefixOf = (path) => /^\/(en|ar|tg)\//.exec(path)?.[0].slice(0, -1) ?? ''
const fileOf = (path) => (path.endsWith('/') ? `${path}index.html` : path)
const isPage = (file) => file.endsWith('.html')

/** One built or rendered page, made into a preview page. Throws on a form with no rule. */
function previewPage(html, where, css) {
  const lang = /<html lang="(fa|en|ar|tg)"/.exec(html)?.[1]
  if (lang === undefined) throw new Error(`preview: no language on ${where}`)
  if (!html.includes(CHARSET) || !html.includes('</head>'))
    throw new Error(`preview: no head to add to on ${where}`)

  let out = html.replace(/<form\b[^>]*>[\s\S]*?<\/form>/g, (form) => {
    const open = form.slice(0, form.indexOf('>') + 1)
    const action = /\saction="([^"]*)"/.exec(open)?.[1] ?? ''
    const pre = prefixOf(action)
    const rule = NEXT.find(([pattern]) => pattern.test(action.slice(pre.length)))
    if (rule === undefined || !open.includes(' method="post"'))
      throw new Error(`preview: no rule for the form "${action}" on ${where}`)
    const next = `${pre}${rule[1](form)}`
    return (
      open.replace(' method="post"', ` method="dialog" data-preview-next="${next}"`) +
      // A button with an address of its own (the month buttons, cr-11-T130) leads where its form does.
      form.slice(open.length).replace(/\sformaction="[^"]*"/gi, '')
    )
  })

  for (const [from, to] of REDIRECTS)
    for (const pre of PREFIXES) out = out.replaceAll(`href="${pre}${from}"`, `href="${pre}${to}"`)

  // The script goes first, so it is in place before the site's own deferred scripts run.
  // (Function replacers: the inserted text is taken as it is, whatever characters it holds.)
  out = out.replace(CHARSET, () => `${CHARSET}<script src="${SCRIPT}" defer=""></script>`)
  const noindex = out.includes(NOINDEX) ? '' : NOINDEX
  out = out.replace('</head>', () => `${noindex}<style>${css}</style></head>`)

  // Inside the page's own header: it stays clear of the layout on every page type, the home
  // page's overlaid header included, and the skip link stays the first stop.
  const header = /<header\b[^>]*>/.exec(out)
  if (header === null) throw new Error(`preview: no header to hold the note on ${where}`)
  const at = header.index + header[0].length
  // The English note on an Arabic or Tajik page is marked English, so a screen reader does not
  // read it in the page's language (WCAG 3.1.2).
  const noteLang = lang === 'ar' || lang === 'tg' ? ' lang="en" dir="ltr"' : ''
  const note = `<p class="preview-note"${noteLang}>${NOTE[lang].text} <a href="${INDEX}">${NOTE[lang].link}</a></p>`
  return out.slice(0, at) + note + out.slice(at)
}

/** (cr-6-4) The page that stands at a moved address: it names the new address, sends the browser
 *  there and is not indexed. `lang` is the language of the path's prefix. */
export function movedPage(to, lang) {
  const dir = lang === 'ar' ? ' dir="rtl"' : ''
  return (
    `<!doctype html><html lang="${lang}"${dir}><head>${CHARSET}${NOINDEX}` +
    `<title>${to}</title><link rel="canonical" href="${to}"/>` +
    `<meta http-equiv="refresh" content="0; url=${to}"/></head><body>` +
    `<p class="preview-note">${NOTE[lang].text} <a href="${to}">${to}</a></p></body></html>\n`
  )
}

/** (cr-8-T9) The page at a server address that has no fixture state (rules.mjs, STAND_INS). */
function standInPage(words, lang) {
  const dir = lang === 'fa' ? ' dir="rtl"' : ''
  return (
    `<!doctype html><html lang="${lang}"${dir}><head>${CHARSET}` +
    `<meta name="viewport" content="width=device-width, initial-scale=1"/>${NOINDEX}` +
    `<title>${words.title}</title></head><body><main><h1>${words.title}</h1>` +
    `<p>${words.text}</p><p class="preview-note">${NOTE[lang].text} ` +
    `<a href="${INDEX}">${NOTE[lang].link}</a></p></main></body></html>\n`
  )
}

/** Makes sure `target` is a file of the preview, from ROUTES, REDIRECTS or STAND_INS. Returns the file, or
 *  null when nothing can stand there. */
function ensure(files, target, placed) {
  const path = target.replace(/[?#].*$/, '')
  const file = fileOf(path)
  if (files.has(file)) return file
  const pre = prefixOf(path)
  const rest = path.slice(pre.length)
  const redirect = REDIRECTS.find(([from]) => from === rest)
  const route = ROUTES.find(([pattern]) => pattern.test(rest))
  const standIn = STAND_INS.find(([from]) => from === rest)
  // Persian and English only: the portal has no Arabic or Tajik address.
  if (standIn !== undefined && (pre === '' || pre === '/en')) {
    files.set(file, standInPage(standIn[1][pre === '' ? 'fa' : 'en'], pre === '' ? 'fa' : 'en'))
    placed.push({ path, source: 'a page that says it is not part of the preview' })
    return file
  }
  const source =
    redirect !== undefined
      ? ensure(files, `${pre}${redirect[1]}`, placed)
      : route !== undefined
        ? fileOf(`${pre}${route[1]}`)
        : null
  const data =
    source === null
      ? undefined
      : (files.get(source) ?? files.get(source.replace(/^\/(ar|tg)\//, '/en/')))
  if (data === undefined) return null
  files.set(file, data)
  placed.push({ path, source: source.replace(/index\.html$/, '') })
  return file
}

/** Every address a page of `files` links to, or a form leads to, made a file of the preview.
 *  Returns what was placed at server addresses. Throws on an address no rule covers. */
export function placeLinked(files) {
  const placed = []
  for (const [file, data] of [...files]) {
    if (!isPage(file)) continue
    for (const [, target] of data.matchAll(/\s(?:href|data-preview-next)="(\/[^"]*)"/g))
      if (ensure(files, target, placed) === null)
        throw new Error(`preview: ${file} leads to ${target}, which no rule covers`)
  }
  return placed
}

/** (cr-4-T12) The preview's sw.js: the one the static build wrote, written again through the same
 *  settings line with the allow-list filtered. The filter drops every /preview/ path and every
 *  address only the server answers (they are fixture pages here), so the worker never stores a
 *  sample state. The build id changes with the preview's own files, which empties the old caches. */
function previewWorker(built, files) {
  const line = /\/\*settings\*\/ (\{[^\n]*\})/.exec(built.toString('utf8'))
  if (line === null) throw new Error('preview: no settings line in the built sw.js')
  const settings = JSON.parse(line[1])
  const pages = settings.pages.filter((p) => !neverStored(p) && !NEVER_STORED.test(p))
  const hash = createHash('sha256').update(settings.id)
  for (const file of [...files.keys()].sort()) hash.update(file).update(files.get(file))
  return serviceWorker({
    buildId: hash.digest('hex').slice(0, 12),
    pages,
    assets: settings.assets,
    kill: settings.kill,
  })
}

const esc = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;')

/** The plain list of everything in the preview. */
function indexPage(gallery, placed, files) {
  const link = (href, text = href) => `<a href="${href}">${esc(text)}</a>`
  const states = new Map()
  for (const page of gallery.pages) {
    const entry = states.get(page.id) ?? { label: page.label, links: [] }
    entry.links.push(link(page.path.replace(`/${GALLERY}/`, `/${STATES}/`), page.lang))
    states.set(page.id, entry)
  }
  const errors = PREFIXES.flatMap((pre) => [`${pre}/404.html`, `${pre}/500.html`]).filter((f) =>
    files.has(f),
  )
  const built = [...files.keys()]
    .filter((f) => f.endsWith('/index.html') && !f.includes(`/${STATES}/`))
    .map((f) => f.slice(0, -'index.html'.length))
    .filter((path) => !placed.some((p) => p.path === path))
    .sort()
  const list = (items) => `<ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul>`
  return [
    '<!doctype html><html lang="en"><head><meta charset="utf-8"/>',
    '<meta name="viewport" content="width=device-width, initial-scale=1"/>',
    `${NOINDEX}<title>Preview: all pages and states</title>`,
    `<style>${oneLine(here('index.css'))}</style></head><body><main>`,
    '<h1>Preview: all pages and states</h1>',
    `<p>${NOTE.en.text}</p><p lang="fa" dir="rtl">${NOTE.fa.text}</p>`,
    '<h2>Pages of the site</h2>',
    list(built.map((path) => link(path))),
    '<h2>Pages the server answers, each with one sample state</h2>',
    list(
      placed
        .toSorted((a, b) => a.path.localeCompare(b.path))
        .map((p) => `${link(p.path)} shows ${esc(p.source)}`),
    ),
    '<h2>Every state</h2>',
    list([...states].map(([id, s]) => `${esc(id)}: ${esc(s.label)} (${s.links.join(', ')})`)),
    '<h2>Error pages</h2>',
    list(errors.map((path) => link(path))),
    '</main></body></html>\n',
  ].join('\n')
}

function readTree(root) {
  const out = []
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true }))
    if (entry.isFile()) out.push(relative(root, join(entry.parentPath, entry.name)))
  return out
}

/** Builds the preview into `previewDir` and returns what it holds. */
export async function buildPreview({ productRoot, configPath, previewDir }) {
  // PREVIEW_DIR is emptied first: refuse a directory that holds anything but an earlier preview.
  if (
    existsSync(previewDir) &&
    readdirSync(previewDir).length > 0 &&
    !existsSync(join(previewDir, fileOf(INDEX)))
  )
    throw new Error(`preview: ${previewDir} is not empty and is not an earlier preview`)

  const work = mkdtempSync(join(tmpdir(), 'clinic-preview-'))
  try {
    await buildSite({ productRoot, configPath, outDir: work })
    const gallery = writeGallery(work)
    const css = oneLine(here('note.css'))
    const publicDir = join(work, 'public')

    const files = new Map()
    for (const rel of readTree(publicDir)) {
      if (/\.(br|gz)$/.test(rel) || rel === 'sitemap.xml' || rel === 'robots.txt') continue
      const served = `/${rel.split(sep).join('/')}`.replace(`/${GALLERY}/`, `/${STATES}/`)
      const data = readFileSync(join(publicDir, rel))
      files.set(served, isPage(served) ? previewPage(data.toString('utf8'), served, css) : data)
    }

    // Every address a page links to, or a form leads to, must be a file of the preview. The
    // index is written last, from what this finds.
    files.set(fileOf(INDEX), '')
    const placed = placeLinked(files)
    // The POST-only addresses nothing links to: there for someone who types them.
    for (const [from] of REDIRECTS) for (const pre of ['', '/en']) ensure(files, pre + from, placed)

    // (cr-6-4) A moved page: a stub at the old address, where the new page is built and the old
    // one is gone.
    for (const [from, to] of MOVED)
      for (const pre of PREFIXES) {
        const lang = pre === '' ? 'fa' : pre.slice(1)
        if (files.has(fileOf(pre + to)) && !files.has(fileOf(pre + from)))
          files.set(fileOf(pre + from), movedPage(pre + to, lang))
      }

    files.set(fileOf(ROOT_STUB[0]), movedPage(ROOT_STUB[1], 'fa'))

    files.set(SCRIPT, minifyScript(here('client.js')))
    const worker = files.get('/sw.js')
    if (worker === undefined) throw new Error('preview: the static build wrote no sw.js')
    files.delete('/sw.js')
    files.set('/sw.js', previewWorker(worker, files))
    files.set('/robots.txt', 'User-agent: *\nDisallow: /\n')
    files.set(fileOf(INDEX), indexPage(gallery, placed, files))

    rmSync(previewDir, { recursive: true, force: true })
    for (const [file, data] of files) {
      const target = join(previewDir, file)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, data)
    }
    return {
      previewDir,
      files: files.size,
      pages: [...files.keys()].filter(isPage).length,
      placed,
    }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const productRoot = fileURLToPath(new URL('../../', import.meta.url))
  const fromRoot = (value) => (isAbsolute(value) ? value : join(productRoot, value))
  const env = (name, fallback) => process.env[name] || fallback
  try {
    const result = await buildPreview({
      productRoot,
      configPath: fromRoot(env('SITE_CONFIG', 'config/site.yaml')),
      previewDir: fromRoot(env('PREVIEW_DIR', 'out/preview')),
    })
    process.stdout.write(
      `preview: ${String(result.pages)} pages (${String(result.files)} files) in ${result.previewDir}; ` +
        `${String(result.placed.length)} server addresses hold a sample state; the list is at ${INDEX}\n`,
    )
  } catch (error) {
    process.stderr.write(
      `preview failed: ${error instanceof Error ? error.message : String(error)}\n`,
    )
    process.exitCode = 1
  }
}
