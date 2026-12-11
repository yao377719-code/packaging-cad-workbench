import type { Fit } from '../design'
import { sidePressWidth } from '../config/linerRules'
import { parallelClearance } from '../geometry/nearParallel'
import type { FoldLine, Point } from '../geometry/types'
import { appendHalfRound, defaultSemicircleDiameter } from './halfRound'
import { mixedSemicircle, stopLines, stopPattern, stopTrialWarning, type StopInnerWidths, type StopVariant } from './stopReference'
import type { Bottle, LinerDrawing } from './shelfLiner'

export interface RectangularStop {
  variant:StopVariant
  axis:0|1
  innerWidths?:Partial<StopInnerWidths>
  size:Point
  seam:FoldLine
  reusedWallFolds:FoldLine[]
  replacementFolds:FoldLine[]
}

function addSidePress(drawing:LinerDrawing,fit:Fit) {
  const bar=drawing.foldPlates?.find(plate=>plate.end==='top')?.pressBar
  if (!bar) return
  const width=sidePressWidth(fit.gap[2],bar.height)
  if (width===0) return

  // Keep the cut from the hinge to the rim. The existing C rim cuts
  // already cover the bottom of the side flap.
  const [,rim,tip]=bar.leftCut
  bar.leftCut.pop()
  const outerX=rim[0]-width
  drawing.layout.cutOutline.push([[outerX,rim[1]],[outerX,tip[1]],tip])
  drawing.layout.reverseFolds!.push({a:rim,b:tip})
  if (fit.liner[1]-width<=parallelClearance) drawing.stopWarning=stopTrialWarning
}

export function addRectangularStop(drawing:LinerDrawing, fit:Fit, bottle:Bottle, variant:StopVariant='single',axis:0|1=0,
  innerWidths?:Partial<StopInnerWidths>) {
  const [length,width]=fit.liner
  const baseY=drawing.bodyBaseY ?? width+5
  const raisedHeight=drawing.liftWings ? drawing.bottleBase : undefined
  const pattern=stopPattern(fit,baseY,variant,bottle,drawing.wallTrim,innerWidths,raisedHeight)
  const {left,right,split,bottom,top,wallLeft,wallRight,outerScore}=pattern
  const stopHeight=top-bottom
  if (![left,right].every(Number.isFinite) || stopHeight<=0 || !(left<split && split<right) ||
      left<=5 || right>=5+2*(length+width)) return false

  const index=drawing.layout.foldLines.findIndex(({a,b})=>Math.abs(a[0]-split)<1e-7 &&
    Math.abs(b[0]-split)<1e-7)
  if (index<0) return false
  const seam=drawing.layout.foldLines[index]
  const lower=Math.min(seam.a[1],seam.b[1])
  const upper=Math.max(seam.a[1],seam.b[1])
  if (top>upper || lower>=bottom) return false
  if (left<=wallLeft || right>=wallRight ||
      (outerScore!==undefined && !(left<outerScore && outerScore<right))) drawing.stopWarning=stopTrialWarning
  const {pocket,continuation}=stopLines(pattern,lower,upper)
  const replacementFolds=[...pocket.filter(line=>line.kind==='压线'),...continuation].map(({a,b})=>({a,b}))
  const reusedWallFolds:FoldLine[]=[]
  // At an exact coincidence, both features share the same crease segment.
  for (const x of [left,right]) {
    const wall=drawing.layout.foldLines.find(({a,b})=>Math.abs(a[0]-x)<1e-7 && Math.abs(b[0]-x)<1e-7)
    if (!wall || wall===seam) continue
    const start=Math.min(wall.a[1],wall.b[1]),end=Math.max(wall.a[1],wall.b[1])
    if (start>bottom || end<top) continue
    reusedWallFolds.push(wall)
    if (start<bottom) replacementFolds.push({a:[x,start],b:[x,bottom]})
    if (end>top) replacementFolds.push({a:[x,top],b:[x,end]})
  }
  drawing.layout.cutOutline.push(...pocket.filter(line=>line.kind==='刀线').map(({a,b})=>[a,b]))
  drawing.layout.foldLines.splice(index,1,...replacementFolds)
  if (reusedWallFolds.length) drawing.layout.foldLines=drawing.layout.foldLines.filter(fold=>!reusedWallFolds.includes(fold))
  ;(drawing.rectangularStops ??= []).push({variant,axis,innerWidths,size:[right-left,top-bottom],seam,reusedWallFolds,replacementFolds})
  if (drawing.rectangularStops.length===1) addSidePress(drawing,fit)
  delete drawing.root
  return true
}

export function bodyFolds(drawing:LinerDrawing) {
  if (!drawing.rectangularStops?.length) return drawing.layout.foldLines
  const replaced=new Set(drawing.rectangularStops.flatMap(stop=>stop.replacementFolds))
  return [...drawing.layout.foldLines.filter(line=>!replaced.has(line)),
    ...drawing.rectangularStops.flatMap(stop=>[stop.seam,...stop.reusedWallFolds])]
}

export function addMixedStop(drawing:LinerDrawing,fit:Fit,bottle:Bottle) {
  const base=drawing.bodyBaseY ?? fit.liner[1]+5
  const raisedHeight=drawing.liftWings ? drawing.bottleBase : undefined
  const pattern=stopPattern(fit,base,'mixed',bottle,drawing.wallTrim,undefined,raisedHeight)
  const {x,y,radius,leg}=mixedSemicircle(pattern,base+fit.liner[2]-(drawing.wallTrim?.top ?? 0))
  if (radius<=0 || !addRectangularStop(drawing,fit,bottle,'mixed')) return false
  appendHalfRound(drawing.layout,drawing.arcs,[x,y],radius,leg,'semicircleTab')
  if (radius<defaultSemicircleDiameter/2) drawing.stopWarning=stopTrialWarning
  return true
}
