// Line icons, 24 px grid (design-spec "Icons and drawings"; paths from design/src/build.mjs).
// Decorative: every icon stands beside a text label, except the two profile glyphs (cr-4-3,
// DS-36), whose link carries the accessible name. (cr-4-3) Drawn in the project, inline: no icon
// library, icon font, sprite or file from another origin.
import type { ReactElement } from 'react'

const PATHS = {
  phone: [
    'M5 4h3.5l1.5 4-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2 4 1.5V18a2 2 0 0 1-2 2A14 14 0 0 1 3 6a2 2 0 0 1 2-2Z',
  ],
  calendar: ['M3.5 10h17M8 3v4M16 3v4'],
  pin: ['M12 21s-6.5-5.7-6.5-11a6.5 6.5 0 0 1 13 0c0 5.3-6.5 11-6.5 11Z'],
  clock: ['M12 7.5V12l3 2'],
  chev: ['M9 5l7 7-7 7'],
  /** (cr-10-1) The language control's chevron. */
  down: ['M6 9.5l6 6 6-6'],
  /** (cr-10-8) The patients' sign-in link; mirrored on right-to-left pages. */
  signin: [
    'M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14',
    'M4 12h10.5M11 8.5l3.5 3.5-3.5 3.5',
  ],
  check: ['M4.5 12.5l5 5 10-11'],
  /** (cr-11-T39) The menu of a visit's other actions. */
  dots: ['M5.5 12h.1M12 12h.1M18.5 12h.1'],
  menu: ['M4 7h16M4 12h16M4 17h16'],
  /** (cr-11-T37) The portal's sections and the profile menu. */
  home: ['M4 11.5 12 5l8 6.5V20h-5.5v-5h-5v5H4z'],
  people: [
    'M2.8 19.5c.6-3.3 3-5.2 6.2-5.2s5.6 1.9 6.2 5.2M15.5 5.6a3 3 0 0 1 0 5.8M17.6 14.6c2 .6 3.3 2.2 3.6 4.9',
  ],
  message: [
    'M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-5 4v-4H6.5A2.5 2.5 0 0 1 4 14.5z',
  ],
  inbox: ['M4 13h4.5l1.5 2.5h4l1.5-2.5H20', 'M6 5h12l2 8v6H4v-6z'],
  shield: ['M12 3.5 5 6.5v5.5c0 4.2 2.9 7.2 7 8.5 4.1-1.3 7-4.3 7-8.5V6.5z', 'm9 12 2 2 4-4.5'],
  key: ['m11.5 11.5 8-8M16 7l2.5 2.5M19 4l1.5 1.5'],
  swap: ['M2.5 19c.5-3 2.7-4.8 5.5-4.8M16 4.5 20 8l-4 3.5M20 8h-7M20 15.5 16 19l4-3.5M12 19h8'],
  out: ['M10 4H5.5A1.5 1.5 0 0 0 4 5.5v13A1.5 1.5 0 0 0 5.5 20H10M15 16l4-4-4-4M19 12H9'],
  /** (cr-11-T88) The look-up's magnifier. */
  search: ['m15 15 5 5'],
  /** The arrow of a way back: towards the start of the line, so mirrored on right-to-left pages. */
  back: ['M15 5l-7 7 7 7'],
  info: ['M12 11v5.5M12 7.6v.1'],
  /** (cr-11-T117) The four kinds of message: a circle with an i (`info`), a ticked circle, a
   *  triangle and an octagon with a cross. */
  ok: ['m8 12.4 2.8 2.8 5.2-6'],
  warn: ['M12 4 2.8 19.5h18.4L12 4Z', 'M12 10v4.5M12 17v.1'],
  stop: ['M8.5 3.5h7l5 5v7l-5 5h-7l-5-5v-7z', 'm9 9 6 6M15 9l-6 6'],
  lock: ['M8 10.5V8a4 4 0 0 1 8 0v2.5'],
  plus: ['M12 5v14M5 12h14'],
  /** (cr-4-7, DS-33) The note's close button. */
  close: ['M6 6l12 12M18 6 6 18'],
  print: ['M7 8V4h10v4M7 17H4.5V9.5h15V17H17M7 14h10v6H7z'],
  /** (cr-10-1) The language control. */
  globe: [
    'M3.5 12h17M12 3.5c2.6 2.4 3.9 5.2 3.9 8.5s-1.3 6.1-3.9 8.5c-2.6-2.4-3.9-5.2-3.9-8.5s1.3-6.1 3.9-8.5Z',
  ],
  /** (cr-4-3, DS-34, DS-36) The menu's clinic links, the footer's line for visitors outside
   *  Iran and the profile glyphs: `ICON` in design/src/build.mjs. */
  plane: ['M3 13.5 21 5l-4.5 15-4-6.5-9.5 0Z', 'm12.5 13.5 3.5-4'],
  /** (cr-11-T86) The menu's group of areas. */
  eye: ['M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z'],
  /** (cr-11-T55, DS-111) Delete for good. */
  bin: ['M5 7h14M9.5 7V4.5h5V7M7 7l1 13h8l1-13M10 11v6M14 11v6'],
  user: ['M4.8 20c.7-3.7 3.5-5.8 7.2-5.8s6.5 2.1 7.2 5.8'],
  doc: ['M6.5 3.5h8L18 7v13.5H6.5z', 'M14.2 3.6V7.3H18M9.5 12h5.5M9.5 15.5h5.5'],
  /** (cr-11-T38) The cards of the home: check-ups after an operation, figures, history. */
  repeat: [
    'M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4.5v4h-4M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 19.5v-4h4',
  ],
  bars: ['M4 20h16M7 16v-5M12 16V7M17 16v-8'],
  history: ['M12 7.5V12l3 2M3.5 12h2M12 20.5v-2'],
  /** (cr-11-T57) "Getting here". */
  metro: ['M5.5 11h13M9 20.5l1.5-4M15 20.5l-1.5-4M9 14v.1M15 14v.1'],
  bus: ['M4.5 11h15M8 20v-3M16 20v-3M3 8h1.5M19.5 8H21', 'M8.5 14v.1M15.5 14v.1'],
  car: ['M4 16v-3l2-5.5h12l2 5.5v3M4 16h16M4 16v2.5M20 16v2.5M7.5 13v.1M16.5 13v.1'],
  help: ['M9.5 9.7a2.6 2.6 0 1 1 3.8 2.3c-.9.5-1.3 1-1.3 1.9M12 16.7v.1'],
  calcheck: ['M3.5 10h17M8 3v4M16 3v4M9 15l2.2 2.2 3.9-4.2'],
  map: ['M9 5 3.5 7v12L9 17l6 2 5.5-2V5L15 7 9 5ZM9 5v12M15 7v12'],
  instagram: ['M16.6 7.4v.1'],
  linkedin: ['M8.2 11v5M8.2 8v.1M11.7 16v-5M11.7 13.3a2.1 2.1 0 0 1 4.2 0V16'],
  /** (cr-4-T14, DS-42) The WhatsApp link: a plain outline in the text colour, drawn in the
   *  design (`ICON.whatsapp`); nothing is loaded from WhatsApp. */
  whatsapp: [
    'M4 20l1.3-4.3A8 8 0 1 1 8.5 19L4 20Z',
    'M9.4 8.7c-.5 2.6 2.7 5.9 5.5 5.6l.8-1.3-1.7-1.1-.8.7c-.9-.4-1.6-1.1-2-2l.7-.8-1-1.7-1.5.6Z',
  ],
} as const

