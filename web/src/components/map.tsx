// The office's schematic map (design-spec S5, R14; mockups/office.fa.html): one inline SVG the
// site serves itself, no tiles and no other origin. The streets and the labels are the
// drawing; the pin is placed from the configured coordinates. One drawing unit is about one
// metre, east to the right and north up. The drawing was made for DRAWN_FOR
// (config/map-drawing.yaml, a test keeps the two equal), where the pin's tip is at PIN; other
// coordinates move the pin by their distance in metres. The release check fails while the
// configured coordinates differ from the drawing's, so a moved office is redrawn, not just re-pinned.
// cr-1 (cr-1-4, cr-1-5; Decisions cr-1 11): no station and no building name; the office is
// labelled by its number, and the drawing is 50 units shorter. No coordinate above y = 200 moved.
import type { Lang, SiteConfig } from '@clinic/shared'
import type { ReactElement } from 'react'
import { digits } from '../format.js'
import { places } from '../i18n/places.js'

export const DRAWN_FOR = { lat: 35.76342180918459, lng: 51.444962346314256 } as const
export const VIEW = { width: 360, height: 250 } as const
const PIN = { x: 193, y: 146 } as const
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

interface Labels {
  name: string
  shariati: string
  ziba: string
  zafar: string
  mirdamad: string
  office: string
  unit: string
  north: string
  /** The centre of the office's two lines, clear of the north arrow. */
  officeX: number
}

// The drawing's own labels. English: W7 (no English office mockup).
const LABELS: Record<Lang, Labels> = {
  fa: {
    name: 'نقشهٔ ساده: مطب در خیابان زیبا (کودکان میناب)، پلاک ۵۸، کمی پس از ابتدای آن از خیابان شریعتی، بین ظفر و میرداماد.',
    shariati: 'خیابان شریعتی',
    ziba: 'خیابان زیبا (کودکان میناب)',
    zafar: 'به سوی ظفر',
    mirdamad: 'به سوی میرداماد',
    office: 'مطب، پلاک ۵۸',
    unit: 'طبقهٔ دوم، واحد ۴',
    north: 'شمال',
    officeX: 240,
  },
  en: {
    name: 'A simple map: the office at No. 58, Ziba St (Koodakan-e Minab), a short way in from Shariati St, between Zafar and Mirdamad.',
    shariati: 'Shariati St',
    ziba: 'Ziba St (Koodakan-e Minab)',
    zafar: 'to Zafar',
    mirdamad: 'to Mirdamad',
    office: 'Office, No. 58',
    unit: '2nd floor, Unit 4',
    north: 'North',
    officeX: 224,
  },
}

export function OfficeMap({ config, lang }: { config: SiteConfig; lang: Lang }): ReactElement {
  const l = LABELS[lang]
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
        <path className="st st--main" d="M120,10 V240" />
        <text x="120" y="70" textAnchor="middle" transform="rotate(-90 120 70)" dy="5">
          {l.shariati}
        </text>
        <text x="255" y="190" textAnchor="middle" className="t-soft">
          {l.ziba}
        </text>
        <path className="ar" d="M98,36 V18 m-5,6 5,-6 5,6" />
        <text x="52" y="32" textAnchor="middle" className="t-soft">
          {l.zafar}
        </text>
        <path className="ar" d="M144,214 V232 m-5,-6 5,6 5,-6" />
        <text x="206" y="230" textAnchor="middle" className="t-soft">
          {l.mirdamad}
        </text>
        <rect className="bldg" x={x - 17} y={y - 22} width="34" height="26" rx="3" />
        <path
          className="pin"
          data-pin={`${String(x)},${String(y)}`}
          d={`M${String(x)},${String(y)} c-10,-12 -15,-18 -15,-26 a15,15 0 0 1 30,0 c0,8 -5,14 -15,26Z`}
        />
        <circle className="pin-dot" cx={x} cy={y - 26} r="5" />
        <text x={l.officeX} y="60" textAnchor="middle" className="t-b">
          {l.office}
        </text>
        <text x={l.officeX} y="80" textAnchor="middle" className="t-soft">
          {l.unit}
        </text>
        <path className="ar" d="M338,30 V12 m-5,6 5,-6 5,6" />
        <text x="338" y="47" textAnchor="middle" className="t-soft">
          {l.north}
        </text>
      </svg>
      <figcaption className="map__credit">
        {before}
        <span lang="en" className="sys">
          OpenStreetMap
        </span>
        {after}
      </figcaption>
    </figure>
  )
}

/** The coordinates as text, six decimals, in the page's digits. */
export function coordinatesText(config: SiteConfig, lang: Lang): string {
  const { lat, lng } = config.office.coordinates
  const sep = lang === 'fa' ? '، ' : ', '
  const n = (v: number) =>
    lang === 'fa' ? digits(v.toFixed(6), 'fa').replace('.', '٫') : v.toFixed(6)
  return `${n(lat)}${sep}${n(lng)}`
}
