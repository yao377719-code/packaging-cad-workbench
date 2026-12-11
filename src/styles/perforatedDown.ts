import { LinerSpaceError } from '../geometry/space'
import { adjustedDownDepth, linerRules, requestedLiftHeight } from '../config/linerRules'
import type { DielineLayout, FoldLine, Point } from '../geometry/types'
import type { Arc, Size } from './plain'
import { bottleHoleClearance, type Bottle, type LinerDrawing } from './shelfLiner'
import { foldPanelReduction, liftWingNeedsBevel, liftWingOuterTop } from './heightLiner'
import { flushOpening, openingEdgeClearance, openingHinge, type SeatedOpening } from './flushOpening'

export type MountFace = 'B' | 'D'
export type PerforatedMode = 'down' | 'lift'
export interface Perforation {
  mount: MountFace
  panelSize:Point
  base:FoldLine
  press:FoldLine
  pressDepth?: number
  supportHeight?: number
  cap?: {arcIndex?:number; pathIndex?:number; expected:number; estimated:boolean}
}

interface PerforatedOptions {
  mode?:PerforatedMode
  mount?:MountFace
  capHole?:boolean
  measured?:{side:number; rise:number; reach:number}
}

export function mirrorPerforated<T extends LinerDrawing>(drawing:T):T {
  const {layout,arcs} = drawing
  const x = ([px,py]:Point):Point => [layout.bounds.width-px,py]
  const line = ({a,b}:{a:Point;b:Point}) => ({a:x(a),b:x(b)})
  const {perforation}=drawing
  return {...drawing,
    perforation:perforation && {...perforation,base:line(perforation.base),press:line(perforation.press)},
    liftWings:drawing.liftWings?.map(line),
    seatedOpenings:drawing.seatedOpenings?.map(seat=>({...seat,hinge:line(seat.hinge)})),
    layout:{...layout,cutOutline:layout.cutOutline.map(path=>path.map(x)),
      foldLines:layout.foldLines.map(line),reverseFolds:layout.reverseFolds?.map(line)},
    arcs:arcs.map(arc=>{
      const start=(180-arc.end+720)%360
      return {...arc,center:x(arc.center),start,end:start+arc.end-arc.start}
    }),
  }
}

