// POST bodies (openapi.yaml rule 5, P3): form-encoded only, at most the path's limit. The size is
// checked from Content-Length and again while reading, so a body without a length cannot pass it.
import { LIMITS, type FormBody } from '@clinic/shared/core'

const FORM_TYPE = /^application\/x-www-form-urlencoded\s*(;|$)/i

export type BodyResult = { kind: 'ok'; body: FormBody } | { kind: 'refused'; status: 413 | 415 }

/** The body as text, or null past `limit` bytes. */
async function textUpTo(request: Request, limit: number): Promise<string | null> {
  if (request.body === null) return ''
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  const all = new Uint8Array(size)
  let at = 0
  for (const c of chunks) {
    all.set(c, at)
    at += c.byteLength
  }
  return new TextDecoder().decode(all)
}

/** Fields as Fastify's form parser gives them: a field sent twice is a list. The object has no
 *  prototype (as fast-querystring's), so a field named `constructor`, `__proto__`, `toString` or
 *  `valueOf` is an ordinary field that no form reads, never an inherited member (rule 5). */
export function parseForm(text: string): FormBody {
  const fields = Object.create(null) as Record<string, string | string[]>
  for (const [key, value] of new URLSearchParams(text)) {
    const had = Object.hasOwn(fields, key) ? fields[key] : undefined
    fields[key] = had === undefined ? value : [...(typeof had === 'string' ? [had] : had), value]
  }
  return fields
}

/** Rule 5: 415 for anything but a form (also no type and an empty body), 413 past the limit:
 *  LIMITS.bodyBytes on public paths, LIMITS.portalBodyBytes on portal paths (P3). */
export async function readForm(
  request: Request,
  limit: number = LIMITS.bodyBytes,
): Promise<BodyResult> {
  if (!FORM_TYPE.test(request.headers.get('content-type') ?? '')) {
    return { kind: 'refused', status: 415 }
  }
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (declared > limit) return { kind: 'refused', status: 413 }
  const text = await textUpTo(request, limit)
  return text === null ? { kind: 'refused', status: 413 } : { kind: 'ok', body: parseForm(text) }
}
