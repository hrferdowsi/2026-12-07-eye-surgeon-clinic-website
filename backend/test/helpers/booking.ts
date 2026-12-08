import { bookingForm, type BookingData, type FormBody, type SiteConfig } from '@clinic/shared'
import { BODIES } from '@clinic/shared/fixtures'

/** A valid booking body through the shared form rules, with fields replaced. */
export function bookingData(config: SiteConfig, over: Record<string, string> = {}): BookingData {
  const body: FormBody = { ...BODIES.booking, ...over }
  const result = bookingForm(config, body)
  if (!result.ok) throw new Error(`fixture body refused: ${JSON.stringify(result.errors)}`)
  return result.data
}
