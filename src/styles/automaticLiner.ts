import { adjustedDownDepth, linerRules, sidePressWidth, type HeightPlan, type ValidationStatus } from '../config/linerRules'
import { selectLinerRules, type SideRule } from '../config/selectLinerRules'
import { buildIfItFits } from '../geometry/space'
import type { Fit } from '../design'
import { appendHalfRound, defaultSemicircleDiameter, fitSemicircle, semicircleEdgeMargin, semicircleFaceOrder } from './halfRound'
import { drawHeightLiner, plannedHeightLiner } from './heightLiner'
import { perforatedDown, type MountFace, type PerforatedMode } from './perforatedDown'
import { addMixedStop, addRectangularStop } from './rectangularStop'
import { measuredStop, stopTrialWarning, type StopInnerWidths } from './stopReference'
import { findLinerFitting, type StopBoundary } from '../config/linerFittings'
import { plainLiner } from './plain'
import type { Bottle, LinerDrawing } from './shelfLiner'
import { threePanelLiner } from './threePanel'
import { styles } from './catalog'

const heightNames:Record<HeightPlan,string> = {
  plain:'普通款',addBase:'加一个底',twoBases:'加两个底',down:'下压条',lift:'抬高',
}
const noStops: SideRule = {kind:'none',count:0}
type Wall = 'B' | 'C' | 'D' | 'E'
type WallTab = {face:Wall; axis:0|1; semicircle?:boolean} | {axis:0|1; boundary:StopBoundary}
export interface LinerAdjustments {
  semicircleDiameter?:number
  semicircleHeight?:number
  mount?:MountFace
  stopInnerWidths?:Partial<StopInnerWidths>
}

function axisTabs(lengthRule:SideRule,widthRule:SideRule):WallTab[] {
  const lengthFaces:Wall[]=['C','E']
  const widthFaces:Wall[]=['D','B']
  return [lengthRule,widthRule].flatMap((rule,index)=>{
    const axis=index as 0|1
    return (axis===0 ? lengthFaces : widthFaces).slice(0,rule.count)
      .map(face=>({face,axis,semicircle:rule.kind==='semicircle'}))
  }).sort((a,b)=>semicircleFaceOrder.indexOf(a.face)-semicircleFaceOrder.indexOf(b.face))
}

function addWallTabs(drawing:LinerDrawing, tabs:WallTab[], fit:Fit, bottle:Bottle,
  vertical?:ReturnType<typeof drawHeightLiner>, adjustments:LinerAdjustments={}) {
  const [length,width,height] = fit.liner
  const separate=tabs.filter(tab=>!('semicircle' in tab && tab.semicircle) && tab.axis!==undefined).length>1
  const rooms = {B:[0,length],C:[length,width],D:[length+width,length],E:[2*length+width,width]}
  let count = 0
  const axes=[0,0]
  let shortened = false
  for (const tab of tabs) {
    const {axis}=tab
    const face='face' in tab ? tab.face : undefined
    const semicircle='semicircle' in tab && tab.semicircle
    if (!semicircle) {
      const left='boundary' in tab ? tab.boundary==='BC' : axis===1
      const placed=addRectangularStop(drawing,fit,bottle,separate ? (left ? 'left' : 'right') : 'single',axis,adjustments.stopInnerWidths)
      if (placed) {
        count++
        if (axis!==undefined) axes[axis]++
      } else {
        shortened=true
      }
      continue
    }
    if (!face) continue
    const [left,span] = rooms[face]
    const trim = face!=='B' ? vertical?.wallTrim : undefined
    const inset=semicircleEdgeMargin
    const contact=span/2
    const lower = (trim?.bottom ?? 0)+inset
    const upper = height-(trim?.top ?? 0)-inset
    const base = vertical?.bottleBase ?? 0
    const firstHinge = Math.max(lower,base+inset)
    const lastHinge = Math.min(upper,base+bottle.size[2]-inset)
    const maxRadius = Math.min(contact-inset,span-contact-inset)
    const {radius,leg:straight}=fitSemicircle(
      adjustments.semicircleDiameter ?? defaultSemicircleDiameter,maxRadius,upper-firstHinge)
    if (lastHinge<firstHinge || radius<=0 || straight<=0) {
      shortened = true
      continue
    }
    const target=adjustments.semicircleHeight ?? height/2
    const hinge = Math.min(lastHinge,upper-radius-straight,Math.max(firstHinge,target))
    appendHalfRound(drawing.layout,drawing.arcs,[left+contact+5,(vertical?.bodyBaseY ?? width+5)+hinge+straight],radius,straight,
      'semicircleTab')
    count++
    if (axis!==undefined) axes[axis]++
  }
  if (count) delete drawing.root
  return {count,axes,shortened}
}

