// The cookies of the site (openapi.yaml P5, Q6, Q19): read and written here. `__Host-` and `Secure`
// in production only, so that the browser tests work on http://127.0.0.1. Never logged.
import { normalisePatientNumber, type PatientNumber } from '@clinic/shared/core'

export const VISIT_SECONDS = 3600
export const NUMBER_SECONDS = 31_536_000
export const PREFS_SECONDS = 15_552_000

export type CookieBase = 'visit' | 'number' | 'prefs'

export const hostName = (production: boolean, base: string): string =>
  production ? `__Host-${base}` : base

/** The value the request carries under `name`, or null. */
export function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const at = part.indexOf('=')
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim()
  }
  return null
}

const SAME_SITE: Record<CookieBase, 'Strict' | 'Lax'> = {
  visit: 'Strict',
  number: 'Lax',
  prefs: 'Lax',
}

function line(production: boolean, base: CookieBase, value: string, age: number): string {
  const secure = production ? '; Secure' : ''
  return `${hostName(production, base)}=${value}; Max-Age=${String(age)}; Path=/; HttpOnly${secure}; SameSite=${SAME_SITE[base]}`
}

export function addCookie(
  response: Response,
  production: boolean,
  base: CookieBase,
  value: string,
  age: number,
): Response {
  response.headers.append('set-cookie', line(production, base, value, age))
  return response
}

/** `Max-Age=0` with the same attributes: a `__Host-` cookie is only replaced by one like it. */
export const dropCookie = (response: Response, production: boolean, base: CookieBase): Response =>
  addCookie(response, production, base, '', 0)

/** Q6: the 7 digits of `__Host-number`; anything else is treated as absent. */
export function rememberedNumber(request: Request, production: boolean): PatientNumber | null {
  const value = readCookie(request, hostName(production, 'number'))
  return value !== null && normalisePatientNumber(value) === value ? value : null
}

export const carries = (request: Request, production: boolean, base: CookieBase): boolean =>
  readCookie(request, hostName(production, base)) !== null
