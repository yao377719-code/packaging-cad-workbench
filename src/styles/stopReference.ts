import { linerRules } from '../config/linerRules'
import type { Fit } from '../design'
import { parallelClearance } from '../geometry/nearParallel'
import type { FoldLine } from '../geometry/types'
import { defaultSemicircleDiameter, semicircleLegLength } from './halfRound'
import type { Size } from './plain'
import type { Bottle } from './shelfLiner'

export type StopVariant='single'|'left'|'right'|'mixed'
export const stopCoordinateTolerance=0.2
export interface StopInnerWidths {left:number;right:number}
export const stopSpaceWarning='空间不足，已生成基础展开图，未绘制完整扣位。请打样确认。'
export const stopTrialWarning='请打样确认。'
export const shortStopWarning='扣位高度低于 40 mm，已按可用空间缩小。请打样确认。'
const heightRule=linerRules.rectangularStop.height
type WallTrim={top:number;bottom:number}
export function stopVerticalRange(height:number,trim?:WallTrim,raisedHeight?:number) {
  const bottom=raisedHeight===undefined
    ? Math.max(heightRule.bottomClearanceMm,(trim?.bottom ?? 0)+1+parallelClearance)
    : Math.max(heightRule.bottomClearanceMm,raisedHeight+heightRule.clearanceAboveLiftMm)
  const available=height-(trim?.top ?? 0)-heightRule.topClearanceMm-bottom
  const stopHeight=Math.min(heightRule.maxMm,available)
  return {bottom,available,height:stopHeight}
}
export function automaticStopInnerWidths(size:Size,bottle:Bottle):StopInnerWidths {
  const deduction=linerRules.rectangularStop.doubleWidth.gapDeductionMm
  return {left:size[1]-bottle.size[bottle.circular?0:1]-deduction,right:size[0]-bottle.size[0]-deduction}
}

function largeStopPanelWidths(bottle:Bottle,material:Fit['material']):StopInnerWidths {
  const allowance=linerRules.rectangularStop.singleWidth.allowancePerPanelMm[material==='F' ? 'F' : 'E']
  return {left:bottle.size[0]+allowance,right:bottle.size[bottle.circular?0:1]+allowance}
}

// Coordinates relative to the body seams of the measured DXF. The source
// uses a 62.5 mm long wall and a nominal 60.5 mm short wall. Keep the two
// measured double-stop offsets separate; they are not reflected copies.
export function measuredStop(size:Size,bottle:Size) {
  const {dxfLinerMm,bottleMm}=heightRule.reference
  return size.every((value,i)=>Math.abs(value-dxfLinerMm[i])<1e-6) &&
    bottle.every((value,i)=>Math.abs(value-bottleMm[i])<1e-6)
}

export function stopPattern({liner:size,material}:Fit,bodyBase:number,variant:StopVariant,bottle:Bottle,trim?:WallTrim,
  overrides?:Partial<StopInnerWidths>,raisedHeight?:number) {
  const [length,width,height]=size
  const station=variant==='left' ? 1 : variant==='right' ? 3 : 2
  const stations=[5,5+length,5+length+width,5+2*length+width,5+2*(length+width)]
  const split=stations[station]
  const vertical=stopVerticalRange(height,trim,raisedHeight)
  const bottom=bodyBase+vertical.bottom
  const panels=largeStopPanelWidths(bottle,material)
  const inner={...automaticStopInnerWidths(size,bottle),...overrides}
  const {doubleOuterSpanMm:outer,mixed}=linerRules.rectangularStop
  const unequal=variant==='single' && panels.left!==panels.right
  const target=variant==='mixed' || unequal ? mixed.heightMm : measuredStop(size,bottle.size) ? heightRule.reference.stopMm : heightRule.maxMm
  const mixedOuter=width<outer ? mixed.narrowOuterMm : outer
  const left=split-(variant==='single' ? panels.right : variant==='mixed' ? mixedOuter : variant==='left' ? outer : inner.right)
  const right=split+(variant==='single' ? panels.left : variant==='mixed' ? inner.right : variant==='left' ? inner.left : outer)
  const outerScore=variant==='single' && !unequal ? undefined : left+right-split
  return {
    variant,station,split,outerScore,left,right,
    bottom,top:bottom+Math.min(vertical.height,target),
    wallLeft:stations[station-1],wallRight:stations[station+1],
  }
}

export function stopLines(pattern:ReturnType<typeof stopPattern>,from:number,to:number) {
  const {left,right,bottom,top,split,outerScore,variant}=pattern
  const line=(role:string,kind:'刀线'|'压线',a:FoldLine['a'],b:FoldLine['b'])=>({role,kind,a,b})
  return {
    pocket:[
      line('下刀线','刀线',[left,bottom],[right,bottom]),
      line('上刀线','刀线',[left,top],[right,top]),
      line('左边压线','压线',[left,bottom],[left,top]),
      line('右边压线','压线',[right,bottom],[right,top]),
      outerScore===undefined
        ? line('贯通盒面压线','压线',[split,from],[split,to])
        : line(variant==='single' || variant==='mixed' ? '扣位中间压线' : '外侧内压线','压线',[outerScore,bottom],[outerScore,top]),
    ],
    continuation:outerScore===undefined ? [] : [
      line('盒面压线下段','压线',[split,from],[split,bottom]),
      line('盒面压线上段','压线',[split,top],[split,to]),
    ],
  }
}

export function mixedSemicircle({right,wallRight,top}:ReturnType<typeof stopPattern>,bodyTop:number) {
  const radius=Math.min(defaultSemicircleDiameter/2,(wallRight-right)/2-parallelClearance,bodyTop-top)
  return {x:(right+wallRight)/2,y:top,radius,leg:semicircleLegLength}
}
