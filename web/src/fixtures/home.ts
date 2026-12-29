// (cr-11-T38) The cards of a home, for the galleries.
import type { HomeCardKey, HomeCardVM } from '@clinic/shared/core'

/** (cr-11-T38) The cards as the server sends them: the ones with something waiting first. */
export const homeCards = (
  keys: readonly HomeCardKey[],
  counts: Partial<Record<HomeCardKey, number>> = {},
): HomeCardVM[] => {
  const counted: HomeCardKey[] = ['visits', 'messages', 'requests', 'my_requests', 'follow_ups']
  const cards = keys.map((key) => ({
    key,
    count: counts[key] ?? (counted.includes(key) ? 0 : null),
  }))
  const waits = (c: HomeCardVM) => (c.count ?? 0) > 0
  return [...cards.filter(waits), ...cards.filter((c) => !waits(c))]
}

/** The admin's cards (backend http/home.ts). */
export const ADMIN_CARDS: readonly HomeCardKey[] = [
  'visits',
  'patients',
  'messages',
  'requests',
  'follow_ups',
  'hours',
  'users',
  'reports',
  'history',
  'act',
]
