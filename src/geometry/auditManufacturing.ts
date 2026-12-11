import type { Fit } from '../design'
import { adjustedDownDepth, linerRules, requestedLiftHeight, type HeightPlan } from '../config/linerRules'
import { defaultSemicircleDiameter, fitSemicircle, semicircleEdgeMargin } from '../styles/halfRound'
import { mixedSemicircle, stopPattern } from '../styles/stopReference'
import { foldPanelReduction } from '../styles/heightLiner'
import { auditStops } from './auditStops'
import type { Bottle, LinerDrawing } from '../styles/shelfLiner'
import { threePanelBaseDepth } from '../styles/threePanel'
import { countNearParallelLines } from './nearParallel'
import { openingEdgeClearance, type SeatedOpening } from '../styles/flushOpening'
import type { FoldLine, Point } from './types'

export const manufacturingChecks={
  height:'高度间隙与底片数量', pressure:'下压深度', duplicate:'近重合平行线为 0',
  panel:'白刀线每边缩 1 mm', join:'刀线接黄色反折线', hole:'瓶身孔加 0.5 mm', seat:'孔居中或贴靠折线 0 mm', semicircle:'半圆直径',
  stop:'扣位高度、底距与可用范围', lines:'扣位刀线坐标对账', deep:'大高度差孔位与下压', solid:'普通下压片无孔', pair:'左右双扣同高',
  symmetry:'单扣上下内侧尺寸对称', liftWingClosure:'抬高侧翼切线闭合',
  position:`左右扣位内侧差 ≤ ${linerRules.rectangularStop.doublePositionToleranceMm} mm`,
} as const

type Check = keyof typeof manufacturingChecks
type State = 'pass'|'fail'|'na'
const near=(a:number,b:number)=>Math.abs(a-b)<=0.01
const same=(a:Point,b:Point)=>near(a[0],b[0]) && near(a[1],b[1])

function openingsIn(drawing:LinerDrawing, hinge:FoldLine, edgeY:number) {
  const minX=Math.min(hinge.a[0],hinge.b[0])
  const maxX=Math.max(hinge.a[0],hinge.b[0])
  const minY=Math.min(hinge.a[1],edgeY)
  const maxY=Math.max(hinge.a[1],edgeY)
  const inside=([x,y]:Point)=>x>minX && x<maxX && y>minY && y<maxY
  const circles=drawing.arcs.filter(arc=>arc.end-arc.start===360 && inside(arc.center))
    .map(({center:[x,y],radius})=>({x,y,maxY:y+radius}))
  const polygons=drawing.layout.cutOutline.filter(path=>path.length>=4 && same(path[0],path.at(-1)!) &&
    path.some(inside)).map(path=>{
      const xs=path.map(p=>p[0]),ys=path.map(p=>p[1])
      const maxY=Math.max(...ys)
      return {x:(Math.max(...xs)+Math.min(...xs))/2,y:(maxY+Math.min(...ys))/2,maxY}
    })
  return [...circles,...polygons]
}

