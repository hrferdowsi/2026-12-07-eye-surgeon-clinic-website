// The office hours as a test reads them: from the configuration the test runs with (standards
// section 13a), never written in the test as a property of the office.
import { parseConfig, type SiteConfig } from '@clinic/shared'
import { configTree } from '@clinic/shared/fixtures'

const toMinutes = (time: string): number => {
  const [h = 0, m = 0] = time.split(':').map(Number)
  return h * 60 + m
}

export function addMinutes(time: string, minutes: number): string {
  const total = toMinutes(time) + minutes
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`
}

/** Start times (HH:MM) of one office day: opening time, then every `slot_minutes` while a whole time fits before closing. */
export function dayTimes(config: SiteConfig): string[] {
  const { opens, closes } = config.hours
  const length = config.booking.slot_minutes
  const times: string[] = []
  for (let t = toMinutes(opens); t + length <= toMinutes(closes); t += length) {
    times.push(addMinutes('00:00', t))
  }
  return times
}

/** The sample configuration with only the closing time changed. */
export function configClosingAt(closes: string): SiteConfig {
  const tree = configTree('sample')
  const closing: unknown = Reflect.get(
    Reflect.get(Reflect.get(tree as object, 'hours') as object, 'closes') as object,
    'value',
  )
  if (typeof closing !== 'string') throw new Error('no hours.closes in the sample')
  Reflect.set(
    Reflect.get(Reflect.get(tree as object, 'hours') as object, 'closes') as object,
    'value',
    closes,
  )
  return parseConfig(tree, `sample closing at ${closes}`)
}
