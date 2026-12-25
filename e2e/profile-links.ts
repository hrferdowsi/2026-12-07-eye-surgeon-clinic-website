// cr-9-2: the profile links the shipped configuration renders, so the specs follow config/site.yaml.
import { at, shippedConfig } from './cr4-scratch.js'

export interface ProfileLink {
  kind: 'instagram' | 'linkedin'
  /** The domain any link to this network points at. */
  host: string
  /** The configured address, or null when the pages must not link it (a sample or a placeholder). */
  href: string | null
  /** Whether the address may go into the structured data's `sameAs` (confirmed as well). */
  inSameAs: boolean
}

export function profileLinks(): ProfileLink[] {
  const links = at(shippedConfig(), 'links')
  return (['instagram', 'linkedin'] as const).map((kind) => {
    const entry = at(links, kind) as { value: string | null; sample?: true; confirmed?: true }
    const href = entry.sample || entry.value?.includes('REPLACE-ME') ? null : entry.value
    return { kind, host: `${kind}.com`, href, inSameAs: href !== null && entry.confirmed === true }
  })
}
