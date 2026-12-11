import type { DielineLayout, FoldLine, Point } from '../geometry/types'
import type { Arc, Size } from './plain'

/** Opposite tuck carton from the isolated outer blank in the small glass bottle job. */
export function outerCarton([length, width, height]: Size) {
  if (![length, width, height].every(Number.isFinite) || length < 18 || width < 13 || height < 9) {
    throw new Error('此外盒款的面板尺寸至少为 18 × 13 × 9 mm。')
  }
  const b = length
  const c = b + width
  const d = c + length
  const e = d + width
  const lidDepth = width + 0.3
  const shoulder = width / 2 + 2
  const relief = 3 / Math.sqrt(2)
  const cutOutline: Point[][] = []
  const foldLines: FoldLine[] = []
  const arcs: Arc[] = []

  function tuck(x: number, y: number, side: 1 | -1) {
    const left = x + 8
    const right = x + length - 8
    const top = y + side * lidDepth
    const arcY = top + side * 7.5
    cutOutline.push(
      [[x, y], [x, top], [left, top], [left, top - side * 1.5]],
      [[x + 0.5, top], [x + 0.5, arcY]],
      [[left, arcY + side * 7.5], [right, arcY + side * 7.5]],
      [[x + length - 0.5, arcY], [x + length - 0.5, top]],
      [[right, top - side * 1.5], [right, top], [x + length, top], [x + length, y]],
    )
    arcs.push(
      { center: [left, arcY], radius: 7.5, start: side === 1 ? 90 : 180, end: side === 1 ? 180 : 270 },
      { center: [right, arcY], radius: 7.5, start: side === 1 ? 0 : 270, end: side === 1 ? 90 : 360 },
    )
    foldLines.push(
      { a: [left, top - side * 0.7], b: [right, top - side * 0.7] },
      { a: [x, y + side * 0.5], b: [x + length, y + side * 0.5] },
    )
  }
  function dust(x: number, span: number, y: number, side: 1 | -1, mirror: boolean, end = false) {
    const sx = (offset: number) => x + (mirror ? span - offset : offset)
    const offset = end ? 2.275085746 : relief
    const rise = end ? 1.955501176 : relief
    const points: Point[] = [
      [sx(0), y], [sx(3), y + side * 3], [sx(3), y + side * shoulder],
      [sx(span - 5.4), y + side * shoulder], [sx(span - offset), y + side * (6 + rise)],
      [sx(span), y + side * 6], [sx(span), y],
    ]
    cutOutline.push(end ? points.slice(0, -1) : points)
    foldLines.push({ a: [points[0][0], y], b: [points[6][0], y] })
  }

  tuck(0, height, 1)
  tuck(c, 0, -1)
  dust(b, width - 0.6, height, 1, false)
  dust(b + 0.6, width - 0.6, 0, -1, true)
  // The terminal wall carries the 0.6 mm relief only at the top.
  const beforeLast = cutOutline.length
  dust(d + 0.6, width - 1.2, height, 1, true)
  const topFlap = cutOutline[beforeLast]
  topFlap[1][0] = e - 3
  topFlap[2][0] = e - 3
  topFlap[3][0] = d + 6
  dust(d, width - 0.6, 0, -1, false, true)
  cutOutline.push(
    [[0, 0], [-15, 4], [-15, height - 4], [0, height]],
    [[c - 0.6, height], [d + 0.6, height]],
    [[0, 0], [b + 0.6, 0]],
    [[e - 0.6, height], [e - 0.6, -6]],
  )
  for (const x of [0, b, c, d]) foldLines.push({ a: [x, 0], b: [x, height] })

  const shift = ([x, y]: Point): Point => [x + 20, y + lidDepth + 20]
  const layout: DielineLayout = {
    panels: [],
    cutOutline: cutOutline.map(path => path.map(shift)),
    foldLines: foldLines.map(({ a, b }) => ({ a: shift(a), b: shift(b) })),
    bounds: { width: e + 24.4, height: height + 2 * (lidDepth + 15) + 10 },
  }
  return { layout, arcs: arcs.map(arc => ({ ...arc, center: shift(arc.center) })) }
}
