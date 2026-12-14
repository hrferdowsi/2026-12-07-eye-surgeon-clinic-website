// Line icons, 24 px grid (design-spec "Icons and drawings"; paths from design/src/build.mjs).
// Decorative: every icon stands beside a text label.
import type { ReactElement } from 'react'

const PATHS = {
  phone: [
    'M5 4h3.5l1.5 4-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2 4 1.5V18a2 2 0 0 1-2 2A14 14 0 0 1 3 6a2 2 0 0 1 2-2Z',
  ],
  calendar: ['M3.5 10h17M8 3v4M16 3v4'],
  pin: ['M12 21s-6.5-5.7-6.5-11a6.5 6.5 0 0 1 13 0c0 5.3-6.5 11-6.5 11Z'],
  clock: ['M12 7.5V12l3 2'],
  chev: ['M9 5l7 7-7 7'],
  check: ['M4.5 12.5l5 5 10-11'],
  menu: ['M4 7h16M4 12h16M4 17h16'],
  info: ['M12 11v5.5M12 7.6v.1'],
  alert: ['M12 7.5v5.5M12 16.4v.1'],
  lock: ['M8 10.5V8a4 4 0 0 1 8 0v2.5'],
  plus: ['M12 5v14M5 12h14'],
  /** (cr-4-7, DS-33) The note's close button. */
  close: ['M6 6l12 12M18 6 6 18'],
  print: ['M7 8V4h10v4M7 17H4.5V9.5h15V17H17M7 14h10v6H7z'],
  /** (cr-2, DS-3) The language switch. */
  globe: [
    'M3.5 12h17M12 3.5c2.6 2.4 3.9 5.2 3.9 8.5s-1.3 6.1-3.9 8.5c-2.6-2.4-3.9-5.2-3.9-8.5s1.3-6.1 3.9-8.5Z',
  ],
} as const

export type IconName = keyof typeof PATHS

function Extra({ name }: { name: IconName }): ReactElement | null {
  switch (name) {
    case 'calendar':
      return <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
    case 'pin':
      return <circle cx="12" cy="10" r="2.3" />
    case 'clock':
    case 'globe':
    case 'info':
    case 'alert':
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
      className={name === 'chev' ? 'icon icon--dir' : 'icon'}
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
