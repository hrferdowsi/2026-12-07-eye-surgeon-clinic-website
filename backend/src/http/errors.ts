// The error page answers (openapi.yaml rules 3, 4, 5, 15; ErrorVM).
import type { ErrorVM, Lang, Renderer } from '@clinic/shared'
import type { FastifyReply } from 'fastify'

export type ErrorStatus = ErrorVM['status']

/** The status a thrown error answers with. Anything that is not a known client error is a fault. */
export function statusOfFault(error: unknown): ErrorStatus {
  const code: unknown =
    typeof error === 'object' && error !== null ? Reflect.get(error, 'statusCode') : undefined
  switch (code) {
    case 400:
    case 404:
    case 413:
    case 415:
      return code
    default:
      return typeof code === 'number' && code >= 400 && code < 500 ? 400 : 500
  }
}

/** Answers with the error page for `status` in `lang`. Never a stack, SQL or path (standards 7). */
export async function sendError(
  reply: FastifyReply,
  renderer: Renderer,
  lang: Lang,
  status: ErrorStatus,
): Promise<FastifyReply> {
  // Arabic and Tajik error pages are Later: those prefixes answer with the English page.
  const pageLang: Lang = lang === 'ar' || lang === 'tg' ? 'en' : lang
  return reply
    .code(status)
    .header('cache-control', 'no-store')
    .type('text/html; charset=utf-8')
    .send(renderer.error({ status }, pageLang))
}
