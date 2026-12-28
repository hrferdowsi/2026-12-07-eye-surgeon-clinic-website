// (cr-11, openapi.yaml Q2) The calling code stored beside a number. A statement that writes a
// number writes its code with it; a reader that finds a number without one derives it here too.
import { splitPhone } from '@clinic/shared/core'

export const codeOf = (e164: string | null): string | null =>
  e164 === null ? null : (splitPhone(e164)?.cc ?? null)
