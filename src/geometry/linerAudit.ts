import { bottleHoleClearance } from '../config/linerRules'
import type { Point } from './types'
import type { Size } from '../styles/plain'
import type { Bottle, LinerDrawing } from '../styles/shelfLiner'
import { threePanelBaseDepth } from '../styles/threePanel'

const tolerance = 0.01
const epsilon = 1e-7

function bounds(points: Point[]) {
  const xs = points.map(point=>point[0])
  const ys = points.map(point=>point[1])
  return {minX:Math.min(...xs),maxX:Math.max(...xs),minY:Math.min(...ys),maxY:Math.max(...ys)}
}

function dimensions(points:Point[]): Point {
  const {minX,maxX,minY,maxY} = bounds(points)
  return [maxX-minX,maxY-minY]
}

export function auditLiner(drawing:LinerDrawing, expected:Size, bottle:Bottle) {
  const {layout,arcs,form} = drawing
  const [length,width,height] = expected
  const errors:string[] = []
  function compare(label:string, actual:number, target:number) {
    if (!Number.isFinite(actual) || Math.abs(actual-target)>tolerance+epsilon) {
      const value = Number.isFinite(actual) ? actual.toFixed(3)+' mm' : '无法量取'
      errors.push(`${label}实测 ${value}，预期 ${target.toFixed(3)} mm`)
    }
  }

  // Measure the emitted entities. Include cardinal arc extrema that lie on the arc.
  const cutPoints = layout.cutOutline.flat()
  for (const {center,radius,start,end} of arcs) {
    const sweep = end-start
    for (const angle of [start,end,0,90,180,270]) {
      if (angle !== end && (angle-start+360)%360 > sweep+epsilon) continue
      const radians = angle*Math.PI/180
      cutPoints.push([center[0]+radius*Math.cos(radians),center[1]+radius*Math.sin(radians)])
    }
  }
  const geometry = bounds(cutPoints)
  const unfolded: Point = [geometry.maxX-geometry.minX,geometry.maxY-geometry.minY]
  const expectedUnfoldedY = height+width+(form==='threePanel' ? threePanelBaseDepth(width) : width)+(drawing.bottomExtension ?? 0)
  compare('总展开宽度',unfolded[0],2*(length+width))
  compare('总展开高度',unfolded[1],expectedUnfoldedY)
  compare('预览宽度',layout.bounds.width-10,unfolded[0])
  compare('预览高度',layout.bounds.height-10,unfolded[1])

  // The three longitudinal wall hinges delimit the four faces. On the shelf
  // blank the other longitudinal creases stop below the upper body edge.
  let seams = layout.foldLines.filter(line=>Math.abs(line.a[0]-line.b[0])<epsilon)
  if (form==='shelf') {
    const top = geometry.maxY-width
    seams = seams.filter(line=>Math.abs(Math.max(line.a[1],line.b[1])-top)<=tolerance)
  }
  seams.sort((a,b)=>a.a[0]-b.a[0])
  const x = [geometry.minX,...seams.map(line=>line.a[0]),geometry.maxX]
  const faces = ['B 面','C 面','D 面','E 面']
  const widths = faces.map((_,i)=>x[i+1]-x[i])
  if (seams.length !== 3) errors.push(`主体压线实测 ${seams.length} 条，预期 3 条`)
  for (const [i,face] of faces.entries()) compare(face,widths[i],i%2===0 ? length : width)
  const bodyHeight = seams[0] ? Math.abs(seams[0].b[1]-seams[0].a[1]) : NaN
  compare('内衬高',bodyHeight,height)

  let opening: Point | undefined
  if (form==='shelf' || form==='perforated') {
    const circles = arcs.filter(arc=>arc.end-arc.start===360)
    const rectangles = layout.cutOutline.filter(path=>
      path.length===5 && Math.hypot(path[0][0]-path[4][0],path[0][1]-path[4][1])<epsilon &&
      path.slice(1).every((point,i)=>point[0]===path[i][0] || point[1]===path[i][1]))
    if (bottle.circular && circles.length===1) opening = [2*circles[0].radius,2*circles[0].radius]
    if (!bottle.circular && rectangles.length===1) opening = dimensions(rectangles[0])
    compare(bottle.circular ? '孔径' : '孔长',opening?.[0] ?? NaN,bottle.size[0]+bottleHoleClearance)
    if (!bottle.circular) compare('孔宽',opening?.[1] ?? NaN,bottle.size[1]+bottleHoleClearance)
  }
  return {errors, unfolded, opening}
}
