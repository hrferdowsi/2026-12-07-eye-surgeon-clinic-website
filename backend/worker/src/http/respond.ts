// Answers and the headers every response carries (openapi.yaml rules 3, 8, 9 and 15; plan
// section 1, "Security headers"; ported from backend/src/http/app.ts, errors.ts and manifest.ts).
import type { BuildManifest, ErrorVM, Lang, PortalChromeVM, Renderer } from '@clinic/shared/core'

export type ErrorStatus = ErrorVM['status']

const SHA256_BASE64 = /^[A-Za-z0-9+/]{43}=$/
export const IMMUTABLE = 'public, max-age=31536000, immutable'
export const HSTS = 'max-age=31536000; includeSubDomains'
const HTML = 'text/html; charset=utf-8'

function hashes(list: readonly string[], label: string): string[] {
  return list.map((h) => {
    if (!SHA256_BASE64.test(h)) {
      throw new Error(`manifest.json: ${label} holds a value that is not a base64 SHA-256`)
    }
    return h
  })
}

/** Architecture section 7: the policy sent on every response, built files and dynamic alike. */
export function contentSecurityPolicy(manifest: BuildManifest): string {
  const style = hashes(manifest.csp.styleHashes, 'csp.styleHashes')
  const script = hashes(manifest.csp.scriptHashes, 'csp.scriptHashes')
  const sources = (list: string[]) => list.map((h) => `'sha256-${h}'`).join(' ')
  return [
    "default-src 'none'",
    `style-src ${style.length > 0 ? sources(style) : "'none'"}`,
    `script-src ${["'self'", ...(script.length > 0 ? [sources(script)] : [])].join(' ')}`,
    "img-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "worker-src 'self'",
  ].join('; ')
}

/** A dynamic answer: no-store (rule 9) unless the caller chose otherwise. */
export function answer(
  status: number,
  body: string | null,
  headers: Record<string, string> = {},
): Response {
  return new Response(body, { status, headers: { 'cache-control': 'no-store', ...headers } })
}

/** A rendered document. `noindex` for patient outcome pages and staff pages (rule 9). */
export function html(status: number, page: string, noindex = false): Response {
  return answer(status, page, {
    'content-type': HTML,
    ...(noindex ? { 'x-robots-tag': 'noindex' } : {}),
  })
}

export function seeOther(location: string): Response {
  return answer(303, null, { location })
}

/** The error page for `status` in `lang` (rules 3, 4, 5, 15). Never a stack, SQL or path.
 *  Arabic and Tajik error pages are Later: those prefixes answer with the English page. */
export function errorPage(
  renderer: Renderer,
  lang: Lang,
  status: ErrorStatus,
  headers: Record<string, string> = {},
  chrome?: PortalChromeVM,
): Response {
  const pageLang: Lang = lang === 'ar' || lang === 'tg' ? 'en' : lang
  const vm: ErrorVM = chrome === undefined ? { status } : { status, chrome }
  return answer(status, renderer.error(vm, pageLang), { 'content-type': HTML, ...headers })
}

/** Rule 8 (and HSTS in production) on a response, copied so its headers can be changed. */
export function withCommonHeaders(
  response: Response,
  policy: string,
  production: boolean,
): Response {
  const out = new Response(response.body, response)
  out.headers.set('content-security-policy', policy)
  out.headers.set('referrer-policy', 'same-origin')
  out.headers.set('x-content-type-options', 'nosniff')
  if (!out.headers.has('cache-control')) out.headers.set('cache-control', 'no-store')
  if (production) out.headers.set('strict-transport-security', HSTS)
  return out
}