// Measured reference: two centred 75.5 mm panels on D, lower crease +10,
// upper crease 13 below A/F top. The three lower legs and the upper return
// belong to a single blank. Working dimensions are taken from the liner.
export function perforatedDown(size:Size, notch:number, bottle:Bottle, headGap:number, thickness:number,
  options:PerforatedOptions = {}) {
  const [length,width,height]=size
  const [bottleLength,bottleWidth,bottleHeight]=bottle.size
  const mount=options.mount ?? 'D'
  const mode=options.mode ?? 'down'
  const tall=mode==='lift' && !options.capHole && !options.measured
  const panelWidth=options.measured?.side ?? length-foldPanelReduction
  const depth=options.measured?.side ?? width-foldPanelReduction
  const wallLeft=length+width, wallRight=wallLeft+length, end=wallRight+width
  const left=wallLeft+(length-panelWidth)/2, right=left+panelWidth
  const body=[bottleLength+bottleHoleClearance,(bottle.circular?bottleLength:bottleWidth)+bottleHoleClearance] as Point
  const cap=(bottle.capDiameter ?? Math.min(bottleLength,bottleWidth)/2)+bottleHoleClearance
  const requiredCap=options.capHole ? cap : 0
  if (Math.max(body[0],requiredCap)+6>panelWidth || Math.max(body[1],requiredCap)+3>depth) {
    throw new LinerSpaceError('挖孔折片空间不足，需调整瓶子或瓶盖尺寸。')
  }
  const riseLimit=Math.min(depth-0.5,height-3)
  const riseTarget=tall ? requestedLiftHeight(headGap) : Math.min(10,bottleHeight/3)
  const standard=!tall && !options.capHole && !options.measured
  const reachTarget=tall ? bottleHeight/2 : Math.max(0,headGap-(options.measured ? thickness : 0))
  const rise=options.measured?.rise ?? Math.min(riseTarget,riseLimit)
  // Leave the lower support solid. The upper plate sits halfway up the
  // bottle resting on it and carries the sole bottle-body opening.
  const upperHole=tall ? body : options.capHole ? [cap,cap] : undefined
  const clearCorner=upperHole ? Math.hypot((panelWidth-upperHole[0])/2,
    depth-upperHole[1]-openingEdgeClearance(depth,upperHole[1]))-0.5 : Infinity
  const corner=Math.min(12,depth/3,panelWidth/3,clearCorner)
  const reachLimit=Math.min(depth-corner-0.5,height-rise-2.25)
  const oldReach=options.measured?.reach ?? (tall || standard ? reachTarget : Math.min(reachTarget,reachLimit))
  const reach=standard && headGap>=linerRules.downFrom && headGap<=linerRules.tallGap.liftAbove
    ? adjustedDownDepth(oldReach) : oldReach
  const upper=tall ? rise+bottleHeight-reach : height-reach
  const front=rise-depth, upperTip=upper+depth
  const west=left-rise, east=right+rise
  if (tall && headGap<=0 || rise<=0 || reach<0 || upper-2<=rise || standard && reach>reachLimit) {
    throw new LinerSpaceError('挖孔折片空间不足，需调整瓶子或瓶盖尺寸。')
  }

  const cutOutline:Point[][]=[]
  const foldLines:DielineLayout['foldLines']=[]
  const reverseFolds:DielineLayout['foldLines']=[]
  const arcs:Arc[]=[]
  const shift=([x,y]:Point):Point=>[x+5,y+width+5]
  function cut(...pts:Point[]) {
    const unique=pts.map(shift).filter((p,i,points)=>!i || Math.hypot(p[0]-points[i-1][0],p[1]-points[i-1][1])>1e-8)
    if (unique.length>1) cutOutline.push(unique)
  }
  function fold(a:Point,b:Point,reverse=false) {
    (reverse?reverseFolds:foldLines).push({a:shift(a),b:shift(b)})
  }
  const lidTop=height+width
  const shoulder=Math.min(height,upperTip-corner)
  const outerTop=tall ? liftWingOuterTop(front,rise) : 0
  cut([0,height],[0,-width],[length,-width],[length,0],[west,0])
  cut([west,outerTop],[west,front],[left,front],[left,front-rise],
    [right,front-rise],[right,front],[east,front],[east,outerTop])
  cut([east,0],[end,0],[end,height])
  cut([0,height],[0,lidTop],[length/2-notch/2,lidTop])
  const rimY=tall ? height : shoulder
  cut([length/2+notch/2,lidTop],[length,lidTop],[length,height],[wallLeft,rimY],[wallLeft,shoulder],[left,shoulder])
  cut([end,height],[wallRight,rimY],[wallRight,shoulder],[right,shoulder])
  arcs.push({center:shift([length/2,lidTop]),radius:notch/2,start:180,end:360})

  const junctionL:Point=[wallLeft,Math.max(0,wallLeft-west)]
  const junctionR:Point=[wallRight,Math.max(0,east-wallRight)]
  if (tall) {
    if (liftWingNeedsBevel([left,rise],[west,outerTop],junctionL)) cut(junctionL,[left,rise])
    if (liftWingNeedsBevel([right,rise],[east,outerTop],junctionR)) cut(junctionR,[right,rise])
    cut([left,rise],[west,outerTop])
    cut([right,rise],[east,outerTop])
  } else {
    if (west<wallLeft) cut([west,0],junctionL,[left,rise])
    else cut([west,0],[left,rise])
    if (east>wallRight) cut([east,0],junctionR,[right,rise])
    else cut([east,0],[right,rise])
  }
  const hingeL:Point=[wallLeft,upper-2], hingeR:Point=[wallRight,upper-2]
  cut(hingeL,[left,upper],[left,shoulder],[left,upperTip])
  cut(hingeR,[right,upper],[right,shoulder],[right,upperTip-corner])
  arcs.push({center:shift([right,upperTip]),radius:corner,start:180,end:270})
  if (reach>0) {
    cut([left,upperTip],[left,upperTip+reach],[right-corner,upperTip+reach],[right-corner,upperTip])
    fold([left,upperTip],[right-corner,upperTip],true)
  } else cut([left,upperTip],[right-corner,upperTip])

  fold([0,0],[length,0])
  fold([0,height],[length,height])
  fold([length,0],[length,height])
  fold(junctionL,hingeL)
  fold(junctionR,hingeR)
  fold([left,rise],[left,front],true)
  fold([left,front],[right,front],true)
  fold([right,front],[right,rise],true)

  const centerX=(left+right)/2
  const seatedOpenings:SeatedOpening[]=[]
  function seat(y:number,direction:1|-1,opening?:Point) {
    const hinge={a:shift([left,y]),b:shift([right,y])}
    if (!opening) {
      fold([left,y],[right,y])
      return
    }
    const shape=flushOpening(centerX,y,opening,direction,bottle.circular,depth)
    let cutEntity:SeatedOpening['cut']
    if (shape.arc) {
      cutEntity={arcIndex:arcs.length}
      arcs.push({...shape.arc,center:shift(shape.arc.center)})
    } else {
      cutEntity={pathIndex:cutOutline.length}
      cut(...shape.path!)
    }
    for (const score of openingHinge(left,right,centerX,opening[0],y,!bottle.circular && shape.clearance===0)) fold(score.a,score.b)
    seatedOpenings.push({hinge,direction,panelDepth:depth,cut:cutEntity})
    return cutEntity
  }
  seat(rise,-1,tall ? undefined : body)
  const capGeometry=seat(upper,1,tall ? body : options.capHole ? [cap,cap] : undefined)
  const base={a:shift([left,rise]),b:shift([right,rise])}
  const press={a:shift([left,upper]),b:shift([right,upper])}
  const layout:DielineLayout={
    panels:[],cutOutline,foldLines,reverseFolds,bounds:{width:end+10,height:height+2*width+10},
  }
  const drawing={
    size,layout,arcs,seatedOpenings,form:'perforated' as const,
    liftWings:tall ? [west,east].map(x=>({a:shift([x,front]),b:shift([x,outerTop])})) : undefined,
    shortened:(!tall && rise<riseTarget-1e-7) || oldReach<reachTarget-1e-7,
    perforation:{mount,panelSize:[panelWidth,depth] as Point,base,press,pressDepth:tall ? reach : undefined,supportHeight:tall ? rise : undefined,
      cap:options.capHole && capGeometry ? {...capGeometry,expected:cap,estimated:bottle.capDiameter===undefined} : undefined},
  }
  return mount==='B' ? mirrorPerforated(drawing) : drawing
}