export interface LinerOption {
  drawing:LinerDrawing
  label:string
  nearest:boolean
  status:ValidationStatus | '待确认'
  warning?:string
}

export interface AutomaticOption extends LinerOption {
  applied: {
    overall:'wall' | 'threePanel' | 'perforated'
    height:HeightPlan | null
    length:SideRule
    width:SideRule
  }
}

export function perforatedOption(fit:Fit, bottle:Bottle, notch:number, mode:PerforatedMode, mount:MountFace, capHole=false):LinerOption | undefined {
  const drawing=buildIfItFits(()=>perforatedDown(fit.liner,notch,bottle,fit.gap[2],fit.thickness,{mode,mount,capHole}))
  if (drawing) return {drawing,label:capHole ? '下压＋抬高 · 双孔参考款' : `挖孔＋${mode==='lift'?'抬高':'下压条'}`,
    nearest:drawing.shortened,status:capHole ? '待确认' : linerRules.validation.perforated}
}

function wallOption(fit:Fit, bottle:Bottle, notch:number, preferred:HeightPlan,
  length:SideRule, width:SideRule, alternative=false, adjustments:LinerAdjustments={},
  fitting?:ReturnType<typeof findLinerFitting>,pending=false):AutomaticOption {
  const vertical = buildIfItFits(()=>plannedHeightLiner(fit.liner,notch,preferred,fit.gap[2],fit.thickness))
  const height = vertical ? preferred : 'plain'
  const drawing:LinerDrawing = vertical ?? plainLiner(fit.liner,notch)
  const requested=fitting?.windows ?? axisTabs(length,width)
  const tabs=addWallTabs(drawing,requested,fit,bottle,vertical,adjustments)
  const stops=drawing.rectangularStops ?? []
  if (stops.length && height===preferred) drawing.stopHeightPlan=height
  const semicircles=tabs.count-stops.length
  const stopLabel=stops[0]?.variant==='single' ? '大扣位' : stops.length===2 ? '双扣' : ''
  const label = [semicircles ? `${semicircles} 个半圆` : '',stopLabel,
    tabs.count && height==='plain' ? '' : heightNames[height]].filter(Boolean).join('＋')
  const nearest = alternative || height!==preferred || tabs.shortened || !!vertical?.shortened
  const actual = (rule:SideRule,placed:number):SideRule => placed ? {...rule,count:placed} : noStops
  return {drawing,label,nearest,warning:drawing.stopWarning ?? (tabs.shortened || height!==preferred ? stopTrialWarning : undefined),
    status:stops.length || pending ? '待确认' : semicircles ? linerRules.validation.sideStops
      : nearest ? linerRules.validation.fallback : linerRules.validation[height],
    applied:{overall:'wall',height,
      length:actual(fitting ? {kind:'stop',count:0} : length,tabs.axes[0]),
      width:actual(fitting ? {kind:'stop',count:0} : width,tabs.axes[1])},
  }
}

