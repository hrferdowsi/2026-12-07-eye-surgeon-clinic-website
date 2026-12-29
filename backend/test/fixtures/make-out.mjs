// Writes a small build output (OUT_DIR) for the server's tests and for `npm run dev` until web/
// builds pages: manifest.json (BuildManifest), site.config.json from the sample configuration, and
// public/ pages with .br and .gz copies, and a minimal web-render.json so the compiled server can
// construct the real renderer (process tests). The policy hashes are computed from the inlined bytes.
// Usage: node test/fixtures/make-out.mjs [outDir [--no-sw]]
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { writeBuiltConfig } from '@clinic/shared'
import { writeConfig } from '@clinic/shared/fixtures'

export const FIXTURE_OUT = fileURLToPath(new URL('./out/', import.meta.url))

const STYLE = 'body{margin:0;font:1rem/1.5 system-ui}h1{font-size:2rem}'
const SCRIPT = "document.documentElement.classList.add('seen')"
export const SERVICE_WORKER = 'globalThis.fixtureWorker = 1\n'
const hash = (text) => createHash('sha256').update(text, 'utf8').digest('base64')

const page = (lang, title, withScript) =>
  `<!doctype html><html lang="${lang}" dir="${lang === 'fa' ? 'rtl' : 'ltr'}"><head>` +
  `<meta charset="utf-8"><title>${title}</title><style>${STYLE}</style>` +
  (withScript ? `<script>${SCRIPT}</script>` : '') +
  `</head><body><h1>${title}</h1></body></html>\n`

const PUBLIC = {
  'index.html': page('fa', 'home fa', true),
  // (cr-11, Q18) The four homes `/` is answered from.
  'fa/index.html': page('fa', 'home fa', true),
  'ar/index.html': page('ar', 'home ar', true),
  'tg/index.html': page('tg', 'home tg', true),
  'about/index.html': page('fa', 'about fa', false),
  'en/index.html': page('en', 'home en', true),
  'en/about/index.html': page('en', 'about en', false),
  'assets/site.0123abcd.js': 'export const site = 1\n',
  'robots.txt': 'User-agent: *\nAllow: /\n',
}

function write(file, text, compressed) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text)
  if (!compressed) return
  writeFileSync(`${file}.br`, brotliCompressSync(Buffer.from(text)))
  writeFileSync(`${file}.gz`, gzipSync(Buffer.from(text)))
}

export function makeFixtureOut(outDir = FIXTURE_OUT, { serviceWorker = true } = {}) {
  rmSync(outDir, { recursive: true, force: true })
  for (const [path, text] of Object.entries(PUBLIC)) write(join(outDir, 'public', path), text, true)
  if (serviceWorker) write(join(outDir, 'public', 'sw.js'), SERVICE_WORKER, true)
  for (const lang of ['fa', 'en']) {
    write(join(outDir, 'errors', `${lang}-404.html`), page(lang, '404', false), false)
    write(join(outDir, 'errors', `${lang}-500.html`), page(lang, '500', false), false)
  }
  const manifest = {
    version: 1,
    builtAt: '2026-12-12T08:30:00Z',
    publicDir: 'public',
    homes: {
      fa: 'public/fa/index.html',
      en: 'public/en/index.html',
      ar: 'public/ar/index.html',
      tg: 'public/tg/index.html',
    },
    errorPages: {
      fa: { notFound: 'errors/fa-404.html', fault: 'errors/fa-500.html' },
      en: { notFound: 'errors/en-404.html', fault: 'errors/en-500.html' },
    },
    assets: { 'site.js': '/assets/site.0123abcd.js' },
    csp: { styleHashes: [hash(STYLE)], scriptHashes: [hash(SCRIPT)] },
    pages: [
      { path: '/', lang: 'fa', type: 'home', counterpart: '/en/' },
      { path: '/about/', lang: 'fa', type: 'about', counterpart: '/en/about/' },
      { path: '/en/', lang: 'en', type: 'home', counterpart: '/' },
      { path: '/en/about/', lang: 'en', type: 'about', counterpart: '/about/' },
    ],
  }
  write(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), false)
  // The shape web/src/build/render-data.ts reads; no area, image or real stylesheet is needed here.
  const renderData = {
    version: 1,
    css: { public: STYLE, staff: STYLE },
    areas: { fa: [], en: [] },
    images: {},
  }
  write(join(outDir, 'web-render.json'), JSON.stringify(renderData), false)
  const configDir = mkdtempSync(join(tmpdir(), 'clinic-config-'))
  try {
    writeBuiltConfig(writeConfig(configDir, 'sample'), outDir)
  } finally {
    rmSync(configDir, { recursive: true, force: true })
  }
  return outDir
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.stdout.write(
    `${makeFixtureOut(process.argv[2], { serviceWorker: process.argv[3] !== '--no-sw' })}\n`,
  )
}
