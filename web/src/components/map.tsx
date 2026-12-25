// The office's schematic map (design-spec S5, R14; mockups/office.fa.html): one inline SVG the
// site serves itself, no tiles and no other origin. The streets and the labels are the
// drawing; the pin is placed from the configured coordinates. One drawing unit is about one
// metre, east to the right and north up. The drawing was made for DRAWN_FOR
// (config/map-drawing.yaml, a test keeps the two equal), where the pin's tip is at PIN; other
// coordinates move the pin by their distance in metres. The release check fails while the
// configured coordinates differ from the drawing's, so a moved office is redrawn, not just re-pinned.
// cr-1 (cr-1-4, cr-1-5; Decisions cr-1 11): no station and no building name; the office is
// labelled by its number, and the drawing is 50 units shorter. No coordinate above y = 200 moved.
// cr-2-4b (S5, DS-14): the building is on the south side of Ziba St, so the pin (four fifths of its
// old size) and the dashed box are below the street line, the street's name above it, the office's
// labels beside the pin; the drawing is 12 units taller. The drawn-for coordinates are unchanged.
// cr-2 test pass 1 (DS-25): labels moved, not reworded, so none leaves the frame or meets another
// label, an arrow or the box under the 1.4.12 text spacing.
import type { Lang, SiteConfig } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { digits } from '../format.js'
import { dict } from '../i18n/index.js'
import { mapAr } from '../i18n/ar.js'
import { places } from '../i18n/places.js'
import { mapTg } from '../i18n/tg.js'

export const DRAWN_FOR = { lat: 35.76342180918459, lng: 51.444962346314256 } as const
export const VIEW = { width: 360, height: 262 } as const
export const PIN = { x: 193, y: 204 } as const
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

export interface MapLabels {
  name: string
  shariati: string
  ziba: string
  zafar: string
  mirdamad: string
  office: string
  unit: string
}

// The drawing's own labels (design src/build.mjs MAPT).
const LABELS: Record<Lang, MapLabels> = {
  fa: {
    name: 'نقشهٔ ساده: مطب در خیابان زیبا (کودکان میناب)، پلاک ۵۸، در ضلع جنوبی خیابان، کمی پس از ابتدای آن از خیابان شریعتی، بین ظفر و میرداماد. شمال در بالای نقشه است.',
    shariati: 'خیابان شریعتی',
    ziba: 'خیابان زیبا (کودکان میناب)',
    zafar: 'به سوی ظفر',
    mirdamad: 'به سوی میرداماد',
    office: 'مطب، پلاک ۵۸',
    unit: 'طبقهٔ دوم، واحد ۴',
  },
  en: {
    name: 'Simple map: the office is at No. 58 Ziba St (Koodakan-e Minab), on the south side of the street, a short way in from Shariati St, between Zafar and Mirdamad. North is at the top.',
    shariati: 'Shariati St',
    ziba: 'Ziba St (Koodakan-e Minab)',
    zafar: 'to Zafar',
    mirdamad: 'to Mirdamad',
    office: 'Office, No. 58',
    unit: '2nd floor, unit 4',
  },
  // (cr-2) In the Arabic and Tajik dictionaries, under their review gate.
  ar: mapAr,
  tg: mapTg,
}

/** (DS-14) Street names too long for the 221 units of Ziba street are set on two lines, broken
 *  before the bracket: the Tajik one is 232 units in Noto Sans and ran past the drawing's edge;
 *  (DS-25) the English one ran past it under the 1.4.12 text spacing. */
const ZIBA_TWO_LINES: Record<Lang, boolean> = { fa: false, en: true, ar: false, tg: true }

/** (DS-14, DS-25) Where Shariati street's name is centred along the street: the Tajik name is
 *  the longest (120 units in Noto Sans, 141 in a system font before the font arrives, more under
 *  the 1.4.12 text spacing), so it is centred 25 units lower, inside the drawing's top edge. */
const SHARIATI_MID: Record<Lang, number> = { fa: 70, en: 70, ar: 70, tg: 95 }

