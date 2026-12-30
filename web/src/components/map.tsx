// The office's schematic map (design-spec S5, R14; mockups/office.fa.html): one inline SVG the
// site serves itself, no tiles and no other origin. The streets and the labels are the
// drawing; the pin is placed from the configured coordinates. One drawing unit is about one
// metre, east to the right and north up. The drawing was made for DRAWN_FOR
// (config/map-drawing.yaml, a test keeps the two equal), where the pin's tip is at PIN; other
// coordinates move the pin by their distance in metres. The release check fails while the
// configured coordinates differ from the drawing's, so a moved office is redrawn, not just re-pinned.
// (cr-11-T57; cr-11-55; BA-134, MK-69, DS-149) The user's own corrections: two streets, the bus stop
// without words, the metro, the north sign turned 30 degrees clockwise, no credit and no other
// name. Never mirrored: east is on the right in every language. Every copy is this component:
// the office page in four languages and the confirmation with its ticket, on screen and on paper.
import type { Lang, SiteConfig } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { digits } from '../format.js'
import { dict } from '../i18n/index.js'
import { mapAr } from '../i18n/ar.js'
import { mapTg } from '../i18n/tg.js'

export const DRAWN_FOR = { lat: 35.76342180918459, lng: 51.444962346314256 } as const
export const VIEW = { width: 360, height: 356 } as const
export const PIN = { x: 270, y: 167 } as const
const METRES_PER_DEGREE = 111_320

/** The pin's tip in drawing units for the configured coordinates. */
export function pinAt(coordinates: { lat: number; lng: number }): { x: number; y: number } {
  const east =
    (coordinates.lng - DRAWN_FOR.lng) *
    METRES_PER_DEGREE *
    Math.cos((DRAWN_FOR.lat * Math.PI) / 180)
  const north = (coordinates.lat - DRAWN_FOR.lat) * METRES_PER_DEGREE
  const round = (n: number) => Math.round(n * 10) / 10
  return { x: round(PIN.x + east), y: round(PIN.y - north) }
}

/** The drawing's words: content/messages.md, "The drawn map" (MK-69). A list is one label's lines. */
export interface MapLabels {
  /** The text alternative. */
  name: string
  shariati: string
  ziba: readonly [string, string]
  zafar: string
  mirdamad: string
  office: readonly string[]
  metro: readonly string[]
}

const LABELS: Record<Lang, MapLabels> = {
  fa: {
    name: 'نقشهٔ راه مطب؛ نشانهٔ شمال رو به بالا و راست است. خیابان شریعتی از ظفر در شمال به میرداماد در جنوب می‌رود. مطب در پلاک ۵۸ خیابان زیبا (کودکان میناب) است: شرق خیابان شریعتی، ضلع جنوبی خیابان زیبا. یک ایستگاه اتوبوس در همان سمت خیابان شریعتی، کمی جنوب‌تر از خیابان زیبا است. مترو شریعتی در سمت غرب خیابان شریعتی، باز هم جنوب‌تر است.',
    shariati: 'خیابان شریعتی',
    ziba: ['خیابان زیبا', '(کودکان میناب)'],
    zafar: 'به سمت ظفر',
    mirdamad: 'به سمت میرداماد',
    office: ['مطب، پلاک ۵۸'],
    metro: ['مترو شریعتی'],
  },
  en: {
    name: 'Map of the way to the office; the north sign points up and to the right. Shariati St runs from Zafar in the north to Mirdamad in the south. The office is at No. 58 Ziba St (Koodakan-e Minab), east of Shariati St, on the south side of Ziba St. A bus stop is on the same side of Shariati St, a little south of Ziba St. Shariati metro is on the west side of Shariati St, further south.',
    shariati: 'Shariati St',
    ziba: ['Ziba St', '(Koodakan-e Minab)'],
    zafar: 'To Zafar',
    mirdamad: 'To Mirdamad',
    office: ['Office, No. 58'],
    metro: ['Shariati', 'metro'],
  },
  // (cr-2) In the Arabic and Tajik dictionaries, under their review gate.
  ar: mapAr,
  tg: mapTg,
}

/** One label, a line to each <tspan>, each at its own height: WebKit passes over a `dy` in text that
 *  runs right to left and drew both lines on one (bug cr-11-sit1-mobile-1). */
function Lines({
  x,
  y,
  lines,
  dy,
}: {
  x: number
  y: number
  lines: readonly string[]
  dy: number
}): ReactElement {
  return (
    <>
      {lines.map((line, i) => (
        <tspan key={line} x={x} y={y + i * dy}>
          <Figures text={line} />
        </tspan>
      ))}
    </>
  )
}

