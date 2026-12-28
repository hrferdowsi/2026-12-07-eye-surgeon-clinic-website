// Test-only static server (W1): serves a build's public directory with the headers of the
// contract (architecture section 7 and 8), the policy hashes read from the build manifest.
// The product's own server is the backend's; this one exists so the web pages can be tested
// before it does. (cr-11-T118) `/` is answered as the Worker answers it (cr-11-T104): by shared/'s
// own rule, with the home file the manifest names.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { readBuiltConfig, rootLanguage } from '@clinic/shared'
import { readManifest, type ManifestView } from './env.js'

export const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.woff2': 'font/woff2',
  '.avif': 'image/avif',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/vnd.microsoft.icon',
}

export function policy(manifest: ManifestView): string {
  // The manifest holds bare base64 (contract BuildManifest.csp); the policy adds the prefix.
  const q = (h: string) => `'sha256-${h}'`
  return [
    "default-src 'none'",
    `style-src ${manifest.styleHashes.map(q).join(' ')}`,
    `script-src 'self' ${manifest.scriptHashes.map(q).join(' ')}`,
    "img-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; ')
}

export interface StaticServer {
  url: string
  close: () => Promise<void>
}

/** What a test can change between two visits: where the visitor is, and how slow `/` is. */
export interface Place {
  country: string | null
  delay: number
}

export async function startServer(
  outDir: string,
  port = 0,
  place: Place = { country: null, delay: 0 },
): Promise<StaticServer> {
  const manifest = readManifest(outDir)
  const root = join(outDir, manifest.publicDir)
  const csp = policy(manifest)
  const language = rootLanguage(readBuiltConfig(outDir))

  const server: Server = createServer((req, res) => {
    const headers: Record<string, string> = {
      'Content-Security-Policy': csp,
      'Referrer-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
      Vary: 'Accept-Encoding',
    }
    const url = new URL(req.url ?? '/', 'http://localhost')
    let rel: string
    try {
      rel = normalize(decodeURIComponent(url.pathname))
    } catch {
      res.writeHead(400, headers).end()
      return
    }
    let file = join(root, rel)
    if (url.pathname === '/') {
      const acceptLanguage = req.headers['accept-language'] ?? null
      const lang = language({ remembered: null, country: place.country, acceptLanguage })
      file = join(outDir, manifest.homes[lang] ?? 'none')
      headers.Vary = 'Accept-Encoding, Cookie, Accept-Language'
    }
    if (!file.startsWith(root + sep) && file !== root) {
      res.writeHead(404, headers).end()
      return
    }
    if (existsSync(file) && statSync(file).isDirectory()) {
      if (!url.pathname.endsWith('/')) {
        res.writeHead(301, { ...headers, Location: `${url.pathname}/` }).end()
        return
      }
      file = join(file, 'index.html')
    }
    if (!existsSync(file) || !statSync(file).isFile()) {
      res
        .writeHead(404, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' })
        .end('not found')
      return
    }
    const accept = req.headers['accept-encoding'] ?? ''
    let body = file
    if (accept.includes('br') && existsSync(`${file}.br`)) {
      body = `${file}.br`
      headers['Content-Encoding'] = 'br'
    } else if (accept.includes('gzip') && existsSync(`${file}.gz`)) {
      body = `${file}.gz`
      headers['Content-Encoding'] = 'gzip'
    }
    headers['Content-Type'] = TYPES[extname(file)] ?? 'application/octet-stream'
    headers['Cache-Control'] = url.pathname.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : url.pathname === '/'
        ? 'private, no-cache'
        : 'no-cache'
    const send = () => res.writeHead(200, headers).end(readFileSync(body))
    if (url.pathname === '/' && place.delay > 0) setTimeout(send, place.delay)
    else send()
  })
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve))
  const address = server.address()
  const actual = typeof address === 'object' && address !== null ? address.port : port
  return {
    url: `http://127.0.0.1:${String(actual)}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections()
        server.close((e) => {
          if (e) reject(e)
          else resolve()
        })
      }),
  }
}