/** (DS-25; design src/build.mjs MAPP) Label positions with room for the 1.4.12 text spacing:
 *  the x of "to Zafar", the x and y of the office's second line, and (cr-10-7, DS-96) the x of the
 *  two lines of "to Mirdamad", which is too long for one line left of Shariati street.
 *  Arabic's second office line takes the English place (280, 220), not the design's (284, 212): in
 *  the product under the 1.4.12 spacing that line is 154 units wide, so at 284 it ran a unit past
 *  the right edge and its em box met the dashed box (e2e/office.spec.ts; noted for the designer). */
interface Place {
  zafarX: number
  toX: number
  nameX: number
  unitX: number
  unitY: number
}
const PLACE: Record<Lang, Place> = {
  fa: { zafarX: 52, toX: 66, nameX: 66, unitX: 282, unitY: 212 },
  en: { zafarX: 52, toX: 83, nameX: 56, unitX: 280, unitY: 220 },
  ar: { zafarX: 52, toX: 81, nameX: 66, unitX: 280, unitY: 220 },
  tg: { zafarX: 49, toX: 81, nameX: 55, unitX: 282, unitY: 212 },
}

function ZibaName({ name, lang }: { name: string; lang: Lang }): ReactElement | string {
  const cut = name.indexOf(' (')
  if (!ZIBA_TWO_LINES[lang] || cut < 0) return name
  return (
    <>
      <tspan x="248" dy="-18">
        {name.slice(0, cut)}
      </tspan>
      <tspan x="248" dy="18">
        {name.slice(cut + 1)}
      </tspan>
    </>
  )
}

export function OfficeMap({ config, lang }: { config: SiteConfig; lang: Lang }): ReactElement {
  const l = LABELS[lang]
  const at = PLACE[lang]
  const cut = l.mirdamad.lastIndexOf(' ')
  const [before, after] = places(lang).office.mapCredit
  const { x, y } = pinAt(config.office.coordinates)
  return (
    <figure className="map">
      <svg
        viewBox={`0 0 ${String(VIEW.width)} ${String(VIEW.height)}`}
        role="img"
        aria-label={l.name}
      >
        <path className="st" d="M131,161 H352" />
        <path className="st st--main" d="M120,10 V252" />
        <text
          x="120"
          y={SHARIATI_MID[lang]}
          textAnchor="middle"
          transform={`rotate(-90 120 ${String(SHARIATI_MID[lang])})`}
          dy="5"
        >
          {l.shariati}
        </text>
        <text x="248" y="141" textAnchor="middle" className="t-soft">
          <ZibaName name={l.ziba} lang={lang} />
        </text>
        <path className="ar" d="M102,36 V18 m-5,6 5,-6 5,6" />
        <text x={at.zafarX} y="32" textAnchor="middle" className="t-soft">
          {l.zafar}
        </text>
        <path className="ar" d="M102,214 V232 m-5,-6 5,6 5,-6" />
        <text x={at.toX} y="230" textAnchor="middle" className="t-soft">
          {l.mirdamad.slice(0, cut)}
        </text>
        <text x={at.nameX} y="251" textAnchor="middle" className="t-soft">
          {l.mirdamad.slice(cut + 1)}
        </text>
        <rect className="bldg" x={x - 17} y={y - 24} width="34" height="26" rx="3" />
        <path
          className="pin"
          data-pin={`${String(x)},${String(y)}`}
          d={`M${String(x)},${String(y)} c-8,-9.6 -12,-14.4 -12,-20.8 a12,12 0 0 1 24,0 c0,6.4 -4,11.2 -12,20.8Z`}
        />
        <circle className="pin-dot" cx={x} cy={Math.round((y - 20.8) * 10) / 10} r="4" />
        <text x="282" y="192" textAnchor="middle" className="t-b">
          {l.office}
        </text>
        <text x={at.unitX} y={at.unitY} textAnchor="middle" className="t-soft">
          {l.unit}
        </text>
        {/* (cr-10-7, DS-96) North: a drawn N, so no font changes it; the words are in the name. */}
        <g className="north" aria-hidden="true">
          <path className="north__n" d="M319,22 V8 h4.2 l5.6,8 V8 H333 V22 h-4.2 l-5.6,-8 V22 Z" />
          <path className="north__a" d="M326,27 L335.5,50 L326,44.5 L316.5,50 Z" />
        </g>
      </svg>
      <figcaption className="map__credit">
        {before}
        <span lang="en" dir="ltr" className="sys">
          OpenStreetMap
        </span>
        {after}
      </figcaption>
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