export type IconName = keyof typeof PATHS

/** Drawn for left to right and turned over on right-to-left pages. */
const DIRECTED: ReadonlySet<IconName> = new Set(['chev', 'signin', 'out', 'back'])

function Extra({ name }: { name: IconName }): ReactElement | null {
  switch (name) {
    case 'metro':
      return <rect x="5.5" y="3.5" width="13" height="13" rx="3" />
    case 'bus':
      return <rect x="4.5" y="4" width="15" height="13" rx="3" />
    case 'calendar':
    case 'calcheck':
      return <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
    case 'user':
      return <circle cx="12" cy="8" r="3.6" />
    case 'search':
      return <circle cx="10.5" cy="10.5" r="6" />
    case 'people':
      return <circle cx="9" cy="8.5" r="3.2" />
    case 'key':
      return <circle cx="8.5" cy="14.5" r="4" />
    case 'swap':
      return <circle cx="8" cy="8" r="3" />
    case 'instagram':
      return (
        <>
          <rect x="4" y="4" width="16" height="16" rx="4.6" />
          <circle cx="12" cy="12" r="3.6" />
        </>
      )
    case 'linkedin':
      return <rect x="4" y="4" width="16" height="16" rx="3" />
    case 'eye':
      return <circle cx="12" cy="12" r="2.8" />
    case 'pin':
      return <circle cx="12" cy="10" r="2.3" />
    case 'clock':
    case 'globe':
    case 'history':
    case 'help':
    case 'info':
    case 'ok':
      return <circle cx="12" cy="12" r="8.5" />
    case 'lock':
      return <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
    default:
      return null
  }
}

export function Icon({ name }: { name: IconName }): ReactElement {
  return (
    <svg
      className={DIRECTED.has(name) ? 'icon icon--dir' : 'icon'}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <Extra name={name} />
      {PATHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  )
}
