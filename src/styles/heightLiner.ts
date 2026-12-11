import { LinerSpaceError } from '../geometry/space'
import { adjustedDownDepth, linerRules, requestedLiftHeight, type HeightPlan } from '../config/linerRules'
import type { DielineLayout, FoldLine, Point } from '../geometry/types'
import type { Arc, Size } from './plain'

export type HeightStyle = 'extraTop' | 'extraBase' | 'down' | 'lift'
export const foldPanelReduction = 2

export function liftWingOuterTop(bottom:number,top:number) {
  // The generators use the box-body base as local y=0.
  return Math.max(0,bottom+(top-bottom)/2)
}

export function liftWingNeedsBevel(hinge:Point,outer:Point,junction:Point) {
  const fraction=(junction[0]-hinge[0])/(outer[0]-hinge[0])
  // If the new slope already covers the bevel, use only the slope.
  return !(fraction>=0 && fraction<=1 &&
    Math.abs(junction[1]-(hinge[1]+fraction*(outer[1]-hinge[1])))<1e-7)
}
export interface HeightFlap {offset:number; reverse:boolean}
interface HeightFlaps {top?:HeightFlap; bottom?:HeightFlap; floorOnFront?:boolean; doubleBottom?:boolean; levelShoulder?:boolean}
export interface FoldPlate {
  end:'top'|'bottom'
  hinge:FoldLine
  tip:Arc|FoldLine|Point[]
  pressBar?:{height:number;leftCut:Point[]}
}

export function plannedHeightLiner(size:Size,notch:number,kind:HeightPlan,gap:number,thickness:number):
  (ReturnType<typeof drawHeightLiner> & {shortened?:boolean}) | undefined {
  switch (kind) {
    case 'plain': return
    case 'down': return drawHeightLiner(size,notch,{top:{offset:adjustedDownDepth(gap),reverse:true}})
    case 'addBase':
    case 'twoBases': {
      const doubleBottom=kind==='twoBases'
      return drawHeightLiner(size,notch,{
        bottom:{offset:Math.max(0,gap-(doubleBottom ? 2 : 1)*thickness),reverse:false},doubleBottom,
      })
    }
    case 'lift': {
      const target=requestedLiftHeight(gap)
      const offset=Math.min(target,size[1]-foldPanelReduction-2.5)
      return {...drawHeightLiner(size,notch,{bottom:{offset,reverse:true}}),shortened:offset<target}
    }
  }
}

function cornerRadius(length: number, depth: number) {
  return Math.min(length >= 100 ? 13 : 10, (length-2)/3, depth/3)
}

export function heightLiner(size: Size, notch: number, kind: HeightStyle, gap: number, thickness: number) {
  if (kind==='lift') {
    if (gap<=0) throw new LinerSpaceError('反折抬高需要大于 0 mm 的高度间隙。')
    const target=requestedLiftHeight(gap)
    const offset=Math.min(target,Math.max(foldPanelReduction/2,size[1]-foldPanelReduction-2.5))
    return {...drawHeightLiner(size,notch,{bottom:{offset,reverse:true},levelShoulder:true}),shortened:offset<target}
  }
  const top = kind==='extraTop' || kind==='down'
  if (kind==='down' && (gap<linerRules.downFrom || gap>linerRules.tallGap.liftAbove) ||
    kind==='extraBase' && (gap<2 || gap>=linerRules.downFrom) ||
    kind==='extraTop' && (gap<=3 || gap>=8)) throw new LinerSpaceError('当前高度间隙不适用此款式。')
  const allowance=kind==='extraTop' ? 2 : thickness
  const flap = {offset:kind==='down' ? adjustedDownDepth(gap) : Math.max(0,gap-allowance),reverse:kind==='down'}
  return drawHeightLiner(size,notch,top ? {top:flap} : {bottom:flap})
}

