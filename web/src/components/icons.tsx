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
  metro: ['M5.5 11h13M9 20.5l1.5-4M15 20.5l-1.5-4', 'M9 14v.1M15 14v.1'],
  lock: ['M8 10.5V8a4 4 0 0 1 8 0v2.5'],
  plus: ['M12 5v14M5 12h14'],
  car: ['M4 16v-3l2-5.5h12l2 5.5v3M4 16h16M4 16v2.5M20 16v2.5', 'M7.5 13v.1M16.5 13v.1'],
  print: ['M7 8V4h10v4M7 17H4.5V9.5h15V17H17M7 14h10v6H7z'],
} as const

export type IconName = keyof typeof PATHS

function Extra({ name }: { name: IconName }): ReactElement | null {
  switch (name) {
    case 'calendar':
      return <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
    case 'pin':
      return <circle cx="12" cy="10" r="2.3" />
    case 'clock':
    case 'info':
    case 'alert':
      return <circle cx="12" cy="12" r="8.5" />
    case 'metro':
      return <rect x="5.5" y="3.5" width="13" height="13" rx="3" />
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
