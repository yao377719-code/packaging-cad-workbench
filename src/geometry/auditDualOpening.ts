import { bodyFolds } from '../styles/rectangularStop'
import { auditLiner } from './linerAudit'
import { mirrorPerforated } from '../styles/perforatedDown'
import type { Size } from '../styles/plain'
import type { Bottle, LinerDrawing } from '../styles/shelfLiner'

// Feed the original validator the same datum and body-hole inputs as before.
// The additional upper opening is measured separately from its emitted cut.
export function auditDualOpening(drawing:LinerDrawing, size:Size, bottle:Bottle) {
  const audited={...drawing,layout:{...drawing.layout,foldLines:bodyFolds(drawing)}}
  const physical=drawing.perforation?.mount==='B' ? mirrorPerforated(audited) : audited
  const cap=drawing.perforation?.cap
  if (!cap) return {...auditLiner(physical,size,bottle),capOpening:undefined}
  const {arcIndex,pathIndex,expected}=cap
  const layout={...physical.layout,cutOutline:physical.layout.cutOutline.filter((_,i)=>i!==pathIndex)}
  const arcs=physical.arcs.filter((_,i)=>i!==arcIndex)
  const result=auditLiner({...physical,layout,arcs},size,bottle)
  const capArc=arcIndex===undefined ? undefined : physical.arcs[arcIndex]
  const capPath=pathIndex===undefined ? undefined : physical.layout.cutOutline[pathIndex]
  const sides=capPath && [0,1].map(axis=>{
    const points=capPath.map(point=>point[axis])
    return Math.max(...points)-Math.min(...points)
  })
  const capOpening=capArc ? 2*capArc.radius : sides?.[0]
  if (capOpening===undefined || Math.abs(capOpening-expected)>0.0100001 ||
    (sides && Math.abs(sides[1]-expected)>0.0100001)) {
    result.errors.push('瓶盖孔实际刀线与设定尺寸不一致。')
  }
  return {...result,capOpening}
}
