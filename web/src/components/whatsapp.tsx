// (cr-4-T14; R15, BA-31, DS-42, standards 13c) The link to the office's WhatsApp chat.
import type { Lang, SiteConfig } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { dict } from '../i18n/index.js'
import { Icon } from './icons.js'

/** (cr-4-T14, BA-31, DS-42) The WhatsApp chip: only when `links.whatsapp` is set, a plain anchor
 *  to the configured WhatsApp chat address (`links.whatsapp`) with the drawn glyph; it loads nothing. */
export function WhatsAppChip({
  config,
  lang,
}: {
  config: SiteConfig
  lang: Lang
}): ReactElement | null {
  const href = config.links.whatsapp
  if (href === null) return null
  return (
    <a className="chip chip--wa" href={href} rel="noopener noreferrer">
      <Icon name="whatsapp" />
      {dict(lang).forms.abroad.whatsapp}
    </a>
  )
}
