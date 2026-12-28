// The one password rule (cr-11-T22; openapi.yaml Q7; R53, D50, BA-103): every chosen password, in
// this order. The site's one-time passwords are outside it, and sign-in never applies it.
import {
  lengthOf,
  nameKey,
  PASSWORD_MIN,
  type PasswordErrorCode,
  type SiteConfig,
} from '@clinic/shared/core'
import { COMMON_PASSWORDS } from './common-passwords.js'

export const PASSWORD_MAX = 128
/** A shorter name or address part would refuse ordinary passwords by chance. */
const PART_MIN = 3
const OFFICE_WORD_MIN = 4

export interface PasswordOwner {
  /** The sign-in number, or a staff email. */
  signIn: string
  email: string | null
  /** The person's names, in either script; each word counts. */
  names: readonly string[]
  /** `officeWords(config)`. */
  office: readonly string[]
}

// A space of any kind, or a character nobody sees (the half-space included).
const UNSEEN = /[\s\p{Z}\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/u

/** One character repeated, or code points going up or down by one (digits wrap: 7890). */
function isRepeatOrRun(password: string): boolean {
  const points = Array.from(password.toLowerCase()).map((c) => c.codePointAt(0) ?? 0)
  const steps = points.slice(1).map((p, i) => {
    const before = points[i] ?? 0
    const step = p - before
    const digits = p >= 48 && p <= 57 && before >= 48 && before <= 57
    return digits && Math.abs(step) === 9 ? -Math.sign(step) : step
  })
  const [first] = steps
  return first !== undefined && Math.abs(first) <= 1 && steps.every((step) => step === first)
}

const words = (name: string): string[] => name.split(/\s+/).filter(Boolean)

/** The office's name: the doctor's, without the title, in each language and other spelling. */
export function officeWords(config: SiteConfig): string[] {
  const names = Object.values(config.doctor.name)
  return [
    ...names.flatMap((n) => words(n).slice(1)),
    ...config.doctor.other_spellings.flatMap((n) => words(n).slice(-1)),
  ].filter((w) => lengthOf(w) >= OFFICE_WORD_MIN)
}

function holdsOwn(password: string, owner: PasswordOwner): boolean {
  const key = nameKey(password)
  const localPart = (address: string): string => address.split('@')[0] ?? ''
  const parts = [
    localPart(owner.signIn),
    localPart(owner.email ?? ''),
    ...owner.names.flatMap(words),
  ].filter((p) => lengthOf(p) >= PART_MIN)
  return [...parts, ...owner.office].some((p) => key.includes(nameKey(p)))
}

/** The first refusal that applies, or null. `password` is as sign-in will compare it (NFC, Latin
 *  digits). */
export function checkPassword(
  password: string,
  owner: PasswordOwner,
  common: ReadonlySet<string> = COMMON_PASSWORDS,
): PasswordErrorCode | null {
  if (UNSEEN.test(password)) return 'space'
  if (lengthOf(password) < PASSWORD_MIN) return 'too_short'
  if (lengthOf(password) > PASSWORD_MAX) return 'too_long'
  if (isRepeatOrRun(password)) return 'repeat'
  if (holdsOwn(password, owner)) return 'personal'
  return common.has(password.toLowerCase()) ? 'common' : null
}
