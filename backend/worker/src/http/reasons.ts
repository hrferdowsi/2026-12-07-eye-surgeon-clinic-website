// (cr-8-T17; openapi.yaml "(cr-8) Changes to paths that already exist"; R91, R94) `Reason` gains
// `routine` and `post-op` on the booking, request and staff booking forms. The shared cr-7 form
// rules list only the areas and `other` (`portalReasons` names the cr-8 list for the caller), so
// the two new values are read here: the rest of the form is checked by the cr-7 rule unchanged.
import { cleanText, one, type FormBody, type FormResult } from '@clinic/shared/core'

export const CR8_REASONS = ['routine', 'post-op'] as const
export type Cr8Reason = (typeof CR8_REASONS)[number]

const isCr8 = (v: string): v is Cr8Reason => (CR8_REASONS as readonly string[]).includes(v)

/** `parse` with `routine` and `post-op` accepted as the reason, kept in the data and the refill. */
export function withCr8Reasons<T extends { reason: string }>(
  body: FormBody,
  parse: (body: FormBody) => FormResult<T>,
): FormResult<T> {
  const reason = cleanText(one(body, 'reason'))
  if (!isCr8(reason)) return parse(body)
  const r = parse({ ...body, reason: 'other' })
  const values = { ...r.values, reason }
  return r.ok ? { ok: true, data: { ...r.data, reason }, values } : { ...r, values }
}