export function auditManufacturing(drawing:LinerDrawing, fit:Fit, bottle:Bottle, opening?:Point,
  semicircleDiameter=defaultSemicircleDiameter, expectedSemicircles?:number, heightPlan?:HeightPlan) {
  const status:Record<Check,State>={height:'na',pressure:'na',duplicate:'na',panel:'na',join:'na',hole:'na',seat:'na',semicircle:'na',stop:'na',
    lines:'na',deep:'na',solid:'na',symmetry:'na',pair:'na',position:'na',liftWingClosure:'na'}
  const record=(check:Check,passed:boolean)=>{
    if (status[check]!=='fail') status[check]=passed ? 'pass' : 'fail'
  }
  const {layout,arcs,foldPlates=[],perforation}=drawing
  const duplicateCount=countNearParallelLines(layout)
  record('duplicate',duplicateCount===0)
  const [length,width,height]=fit.liner
  const cuts=layout.cutOutline.flatMap(path=>path.slice(1).map((b,i)=>({a:path[i],b})))
  if (drawing.liftWings) {
    const coincides=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1])<1e-7
    const hasCut=(a:Point,b:Point)=>cuts.filter(line=>
      coincides(line.a,a) && coincides(line.b,b) || coincides(line.a,b) && coincides(line.b,a)).length===1
    const rimY=drawing.bodyBaseY ?? width+5
    record('liftWingClosure',drawing.liftWings.length===2 && drawing.liftWings.every(({a:bottom,b:top})=>{
      const rim:Point=[top[0],rimY]
      const rimCut=cuts.some(({a,b})=>Math.abs(a[1]-rimY)<1e-7 && Math.abs(b[1]-rimY)<1e-7 &&
        (coincides(a,rim) || coincides(b,rim)))
      return rimCut && hasCut(bottom,top) && rimY<=top[1]+1e-7 && rimY>=bottom[1]-1e-7
    }))
  }
  const cutAt=(p:Point)=>cuts.some(({a,b})=>{
    const line=Math.hypot(a[0]-b[0],a[1]-b[1])
    return line>0 && Math.abs((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]))/line<=0.01 &&
      [0,1].every(i=>p[i]>=Math.min(a[i],b[i])-0.01 && p[i]<=Math.max(a[i],b[i])+0.01)
  }) || arcs.some(arc=>[arc.start,arc.end].some(angle=>{
    const theta=angle*Math.PI/180
    return same(p,[arc.center[0]+arc.radius*Math.cos(theta),arc.center[1]+arc.radius*Math.sin(theta)])
  }))
  if (layout.reverseFolds?.length) {
    record('join',layout.reverseFolds.every(({a,b})=>cutAt(a) && cutAt(b)))
  }
  const foldsAt=(hinge:FoldLine)=>{
    const [left,right]=[hinge.a[0],hinge.b[0]].sort((a,b)=>a-b)
    return layout.foldLines.filter(({a,b})=>near(a[1],hinge.a[1]) && near(b[1],hinge.a[1]) &&
      Math.min(a[0],b[0])>=left-0.01 && Math.max(a[0],b[0])<=right+0.01)
  }
  const foldContact=(hinge:FoldLine)=>[hinge.a,hinge.b].every(p=>foldsAt(hinge).some(({a,b})=>same(a,p) || same(b,p)))
  const faceInset=(hinge:FoldLine,mountedX:number)=>
    near(Math.min(hinge.a[0],hinge.b[0]),mountedX-length/2+1) &&
    near(Math.max(hinge.a[0],hinge.b[0]),mountedX+length/2-1) && cutAt(hinge.a) && cutAt(hinge.b)
  function seated({hinge,direction,cut,panelDepth}:SeatedOpening) {
    const y=hinge.a[1]
    const center=(hinge.a[0]+hinge.b[0])/2
    const scores=foldsAt(hinge)
    if (!foldContact(hinge)) return false
    if (cut.arcIndex!==undefined) {
      const arc=arcs[cut.arcIndex]
      return !!arc && arc.end-arc.start===360 && near(arc.center[0],center) &&
        near((arc.center[1]-y)*direction-arc.radius,openingEdgeClearance(panelDepth,2*arc.radius)) &&
        scores.some(({a,b})=>center>=Math.min(a[0],b[0])-0.01 && center<=Math.max(a[0],b[0])+0.01)
    }
    const path=cut.pathIndex===undefined ? undefined : layout.cutOutline[cut.pathIndex]
    if (path?.length!==5 || !same(path[0],path[4])) return false
    const depths=path.map(point=>(point[1]-y)*direction)
    const nearEdge=Math.min(...depths)
    const depth=Math.max(...depths)-nearEdge
    const nearCorners=path.slice(0,4).filter((_,i)=>near(depths[i],nearEdge))
    return nearCorners.length===2 && near(nearEdge,openingEdgeClearance(panelDepth,depth)) &&
      near((nearCorners[0][0]+nearCorners[1][0])/2,center) &&
      (near(nearEdge,0) ? nearCorners.every(point=>scores.some(({a,b})=>same(a,point) || same(b,point))) :
        scores.some(line=>(same(line.a,hinge.a) && same(line.b,hinge.b)) || (same(line.b,hinge.a) && same(line.a,hinge.b))))
  }
  if (drawing.form==='shelf' || perforation) {
    const seats=drawing.seatedOpenings ?? []
    record('seat',seats.length===(perforation?.cap ? 2 : 1) && seats.every(seated))
  }
  const bodyBase=drawing.bodyBaseY ?? (drawing.form==='threePanel' ? threePanelBaseDepth(width) : width)+5
  let downDepth:number|undefined
  for (const {hinge,tip,end} of foldPlates) {
    const y=Array.isArray(tip) ? Math.min(...tip.map(p=>p[1])) : 'center' in tip ? tip.center[1] : tip.a[1]
    const hasEdge=Array.isArray(tip) ? layout.cutOutline.includes(tip) :
      'center' in tip ? arcs.includes(tip) : layout.reverseFolds?.includes(tip)
    const hasHinge=layout.foldLines.includes(hinge) || (end==='bottom' && layout.reverseFolds?.includes(hinge))
    record('panel',!!hasEdge && !!hasHinge &&
      faceInset(hinge,5+length+width+length/2) &&
      near(Math.abs(y-hinge.a[1]),width-foldPanelReduction))
    if (end==='top') {
      record('solid',openingsIn(drawing,hinge,y).length===0)
      if (layout.reverseFolds?.some(line=>near(line.a[1],y) && near(line.b[1],y))) {
        downDepth=bodyBase+height-hinge.a[1]
      }
    }
  }

  if (perforation) {
    const {base,press}=perforation
    const tip=arcs[1]
    const foot=layout.reverseFolds?.at(-2)
    const upperEdge=tip?.center[1]
    const lowerEdge=foot?.a[1]
    const mountedX=perforation.mount==='D' ? 5+length+width+length/2 : 5+length/2
    const plate=(fold:FoldLine,edge:number|undefined)=>edge!==undefined && foldContact(fold) &&
      faceInset(fold,mountedX) && near(Math.abs(edge-fold.a[1]),width-foldPanelReduction)
    record('panel',plate(base,lowerEdge) && plate(press,upperEdge))
    if (upperEdge!==undefined && lowerEdge!==undefined && !perforation.cap) {
      const upper=openingsIn(drawing,press,upperEdge)
      const lower=openingsIn(drawing,base,lowerEdge)
      if (perforation.pressDepth!==undefined) {
        const depth=bottle.size[2]/2
        const lipX=Math.min(press.a[0],press.b[0])
        const returnEdge=cuts.some(({a,b})=>near(a[0],b[0]) &&
          (near(a[0],lipX) || near(a[0],lipX+length-foldPanelReduction)) &&
          near(Math.min(a[1],b[1]),upperEdge) && near(Math.max(a[1],b[1]),upperEdge+depth))
        record('deep',upper.length===1 && lower.length===0 && returnEdge &&
          near(press.a[1]-base.a[1],depth) && status.seat==='pass')
      } else {
        record('solid',upper.length===0 && lower.length===1)
        downDepth=bodyBase+height-press.a[1]
      }
    } else if (perforation.cap) {
      downDepth=bodyBase+height-press.a[1]
    }
  }
  if (drawing.form==='shelf') {
    const hinge=drawing.seatedOpenings?.[0]?.hinge
    const front=layout.reverseFolds?.at(-1)
    record('panel',!!hinge && !!front && faceInset(hinge,5+length+width+length/2) &&
      near(hinge.a[1]-front.a[1],width-foldPanelReduction))
  }
  if (drawing.form==='threePanel') {
    const tip=arcs[1]
    const fold=tip && layout.foldLines.find(({a,b})=>near(a[1],b[1]) && near(b[0],tip.center[0]) &&
      b[1]<tip.center[1] && b[1]>height)
    record('panel',!!fold && faceInset(fold,5+length+width+length/2) &&
      near(tip.center[1]-fold.a[1],width-foldPanelReduction))
    if (fold) {
      record('solid',openingsIn(drawing,fold,tip.center[1]).length===0)
      downDepth=bodyBase+height-fold.a[1]
    }
  }
  if (downDepth!==undefined && fit.gap[2]>=linerRules.downFrom && fit.gap[2]<=linerRules.tallGap.liftAbove) {
    record('pressure',near(downDepth,perforation?.cap ? fit.gap[2] : adjustedDownDepth(fit.gap[2])))
  }
  const baseCount=foldPlates.filter(plate=>plate.end==='bottom').length
  if (heightPlan) switch (heightPlan) {
    case 'plain': record('height',baseCount===0 && foldPlates.length===0 && !perforation && downDepth===undefined); break
    case 'addBase': record('height',baseCount===1 && status.panel==='pass'); break
    case 'twoBases': record('height',baseCount===2 && status.panel==='pass'); break
    case 'down': record('height',status.pressure==='pass' && status.solid==='pass'); break
    case 'lift': {
      const base=foldPlates.find(plate=>plate.end==='bottom')
      const target=Math.min(requestedLiftHeight(fit.gap[2]),width-foldPanelReduction-2.5)
      const lifted=base && !Array.isArray(base.tip) && !('center' in base.tip) &&
        layout.reverseFolds?.includes(base.tip) && near(base.hinge.a[1]-bodyBase,target) &&
        openingsIn(drawing,base.hinge,base.tip.a[1]).length===0
      record('height',status.deep==='pass' || !!lifted && baseCount===1 && status.panel==='pass')
      break
    }
  }
  if (drawing.form==='perforated' || drawing.form==='shelf') {
    record('hole',!!opening && near(opening[0],bottle.size[0]+0.5) &&
      near(opening[1],(bottle.circular ? bottle.size[0] : bottle.size[1])+0.5))
  }

  const tabs=arcs.filter(arc=>arc.feature==='semicircleTab')
  if (tabs.length || expectedSemicircles) {
    record('semicircle',expectedSemicircles===undefined || tabs.length===expectedSemicircles)
    if (drawing.rectangularStops?.some(stop=>stop.variant==='mixed')) {
      const raisedHeight=drawing.liftWings ? drawing.bottleBase : undefined
      const pattern=stopPattern(fit,bodyBase,'mixed',bottle,drawing.wallTrim,undefined,raisedHeight)
      const {x,y,radius,leg}=mixedSemicircle(pattern,bodyBase+height-(drawing.wallTrim?.top ?? 0))
      const left:Point=[x-radius,y-leg],right:Point=[x+radius,y-leg]
      const hasLine=(lines:FoldLine[],a:Point,b:Point)=>lines.some(line=>
        same(line.a,a) && same(line.b,b) || same(line.a,b) && same(line.b,a))
      record('semicircle',tabs.length===1 && same(tabs[0].center,[x,y]) && near(tabs[0].radius,radius) &&
        tabs[0].start===0 && tabs[0].end===180 && hasLine(layout.foldLines,left,right) &&
        hasLine(cuts,left,[left[0],y]) && hasLine(cuts,right,[right[0],y]))
    } else {
      const walls=[length,width,length,width]
      const limits=[5,5+length,5+length+width,5+2*length+width,5+2*(length+width)]
      const margin=semicircleEdgeMargin
      for (const tab of tabs) {
        const index=walls.findIndex((_,i)=>tab.center[0]>limits[i] && tab.center[0]<limits[i+1])
        const trim=index===0 ? undefined : drawing.wallTrim
        const first=Math.max(trim?.bottom ?? 0,drawing.bottleBase ?? 0)+margin
        const room=height-(trim?.top ?? 0)-margin-first
        const {radius}=fitSemicircle(semicircleDiameter,walls[index]/2-margin,room)
        record('semicircle',near(tab.radius,radius) && near(tab.center[0],limits[index]+walls[index]/2) &&
          tab.start===0 && tab.end===180)
      }
    }
  }

  const stops=auditStops(drawing,fit,bottle)
  Object.assign(status,stops.status)

  return {status,downDepth,baseCount,duplicateCount,stops:stops.inventory,positionDelta:stops.positionDelta,
    errors:(Object.keys(status) as Check[]).filter(check=>check!=='position' && status[check]==='fail')
    .map(check=>manufacturingChecks[check]+'检查未通过')}
}
