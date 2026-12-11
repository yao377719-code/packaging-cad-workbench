import { computeFlatLayout } from '../geometry/layout'
import type { FaceRole, HingeEdge, PanelNode, Point } from '../geometry/types'

export type Size = [number, number, number]
export interface Arc {
  center: Point
  radius: number
  start: number
  end: number
  feature?: 'semicircleTab'
}

export function plainLiner([length, width, height]: Size, notchDiameter: number) {
  const radius = notchDiameter / 2
  if (!Number.isFinite(radius) || radius <= 0 || notchDiameter >= length || radius >= width) {
    throw new Error('手指缺口直径须小于内衬长，半径须小于盖深。')
  }
  const quarter = Math.PI / 2
  function panel(id: string, name: string, face: FaceRole, w: number, h: number,
    parentEdge?: HingeEdge, foldAngle = 0, children: PanelNode[] = []): PanelNode {
    return { id, name, face, w, h, parentEdge, foldAngle, hinged: !!parentEdge, children }
  }
  const lid = panel('A', '上盖', 'top', length, width, 'top', -quarter)
  // Only the folding mesh samples the curve. The flat layout and DXF use an exact ARC.
  lid.foldStart = 0.65
  const base = panel('F', '底盖', 'bottom', length, width, 'bottom', -quarter)
  base.foldStart = 0.65
  const wallE = panel('E', '短面', 'left', width, height, 'right', quarter)
  const wallD = panel('D', '长面', 'back', length, height, 'right', quarter, [base, wallE])
  const wallC = panel('C', '短面', 'right', width, height, 'right', quarter, [wallD])
  for (const wall of [wallC, wallD, wallE]) wall.foldEnd = 0.65
  const root = panel('B', '长面', 'front', length, height, undefined, 0, [lid, wallC])
  const layout = computeFlatLayout(root)
  const lidFlat = layout.panels.find(({ id }) => id === lid.id)!
  const [left, topBase] = lidFlat.origin
  const top = topBase + width
  const center: Point = [left + length / 2, top]
  const arc: Arc = { center, radius, start: 180, end: 360 }
  const [notchLeft, notchRight]: Point[] = [[center[0] - radius, top], [center[0] + radius, top]]
  layout.cutOutline = layout.cutOutline.flatMap(path => {
    const index = path.findIndex((a, i) => {
      const b = path[i + 1]
      return b && a[1] === top && b[1] === top
    })
    if (index < 0) return [path]
    return [[...path.slice(0, index + 1), notchRight], [notchLeft, ...path.slice(index + 1)]]
  })
  const curve: Point[] = Array.from({ length: 25 }, (_, i) => {
    const theta = 2 * Math.PI - Math.PI * i / 24
    return [length / 2 + radius * Math.cos(theta), width + radius * Math.sin(theta)]
  })
  lid.outline = [[0, 0], [length, 0], [length, width], ...curve, [0, width]]
  return { root, layout, arcs: [arc], size: [length, width, height] as Size }
}