/** Latin figures in an Arabic label keep their own direction. */
function Figures({ text }: { text: string }): ReactElement {
  const cut = text.search(/[0-9]+$/)
  if (cut <= 0) return <>{text}</>
  return (
    <>
      {text.slice(0, cut)}
      <tspan className="ltr">{text.slice(cut)}</tspan>
    </>
  )
}

export function OfficeMap({ config, lang }: { config: SiteConfig; lang: Lang }): ReactElement {
  const l = LABELS[lang]
  const { x, y } = pinAt(config.office.coordinates)
  return (
    <figure className="map">
      <svg
        viewBox={`0 0 ${String(VIEW.width)} ${String(VIEW.height)}`}
        role="img"
        aria-label={l.name}
      >
        <path className="st" d="M131,124 H352" />
        <path className="st st--main" d="M120,10 V346" />
        <text x="120" y="226" textAnchor="middle" transform="rotate(-90 120 226)" dy="5">
          {l.shariati}
        </text>
        <text textAnchor="middle" className="t-soft">
          <Lines x={236} y={88} lines={l.ziba} dy={18} />
        </text>
        <path className="ar" d="M120,38 V20 m-5,6 5,-6 5,6" />
        <text x="54" y="34" textAnchor="middle" className="t-soft">
          {l.zafar}
        </text>
        <path className="ar" d="M120,322 V340 m-5,-6 5,6 5,-6" />
        {/* It runs away from the arrow, to the right, in every language. */}
        <text
          x="136"
          y="336"
          textAnchor={dict(lang).dir === 'rtl' ? 'end' : 'start'}
          className="t-soft"
        >
          {l.mirdamad}
        </text>
        <rect className="bldg" x={x - 20} y={y - 31} width="40" height="34" rx="3" />
        <path
          className="pin"
          data-pin={`${String(x)},${String(y)}`}
          d={`M${String(x)},${String(y)} c-8,-9.6 -12,-14.4 -12,-20.8 a12,12 0 0 1 24,0 c0,6.4 -4,11.2 -12,20.8Z`}
        />
        <circle className="pin-dot" cx={x} cy={Math.round((y - 20.8) * 10) / 10} r="4" />
        <text textAnchor="middle" className="t-b">
          <Lines x={270} y={192} lines={l.office} dy={20} />
        </text>
        <rect className="stop__box" x="136" y="204" width="26" height="22" rx="5" />
        <path
          className="stop__bus"
          d="M142,209.5 h14 a1.5,1.5 0 0 1 1.5,1.5 v9 a1.5,1.5 0 0 1 -1.5,1.5 h-14 a1.5,1.5 0 0 1 -1.5,-1.5 v-9 a1.5,1.5 0 0 1 1.5,-1.5 Z M142,216.5 h14 M143.5,221.5 v1.8 M154.5,221.5 v1.8"
        />
        <circle className="stop__wheel" cx="144.5" cy="219" r="1.1" />
        <circle className="stop__wheel" cx="153.5" cy="219" r="1.1" />
        <rect className="metro" x="41" y="244" width="26" height="22" rx="5" />
        <path
          className="metro-m"
          d="M46,262 V248 h2.6 l5.4,8 5.4,-8 H62 V262 h-3.2 v-8.6 l-4.8,7 -4.8,-7 V262 Z"
        />
        <text textAnchor="middle" className="t-soft">
          <Lines x={54} y={284} lines={l.metro} dy={18} />
        </text>
        {/* North, 30 degrees clockwise: a drawn N, so no font changes it; the words are in the name. */}
        <g className="north" aria-hidden="true">
          <g transform="rotate(30 324 32)">
            <path
              className="north__n"
              d="M317,25 V11 h4.2 l5.6,8 V11 H331 V25 h-4.2 l-5.6,-8 V25 Z"
            />
            <path className="north__a" d="M324,30 L333.5,53 L324,47.5 L314.5,53 Z" />
          </g>
        </g>
      </svg>
    </figure>
  )
}

/** The decimal separator of the page's digits: Persian «٫» with Persian digits, "." with Latin. */
const DECIMAL: Record<Lang, string> = { fa: '٫', en: '.', ar: '.', tg: '.' }

/** The coordinates as text, six decimals, in the page's digits and list separator. */
export function coordinatesText(config: SiteConfig, lang: Lang): string {
  const { lat, lng } = config.office.coordinates
  const n = (v: number) => digits(v.toFixed(6), lang).replace('.', DECIMAL[lang])
  return `${n(lat)}${dict(lang).listSep}${n(lng)}`
}