export function automaticOptions(fit:Fit, bottle:Bottle, notch:number, adjustments:LinerAdjustments={}):AutomaticOption[] {
  const {height,length,width,overall,openFaces,mixedStop}=selectLinerRules(fit.gap,bottle.circular)
  const fitting=findLinerFitting(fit.liner,bottle.size,bottle.circular)
  const windows=fitting?.windows ?? axisTabs(length,width)
  const hasPair=windows.filter(tab=>!('semicircle' in tab && tab.semicircle)).length===2
  const threePanelAlternate=fitting?.threePanelAlternate || !hasPair
  const samples=measuredStop(fit.liner,bottle.size)
  const first=height.plans[0]
  const special=(option:LinerOption, kind:'threePanel'|'perforated', vertical:HeightPlan|null):AutomaticOption =>
    ({...option,applied:{overall:kind,height:vertical,length:noStops,width:noStops}})
  const options:AutomaticOption[]=[]
  if (first==='lift' || first==='down' && overall==='perforated') {
    const hole=perforatedOption(fit,bottle,notch,first,adjustments.mount ?? 'D')
    if (hole) {
      options.push(special(hole,'perforated',first))
      if (threePanelAlternate && (bottle.circular || openFaces===3) && first==='down') {
        const drawer=buildIfItFits(()=>threePanelLiner(fit.liner,notch,bottle,fit.thickness,fit.gap[2]))
        if (drawer) options.push(special({drawing:drawer,label:'三面折＋下压条',nearest:false,
          status:linerRules.validation.threePanel},'threePanel','down'))
      }
    }
  }
  const walls=height.plans.flatMap(kind=>{
    const pending=height.confirmation==='待确认'
    if (!hasPair) return [wallOption(fit,bottle,notch,kind,length,width,false,adjustments,fitting,pending)]
    const base=wallOption(fit,bottle,notch,kind,noStops,noStops,true,adjustments,undefined,pending)
    const large=wallOption(fit,bottle,notch,kind,{kind:'stop',count:1},noStops,false,adjustments,undefined,pending)
    const pair=wallOption(fit,bottle,notch,kind,length,width,false,adjustments,fitting,true)
    const backups=pair.drawing.rectangularStops?.length===2 ? [large,pair] : [large]
    return samples ? backups : [base,...backups]
  })
  for (const wall of walls) {
    if (options.length===1 && hasPair && walls.length===3 && !wall.drawing.rectangularStops?.length) continue
    options.push(wall)
  }
  if (mixedStop) {
    const style=styles.oneTabHalf
    const lift:LinerDrawing|undefined=first==='lift'
      ? buildIfItFits(()=>plannedHeightLiner(fit.liner,notch,first,fit.gap[2],fit.thickness)) : undefined
    const lifted=!!lift && addMixedStop(lift,fit,bottle)
    if (lifted) lift.stopHeightPlan=first
    const drawing=lifted ? lift : style.build(fit.liner,notch,bottle,fit)
    const height=lifted ? first : 'plain'
    const sides={length:{kind:'stop',count:1},width:{kind:'semicircle',count:1}} as const
    if (drawing.rectangularStops?.length) options.push({drawing,label:lifted ? style.label+'＋抬高' : style.label,nearest:false,status:'待确认',
      warning:drawing.stopWarning,
      applied:{overall:'wall',height,...sides}})
    const gap=fit.gap[2]
    if (first==='down' && sidePressWidth(gap,adjustedDownDepth(gap))>0) {
      const pressed:LinerDrawing|undefined=buildIfItFits(()=>plannedHeightLiner(fit.liner,notch,first,gap,fit.thickness))
      if (pressed && addMixedStop(pressed,fit,bottle)) {
        pressed.stopHeightPlan=first
        options.push({drawing:pressed,label:style.label+'＋'+heightNames[first],nearest:false,status:'待确认',
          warning:pressed.stopWarning,applied:{overall:'wall',height:first,...sides}})
      }
    }
  }
  const unique = options.filter((option,index)=>options.findIndex(item=>item.label===option.label)===index)
  if (unique.length<2) {
    if (unique[0]?.label==='普通款') {
      unique.push({drawing:drawHeightLiner(fit.liner,notch,{floorOnFront:true}),label:'普通款 · 盖底同侧',
        nearest:first!=='plain' || !!length.count || !!width.count,status:linerRules.validation.plainSameSide,
        applied:{overall:'wall',height:'plain',length:noStops,width:noStops}})
    } else unique.push(wallOption(fit,bottle,notch,'plain',noStops,noStops,true))
  }
  return unique.slice(0,3)
}
