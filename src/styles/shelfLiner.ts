import { LinerSpaceError } from '../geometry/space'
import type { DielineLayout, FoldLine, Point } from '../geometry/types'
import { plainLiner, type Arc, type Size } from './plain'

import type { RectangularStop } from './rectangularStop'
import type { Perforation } from './perforatedDown'
import { bottleHoleClearance } from '../config/linerRules'
import { flushOpening, openingHinge, type SeatedOpening } from './flushOpening'

export { bottleHoleClearance }

export interface Bottle {
  size: Size
  circular: boolean
  capDiameter?: number
}

// The reference uses a three-legged shelf: two cheeks and a front leg of equal
// height. The carton fit deduction is applied upstream, once, to the liner.
const defaultProcess = {
  roundClearance: bottleHoleClearance,
  rectangularClearance: bottleHoleClearance,
  foldInset: 1,
  minimumRim: 3,
  riseFraction: 35 / 118,
  minimumRise: 8,
  wingRelief: 10,
}

type ShelfProcess = typeof defaultProcess

export function shelfLiner(size: Size, notch: number, bottle: Bottle, adjustment: Partial<ShelfProcess> = {}) {
  const process = { ...defaultProcess, ...adjustment }
  const [length, width, height] = size
  const [bottleLength, bottleWidth, bottleHeight] = bottle.size
  const inset = process.foldInset
  const shelfWidth = length - inset * 2
  const shelfDepth = width - inset * 2
  const rim = process.minimumRim
  const clearance = bottle.circular ? process.roundClearance : process.rectangularClearance
  const openingWidth = bottleLength + clearance
  const openingDepth = (bottle.circular ? bottleLength : bottleWidth) + clearance
  if (openingWidth <= 0 || openingDepth <= 0 || openingWidth + rim * 2 > shelfWidth || openingDepth + rim > shelfDepth) {
    throw new LinerSpaceError('瓶身开口周围需要留出承托边。请增大外盒的长和宽，或选择其他内衬款式。')
  }
  const rise = Math.min(bottleHeight * process.riseFraction, width - inset - rim, height - rim)
  if (rise < process.minimumRise || rise >= bottleHeight) {
    throw new LinerSpaceError('现有尺寸留不出足够的支脚高度。请检查瓶高和外盒尺寸。')
  }
  const relief = Math.min(process.wingRelief, rise / 2)
  const creaseStart = rise - relief * inset / rise
  const cStart = length
  const dStart = length + width
  const eStart = dStart + length
  const outerRight = eStart + width
  const left = dStart + inset
  const right = eStart - inset
  const leftWing = left - rise
  const rightWing = right + rise
  const deckFront = rise - shelfDepth
  const footEnd = deckFront - rise
  const lidX = dStart + length / 2
  const lidY = height + width

  const cutOutline: Point[][] = [
    // Floor on B, lid on D. The lower perimeter steps around both cheeks and the front foot.
    [[0, height], [0, -width], [length, -width], [length, 0], [leftWing, 0]],
    [[leftWing, rise - relief], [leftWing, deckFront], [left, deckFront], [left, footEnd],
      [right, footEnd], [right, deckFront], [rightWing, deckFront], [rightWing, rise - relief]],
    [[leftWing, rise - relief], [left, rise]],
    [[rightWing, rise - relief], [right, rise]],
    [[rightWing, 0], [outerRight, 0], [outerRight, height], [eStart, height],
      [eStart, lidY], [lidX + notch / 2, lidY]],
    [[lidX - notch / 2, lidY], [dStart, lidY], [dStart, height], [0, height]],
  ]
  const foldLines: FoldLine[] = [
    { a: [0, 0], b: [length, 0] },
    { a: [dStart, height], b: [eStart, height] },
    { a: [cStart, 0], b: [cStart, height] },
    { a: [dStart, creaseStart], b: [dStart, height] },
    { a: [eStart, creaseStart], b: [eStart, height] },
  ]
  const centerX = (left + right) / 2
  const seat=flushOpening(centerX,rise,[openingWidth,openingDepth],-1,bottle.circular,shelfDepth)
  const cut:SeatedOpening['cut']=seat.arc ? {arcIndex:1} : {pathIndex:cutOutline.length}
  const arcs: Arc[] = [{ center: [lidX, lidY], radius: notch / 2, start: 180, end: 360 }]
  if (seat.arc) arcs.push(seat.arc)
  else cutOutline.push(seat.path!)
  foldLines.push(...openingHinge(left,right,centerX,openingWidth,rise,!bottle.circular && seat.clearance===0))
  const reverseFolds:FoldLine[]=[
    { a: [left, rise], b: [left, deckFront] },
    { a: [right, rise], b: [right, deckFront] },
    { a: [left, deckFront], b: [right, deckFront] },
  ]
  const bottom = Math.min(-width, footEnd, deckFront)
  const shift = ([x, y]: Point): Point => [x + 5, y - bottom + 5]
  const layout: DielineLayout = {
    panels: [],
    cutOutline: cutOutline.map(path => path.map(shift)),
    foldLines: foldLines.map(({ a, b }) => ({ a: shift(a), b: shift(b) })),
    reverseFolds:reverseFolds.map(({a,b})=>({a:shift(a),b:shift(b)})),
    bounds: { width: outerRight + 10, height: lidY - bottom + 10 },
  }
  return {
    layout,
    form:'shelf' as const,
    arcs: arcs.map(arc => ({ ...arc, center: shift(arc.center) })),
    size,
    seatedOpenings:[{hinge:{a:shift([left,rise]),b:shift([right,rise])},direction:-1 as const,panelDepth:shelfDepth,cut}],
    support: {
      opening: [openingWidth, openingDepth] as Point,
      rise,
      width: shelfWidth,
      depth: shelfDepth,
    },
  }
}

// Other catalog styles share the same optional folding mesh.
export type LinerDrawing = Omit<ReturnType<typeof plainLiner>, 'root'> & {
  form?: 'shelf' | 'perforated' | 'threePanel'
  perforation?: Perforation
  seatedOpenings?: SeatedOpening[]
  rectangularStops?: RectangularStop[]
  foldPlates?: import('./heightLiner').FoldPlate[]
  liftWings?: FoldLine[]
  wallTrim?: {top:number; bottom:number}
  bottleBase?: number
  bodyBaseY?: number
  bottomExtension?: number
  stopHeightPlan?: import('../config/linerRules').HeightPlan
  stopWarning?: string
  shortened?: boolean
  root?: ReturnType<typeof plainLiner>['root']
  support?: ReturnType<typeof shelfLiner>['support']
}
