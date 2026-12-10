// The sharing image template (design-spec S24; mockups/share.html; R18, D9): 1200 by 630 px,
// type only, one per language. `npm run share-images -w web` screenshots it into the two
// committed PNG files; `templateHash` is written beside them, and a test fails when the template
// (words, configuration facts or style) changed and the images were not made again.
import { createHash } from 'node:crypto'
import type { Lang, SiteConfig } from '@clinic/shared'
import { dict } from '../i18n/index.js'

/** R18: each image under 60 kB. */
export const SHARE_LIMIT = 60_000
export const SHARE_SIZE = { width: 1200, height: 630 } as const

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The page Playwright screenshots. `font` is the address of the language's web font. */
export function shareHtml(
  config: SiteConfig,
  lang: Lang,
  areaNames: readonly string[],
  font: string,
): string {
  const t = dict(lang)
  const family = lang === 'fa' ? 'Vazirmatn' : 'Atkinson Hyperlegible Next'
  // The short office line of the design ("تهران، خیابان شریعتی", "Shariati St, Tehran"): the
  // configured line's first two parts. (cr-1, Decisions cr-1 3) The band is two rows: the office
  // line, then the five area names.
  const sep = lang === 'fa' ? '، ' : ', '
  const office = config.office.office_line[lang].split(sep).slice(0, 2).join(sep)
  const role = lang === 'fa' ? config.doctor.role.fa : `${config.doctor.role.en}, Tehran, Iran`
  return `<!doctype html><html lang="${lang}" dir="${t.dir}"><head><meta charset="utf-8"><style>
@font-face{font-family:"${family}";src:url("${font}") format("woff2");font-weight:100 900}
html,body{margin:0}
.share{box-sizing:border-box;width:1200px;height:630px;background:#0f2a20;color:#faf4ea;font-family:"${family}";padding:78px 96px 0;display:flex;flex-direction:column;justify-content:space-between;-webkit-font-smoothing:antialiased}
p{margin:0}
.name{font-size:${lang === 'fa' ? '104' : '100'}px;font-weight:800;line-height:${lang === 'fa' ? '1.3' : '1.1'};letter-spacing:${lang === 'fa' ? '0' : '-0.02em'}}
.role{font-size:44px;font-weight:500;color:#e6b04a;line-height:1.5;margin-block-start:12px}
.foot{font-size:32px;line-height:1.5;background:#faf4ea;color:#1b2233;margin-inline:-96px;padding:29px 96px;display:flex;flex-direction:column;gap:5px;border-block-start:6px solid #b4232c}
.foot span{white-space:nowrap}
</style></head><body><div class="share"><div><p class="name">${esc(config.doctor.name[lang])}</p><p class="role">${esc(role)}</p></div><p class="foot"><span><b>${esc(t.officeLabel)}</b> ${esc(office)}</span><span>${esc(areaNames.join(' · '))}</span></p></div></body></html>`
}

/** The hash of both templates, with the font addresses left out (they change per run). */
export function templateHash(config: SiteConfig, areas: Record<Lang, readonly string[]>): string {
  const h = createHash('sha256')
  for (const lang of ['fa', 'en'] as const) h.update(shareHtml(config, lang, areas[lang], 'font'))
  return h.digest('hex')
}