// The inner cover and base attach to the opposite long wall. They share the
// longitudinal folds, which stop at each end's relief cut.
export function drawHeightLiner(size:Size, notch:number, flaps:HeightFlaps) {
  const [l,w,h] = size
  const depth = w-foldPanelReduction
  const d = l+w, e = d+l, end = e+w
  const left = d+foldPanelReduction/2, right = e-foldPanelReduction/2
  const diagonal = (flap:HeightFlap | undefined, lift:boolean) => flap ? flap.offset+(lift ? -1 : 2) : 0
  const wallTrim = {top:diagonal(flaps.top,false),bottom:diagonal(flaps.bottom,!!flaps.bottom?.reverse)}
  const valid = (flap:HeightFlap | undefined) => !flap || (flap.offset>=0 && flap.offset<depth &&
    (!flap.reverse || flap.offset<depth-2))
  if (((flaps.top || flaps.bottom) && (l<=4 || depth<=2)) || !valid(flaps.top) || !valid(flaps.bottom) ||
    (flaps.bottom?.reverse && (wallTrim.bottom<0 || wallTrim.bottom===0 && !flaps.levelShoulder)) ||
    wallTrim.top+wallTrim.bottom>=h) {
    throw new LinerSpaceError('当前内衬留不出完整的折片和支撑边，请调整外盒尺寸。')
  }

  const bottomExtension=flaps.doubleBottom && flaps.bottom ? Math.max(0,2*depth-flaps.bottom.offset-w) : 0
  const bodyBaseY=w+bottomExtension+5
  const layout: DielineLayout = {
    panels: [],cutOutline:[],foldLines:[],reverseFolds:[],bounds:{width:end+10,height:h+2*w+bottomExtension+10},
  }
  const arcs: Arc[] = []
  const foldPlates:FoldPlate[]=[]
  let liftWings:FoldLine[]|undefined
  const shift = ([x,y]: Point): Point => [x+5,y+bodyBaseY]
  function cut(...pts: Point[]) {
    const distinct = pts.filter(([x,y],i)=>!i || x!==pts[i-1][0] || y!==pts[i-1][1])
    const path=distinct.map(shift)
    if (path.length>1) layout.cutOutline.push(path)
    return path
  }
  function crease(a: Point, b: Point, back = false) {
    const lines = back ? layout.reverseFolds! : layout.foldLines
    const line={a:shift(a),b:shift(b)}
    lines.push(line)
    return line
  }
  function arc(center: Point, radius: number, start: number, end: number) {
    const curve={center:shift(center),radius,start,end}
    arcs.push(curve)
    return curve
  }

  cut([0,0],[0,h],[0,h+w],[l/2-notch/2,h+w])
  cut([l/2+notch/2,h+w],[l,h+w],[l,h])
  arc([l/2,h+w],notch/2,180,360)
  crease([0,h],[l,h])
  crease([l,0],[l,h])
  cut([end,0],[end,h])
  const floor = flaps.bottom || flaps.floorOnFront ? 0 : d
  crease([floor,0],[floor+l,0])
  cut([floor,0],[floor,-w],[floor+l,-w],[floor+l,0])
  for (const x of [d,e]) crease([x,wallTrim.bottom],[x,h-wallTrim.top])

  if (flaps.top) {
    const {offset,reverse} = flaps.top
    const p = (x:number,inward:number):Point => [x,h-inward]
    const tip = offset-depth
    const r = cornerRadius(l,depth)
    if (tip+r>=0) throw new LinerSpaceError('盖片过浅，开启弧口将与侧壁相交。')
    cut(p(d,wallTrim.top),p(left,offset))
    cut(p(e,wallTrim.top),p(right,offset))
    const hinge=crease(p(left,offset),p(right,offset))
    cut(p(l,0),p(d,0),p(left,0))
    cut(p(end,0),p(e,0),p(right,0))
    const leftCut=cut(p(left,offset),p(left,0),p(left,tip))
    cut(p(right,offset),p(right,0),p(right,tip+r))
    const edge=arc(p(right,tip),r,180,270)
    foldPlates.push({end:'top',hinge,tip:edge,pressBar:reverse ? {height:offset,leftCut} : undefined})
    if (reverse) {
      cut(p(left,tip),p(left,tip-offset),p(right-r,tip-offset),p(right-r,tip))
      crease(p(left,tip),p(right-r,tip),true)
    } else cut(p(left,tip),p(right-r,tip))
  } else cut([l,h],[d,h],[e,h],[end,h])

  if (flaps.bottom) {
    const {offset,reverse} = flaps.bottom
    const tip = offset-depth
    const hinge=crease([left,offset],[right,offset])
    if (reverse) {
      const west = left-offset, east = right+offset
      const outerTop=liftWingOuterTop(tip,offset)
      cut([l,0],[west,0])
      cut([end,0],[east,0])
      if (liftWingNeedsBevel([left,offset],[west,outerTop],[d,wallTrim.bottom])) cut([d,wallTrim.bottom],[left,offset])
      if (liftWingNeedsBevel([right,offset],[east,outerTop],[e,wallTrim.bottom])) cut([e,wallTrim.bottom],[right,offset])
      cut([left,offset],[west,outerTop],[west,tip],[left,tip],[left,tip-offset],
        [right,tip-offset],[right,tip],[east,tip],[east,outerTop],[right,offset])
      crease([left,offset],[left,tip],true)
      const edge=crease([left,tip],[right,tip],true)
      foldPlates.push({end:'bottom',hinge,tip:edge})
      crease([right,tip],[right,offset],true)
      liftWings=[west,east].map(x=>({a:shift([x,tip]),b:shift([x,outerTop])}))
    } else {
      cut([d,wallTrim.bottom],[left,offset])
      cut([e,wallTrim.bottom],[right,offset])
      cut([l,0],[d,0],[left,offset])
      cut([end,0],[e,0],[right,offset])
      if (flaps.doubleBottom) {
        const returnHinge=crease([left,tip],[right,tip],true)
        const edge=cut([left,offset],[left,tip],[left,tip-depth],[right,tip-depth],[right,tip],[right,offset])
        foldPlates.push({end:'bottom',hinge,tip:returnHinge},{end:'bottom',hinge:returnHinge,tip:edge})
      } else {
        const edge=cut([left,offset],[left,tip],[right,tip],[right,offset])
        foldPlates.push({end:'bottom',hinge,tip:edge})
      }
    }
  } else if (floor===0) cut([l,0],[d,0],[e,0],[end,0])
  else {
    cut([0,0],[l,0],[d,0])
    cut([e,0],[end,0])
  }

  return {layout,arcs,size,foldPlates,liftWings,wallTrim,bottleBase:flaps.bottom?.offset ?? 0,bodyBaseY,bottomExtension}
}
