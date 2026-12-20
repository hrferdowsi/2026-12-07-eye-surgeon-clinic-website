// The drawings (design-spec "Icons and drawings"), ported from design/src/build.mjs: the eye
// sketches of the areas, the creeper sprig, the setar strings and the eye mark. All decorative.
// The per-element values of the mockups (--from, --i) are classes here (.mv, .leaf.i0 to .i7).
import type { ReactElement } from 'react'

export type Drawing = 'squint' | 'eyelid' | 'tear' | 'orbit' | 'cataract' | 'laser'

const lid = (x: number, up: number, low: number) =>
  `M${String(x + 2)},22 Q${String(x + 30)},${String(up)} ${String(x + 58)},22 Q${String(x + 30)},${String(low)} ${String(x + 2)},22Z`

interface EyeProps {
  id: string
  x: number
  up?: number
  low?: number
  iris?: number
  accent?: boolean
  moves?: boolean
  cloud?: boolean
}

function Eye({
  id,
  x,
  up = 2,
  low = 40,
  iris = 30,
  accent = false,
  moves = false,
  cloud = false,
}: EyeProps) {
  const d = lid(x, up, low)
  const ball = (
    <>
      <circle className={accent ? 'd' : 'i'} cx={x + iris} cy="21" r="10" />
      <circle
        className={accent ? 'w' : cloud ? 'd' : 'p'}
        cx={x + iris}
        cy="21"
        r={cloud ? 5.5 : 3.8}
      />
    </>
  )
  return (
    <>
      <clipPath id={id}>
        <path d={d} />
      </clipPath>
      <path className="w" d={d} />
      <g clipPath={`url(#${id})`}>{moves ? <g className="mv">{ball}</g> : ball}</g>
      <path className="l" pathLength={1} d={d} />
    </>
  )
}

function SketchBody({ drawing, id }: { drawing: Drawing; id: string }): ReactElement {
  const left = <Eye id={`${id}a`} x={4} />
  switch (drawing) {
    case 'squint':
      return (
        <>
          {left}
          <Eye id={`${id}b`} x={72} iris={17} accent moves />
        </>
      )
    case 'eyelid':
      return (
        <>
          {left}
          <Eye id={`${id}b`} x={72} up={15} />
          <path className="d droop" d="M74,22 Q102,2 130,22 Q102,15 74,22Z" />
          <path className="l" pathLength={1} d="M74,22 Q102,2 130,22" />
        </>
      )
    case 'tear':
      return (
        <>
          {left}
          <Eye id={`${id}b`} x={72} />
          <path
            className="d drop"
            d="M84,29.5 C84,29.5 79.5,35 79.5,38.2 a4.5,4.5 0 0 0 9,0 C88.5,35 84,29.5 84,29.5Z"
          />
        </>
      )
    case 'orbit':
      return (
        <>
          {left}
          <g className="wide">
            <Eye id={`${id}b`} x={72} up={-9} low={49} accent />
          </g>
        </>
      )
    case 'cataract':
      return (
        <>
          {left}
          <Eye id={`${id}b`} x={72} cloud />
        </>
      )
    // (cr-6-4) Laser vision correction: a thin beam meeting the front of the second eye
    // (design/icons/laser-vision.svg).
    case 'laser':
      return (
        <>
          {left}
          <Eye id={`${id}b`} x={72} />
          <path className="d" d="M121.5,0 l3.2,2.2 -19.4,17.2 -1.3,-1.4Z" />
        </>
      )
  }
}

/** A pair of eyes, one showing the condition. `id` makes the clip paths unique on the page. */
export function Sketch({ drawing, id }: { drawing: Drawing; id: string }): ReactElement {
  return (
    <svg
      className="sketch"
      viewBox="0 0 136 46"
      width="136"
      height="46"
      aria-hidden="true"
      focusable="false"
    >
      <SketchBody drawing={drawing} id={id} />
    </svg>
  )
}

const LEAF = 'M0,0 C-11,-9 -10,-25 0,-34 C10,-25 11,-9 0,0Z'
const LEAVES: readonly (readonly [number, number, number, number, number])[] = [
  [172, 12, 120, 0.9, 1],
  [150, 27, -70, 0.8, 2],
  [128, 40, 150, 1.1, 1],
  [106, 56, -95, 0.9, 3],
  [88, 72, 160, 1.15, 2],
  [66, 96, -110, 0.85, 1],
  [48, 118, 170, 1, 3],
  [22, 148, -145, 0.95, 1],
]

/** The creeper sprig on the dark panels (Motion 11). */
export function Branch(): ReactElement {
  return (
    <svg
      className="branch"
      viewBox="0 0 200 190"
      width="200"
      height="190"
      aria-hidden="true"
      focusable="false"
    >
      <path className="stem" pathLength={1} d="M194,-4 C156,26 122,40 92,70 S42,120 22,148" />
      {LEAVES.map(([x, y, a, s, c], i) => (
        <g
          key={i}
          transform={`translate(${String(x)} ${String(y)}) rotate(${String(a)}) scale(${String(s)})`}
        >
          <path className={`leaf c${String(c)} i${String(i)}`} d={LEAF} />
        </g>
      ))}
    </svg>
  )
}

/** The setar strings, plucked once by site.js (Motion 14). */
export function Strings(): ReactElement {
  return (
    <svg
      className="strings"
      data-in=""
      viewBox="0 0 400 44"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      {[8, 18, 28, 38].map((y) => (
        <path key={y} d={`M0,${String(y)} Q200,${String(y - 12)} 400,${String(y)}`} />
      ))}
    </svg>
  )
}

/** The eye mark of the header. */
export function Mark(): ReactElement {
  return (
    <svg className="mark" viewBox="0 0 34 34" aria-hidden="true" focusable="false">
      <path className="ln" d="M3,17 Q17,4 31,17 Q17,30 3,17Z" />
      <circle className="ir" cx="17" cy="17" r="5.5" />
    </svg>
  )
}
