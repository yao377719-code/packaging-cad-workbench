import { linerRules } from './linerRules'
import type { Size } from '../styles/plain'

export interface SideRule { kind:'none' | 'semicircle' | 'stop'; count:number }

function sideRule(gap: number): SideRule {
  const rules = linerRules.horizontal
  if (gap > rules.largeGapAbove) return {kind:'stop',count:1}
  const small = rules.semicircles.find(row=>Math.abs(gap-row.target)<=rules.tolerance)
  return small ? {kind:'semicircle',count:small.count} : {kind:'none',count:0}
}

export function selectLinerRules(gap: Size, circular: boolean) {
  const height = linerRules.height.find(row=>gap[2]<row.max || (row.includeMax && gap[2]===row.max))
  if (!height) throw new Error('内衬规则表缺少对应的高度区间。')
  const [length,width,headroom] = gap
  const threshold = linerRules.placement.openFaceAbove
  const centered = circular || (Math.min(length,width)/2 > threshold &&
    Math.abs(length-width)<=linerRules.placement.rectangularCenteredGapDifferenceMax)
  const faceGaps = centered ? [length/2,length/2,width/2,width/2]
    : length >= width ? [length/2,length/2,0,width] : [0,length,width/2,width/2]
  const openFaces = faceGaps.filter(value=>value>threshold).length
  const overall = Math.min(length,width)>linerRules.placement.perforationAxisAbove ? 'perforated' : 'wall'
  const {mixed,doubleWidth}=linerRules.rectangularStop
  const mixedStop=length>linerRules.horizontal.largeGapAbove &&
    Math.abs(width-doubleWidth.gapDeductionMm-mixed.smallClearanceMm)<=linerRules.horizontal.tolerance
  let long = sideRule(length)
  let wide = sideRule(width)
  const balanced = linerRules.horizontal.balancedLock
  const noSide:SideRule={kind:'none',count:0}
  const stop:SideRule={kind:'stop',count:1}
  if (long.kind==='stop' || wide.kind==='stop') {
    if (long.kind==='semicircle') long=noSide
    if (wide.kind==='semicircle') wide=noSide
  } else if ([length,width].every(value=>value>=balanced.min && value<=balanced.max) &&
    headroom<=balanced.headroomMax) {
    if (length>=width) long=stop
    else wide=stop
  }
  return {height,length:long,width:wide,openFaces,overall,mixedStop}
}
