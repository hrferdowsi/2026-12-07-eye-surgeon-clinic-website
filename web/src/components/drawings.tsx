// The drawings (design-spec "Icons and drawings"), ported from design/src/build.mjs: the eye
// sketches of the areas, the creeper sprig and the leaves mark. All decorative.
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
      data-decor=""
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

type DecorName = 'bough' | 'sprig' | 'leaves'
/** (design/src/build.mjs, DECOR) The view box; the stems, each before the leaves or after them; the
 *  leaves as x, y, turn, scale and colour. */
const DECOR: Record<
  DecorName,
  {
    size: readonly [number, number]
    stems: readonly string[]
    leaves: readonly (readonly [number, number, number, number, number])[]
  }
> = {
  bough: {
    size: [120, 140],
    stems: ['M126,-5 C108 16 88 24 68 48', 'M68,48 L65,59'],
    leaves: [
      [107, 13.1, -11, 0.8, 2],
      [91.9, 25, -191, 0.74, 3],
      [76.4, 38.8, -35, 0.64, 1],
    ],
  },
  sprig: {
    size: [56, 96],
    stems: ['M50,-3 C40 14 28 36 18 66'],
    leaves: [
      [40.6, 13.7, -102, 0.78, 2],
      [30, 35.1, -206, 0.8, 1],
      [18, 66, -162, 0.88, 3],
    ],
  },
  leaves: {
    size: [96, 44],
    stems: ['M43,7 L37,12', 'M92,24 L85,27'],
    leaves: [
      [37, 12, -106, 1, 2],
      [85, 27, -78, 0.8, 1],
    ],
  },
}

/** (cr-11-T125; brand.md 6, DS-154, DS-155) The autumn drawings beside the branch: still, never under
 *  a word, never printed. `light` is for a light ground. The build weighs every `data-decor`. */
export function Decor({ name, light = false }: { name: DecorName; light?: boolean }): ReactElement {
  const { size, stems, leaves } = DECOR[name]
  const [w, h] = size
  return (
    <svg
      className={light ? 'decor decor--light' : 'decor'}
      data-decor=""
      viewBox={`0 0 ${String(w)} ${String(h)}`}
      width={w}
      height={h}
      aria-hidden="true"
      focusable="false"
    >
      {stems.map((d) => (
        <path key={d} className="stem" d={d} />
      ))}
      {leaves.map(([x, y, a, s, c]) => (
        <path
          key={x}
          className={`leaf c${String(c)}`}
          transform={`translate(${String(x)} ${String(y)}) rotate(${String(a)}) scale(${String(s)})`}
          d={LEAF}
        />
      ))}
      {name === 'bough' ? (
        <path
          className="fruit"
          transform="translate(30 39) rotate(187 33 40)"
          d="M28,20 L26.5,11 L30.5,14.5 L33,9 L35.5,14.5 L39.5,11 L38,20 C48,23 55,31 55,40 C55,52 45,61 33,61 C21,61 11,52 11,40 C11,31 18,23 28,20Z"
        />
      ) : null}
    </svg>
  )
}

/** (cr-11-T97; brand.md 2a, DS-151) The logo in the public header: two leaves half a turn apart
 *  around a round iris (design/icons/mark.svg). Never mirrored, turned or animated. */
export function Mark(): ReactElement {
  return (
    <svg className="mark" viewBox="3 12 58 40" aria-hidden="true" focusable="false">
      <path d="M4 34A31 31 0 0 1 56 22A48 48 0 0 0 4 34ZM60 30A31 31 0 0 1 8 42A48 48 0 0 0 60 30Z" />
      <circle cx="32" cy="32" r="8.5" />
    </svg>
  )
}
