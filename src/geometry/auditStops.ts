import type { Fit } from '../design'
import { linerRules } from '../config/linerRules'
import { parallelClearance } from './nearParallel'
import { stopCoordinateTolerance, stopLines, stopPattern, type StopInnerWidths } from '../styles/stopReference'
import type { Bottle, LinerDrawing } from '../styles/shelfLiner'
import type { Arc } from '../styles/plain'
import type { Point } from './types'

type State = 'pass'|'fail'|'na'
type Element = {kind:'刀线'|'压线'|'反折线'; a:Point; b:Point}
type Pocket = {left:number; right:number; bottom:number; top:number}

export interface StopInventory {
  footprint:Point
  bottomClearance:number
  height:number
  lines:(Element & {role:string; deviation?:number})[]
  maxDeviation:number
  panelWidths?:StopInnerWidths
  placementNote?:string
  placement?:StopPlacement
}

interface StopPlacement {
  side:'left'|'right'
  outerFaceEdge:number
  innerFaceEdge:number
  outerStopEdge:number
  innerStopEdge:number
  seam:number
  score:number
  bodyBottom:number
  bottom:number
  top:number
}

const tolerance=0.01
const near=(a:number,b:number)=>Math.abs(a-b)<=tolerance
const distance=([x,y]:Point,[u,v]:Point)=>Math.hypot(x-u,y-v)
const deviation=(a:Element,b:Element)=>a.kind===b.kind ? Math.min(
  Math.max(distance(a.a,b.a),distance(a.b,b.b)),Math.max(distance(a.a,b.b),distance(a.b,b.a)),
) : Infinity

function closeParallel(first:Element,second:Element) {
  const dx=first.b[0]-first.a[0],dy=first.b[1]-first.a[1]
  const ex=second.b[0]-second.a[0],ey=second.b[1]-second.a[1]
  const length=Math.hypot(dx,dy)
  if (length<=tolerance || Math.hypot(ex,ey)<=tolerance ||
    Math.abs(dx*ey-dy*ex)>length*Math.hypot(ex,ey)*1e-7) return false
  const separation=Math.abs(dx*(second.a[1]-first.a[1])-dy*(second.a[0]-first.a[0]))/length
  if (separation>=0.5-1e-7) return false
  const project=(p:Point)=>((p[0]-first.a[0])*dx+(p[1]-first.a[1])*dy)/length
  const [start,end]=[project(second.a),project(second.b)].sort((a,b)=>a-b)
  return Math.min(length,end)-Math.max(0,start)>tolerance
}

// Two unrelated lines can meet at a pocket endpoint. Require a positive
// overlap on or inside the pocket to classify a line as part of the pocket.
function inPocket({a,b}:Element,{left,right,bottom,top}:Pocket) {
  let from=0,to=1
  const bounds=[[left,right],[bottom,top]]
  for (const axis of [0,1]) {
    const delta=b[axis]-a[axis]
    const [min,max]=bounds[axis]
    if (near(delta,0)) {
      if (a[axis]<min-tolerance || a[axis]>max+tolerance) return false
      continue
    }
    const ends=[(min-a[axis])/delta,(max-a[axis])/delta].sort((x,y)=>x-y)
    from=Math.max(from,ends[0])
    to=Math.min(to,ends[1])
  }
  return (to-from)*Math.hypot(b[0]-a[0],b[1]-a[1])>tolerance
}


function arcInside(arc:Arc,{left,right,bottom,top}:Pocket) {
  const [x,y]=arc.center
  const {radius}=arc
  if (x+radius<left || x-radius>right || y+radius<bottom || y-radius>top) return false
  const start=arc.start*Math.PI/180
  const end=arc.end*Math.PI/180
  const period=2*Math.PI
  const cuts=[start,end]
  function crossing(angle:number) {
    const at=start+((angle-start)%period+period)%period
    if (at>start && at<end) cuts.push(at)
  }
  for (const edge of [left,right]) {
    const angle=Math.acos((edge-x)/radius)
    crossing(angle)
    crossing(-angle)
  }
  for (const edge of [bottom,top]) {
    const angle=Math.asin((edge-y)/radius)
    crossing(angle)
    crossing(Math.PI-angle)
  }
  cuts.sort((a,b)=>a-b)
  return cuts.slice(1).some((next,i)=>{
    if (next-cuts[i]<1e-7) return false
    const theta=(next+cuts[i])/2
    const px=x+radius*Math.cos(theta),py=y+radius*Math.sin(theta)
    return px>=left && px<=right && py>=bottom && py<=top
  })
}

export function auditStops(drawing:LinerDrawing,fit:Fit,bottle:Bottle) {
  const stops=drawing.rectangularStops ?? []
  const status:{stop:State; lines:State; symmetry:State; pair:State; position:State}={
    stop:stops.length ? 'pass' : 'na',lines:stops.length ? 'pass' : 'na',symmetry:stops.length ? 'pass' : 'na',pair:'na',position:'na',
  }
  const inventory:StopInventory[]=[]
  let positionDelta:number|undefined
  const {layout}=drawing
  const bodyBottom=drawing.bodyBaseY ?? fit.liner[1]+5
  const actual:Element[]=[
    ...layout.cutOutline.flatMap(path=>path.slice(1).map((b,i)=>({kind:'刀线' as const,a:path[i],b}))),
    ...layout.foldLines.map(line=>({kind:'压线' as const,...line})),
    ...layout.reverseFolds?.map(line=>({kind:'反折线' as const,...line})) ?? [],
  ]


  const raisedHeight=drawing.liftWings ? drawing.bottleBase : undefined
  for (const {variant,innerWidths} of stops) {
    const pattern=stopPattern(fit,bodyBottom,variant,bottle,drawing.wallTrim,innerWidths,raisedHeight)
    const {left,right,bottom,top,station}=pattern
    const trim=station===1 ? undefined : drawing.wallTrim
    const seamTop=bodyBottom+fit.liner[2]-(trim?.top ?? 0)
    const {pocket,continuation}=stopLines(pattern,bodyBottom+(trim?.bottom ?? 0),seamTop)
    const bottleBottom=bodyBottom+(drawing.bottleBase ?? 0)
    const heightRule=linerRules.rectangularStop.height
    if (top<=bottom || top-bottom>heightRule.maxMm+1e-7 || bottom-bodyBottom<heightRule.bottomClearanceMm-1e-7 ||
        bottom>=bottleBottom+bottle.size[2] || top<=bottleBottom ||
        top+parallelClearance>seamTop+1e-7) status.stop='fail'

    const item:StopInventory={footprint:[right-left,top-bottom],bottomClearance:bottom-bodyBottom,
      height:top-bottom,lines:[],maxDeviation:0}
    inventory.push(item)
    const claimed=new Set<number>()
    for (const expected of [...pocket,...continuation]) {
      const matches=actual.flatMap((line,i)=>{
        const error=deviation(expected,line)
        return error<=stopCoordinateTolerance+1e-7 ? [{line,i,error}] : []
      })
      if (matches.length!==1 || matches.some(({i})=>claimed.has(i))) status.lines='fail'
      if (!matches.length) continue
      for (const [index,{line,i,error}] of matches.entries()) {
        item.lines.push({...line,role:index===0?expected.role:'重复'+expected.role,deviation:error})
        item.maxDeviation=Math.max(item.maxDeviation,error)
        claimed.add(i)
      }
    }
    const bounds={left,right,bottom,top}
    for (const [i,line] of actual.entries()) {
      if (claimed.has(i) || (!inPocket(line,bounds) && !pocket.some(edge=>closeParallel(line,edge)))) continue
      // A wider pocket can cross an existing wall crease. Keep the crease in the
      // drawing and out of the pocket line inventory.
      if (line.kind==='压线' && layout.foldLines.some(fold=>fold.a===line.a && fold.b===line.b &&
          !stops.some(stop=>stop.replacementFolds.includes(fold))) &&
          [pattern.wallLeft,pattern.wallRight].some(x=>near(line.a[0],x) && near(line.b[0],x))) continue
      item.lines.push({role:'额外线',...line})
      status.lines='fail'
    }
    for (const arc of drawing.arcs.filter(arc=>arcInside(arc,bounds))) {
      const end=(degrees:number):Point=>[
        arc.center[0]+arc.radius*Math.cos(degrees*Math.PI/180),
        arc.center[1]+arc.radius*Math.sin(degrees*Math.PI/180),
      ]
      item.lines.push({kind:'刀线',role:'额外圆弧',a:end(arc.start),b:end(arc.end)})
      status.lines='fail'
    }
    if (item.lines.length!==pocket.length+continuation.length ||
        item.lines.some((line,i)=>item.lines.slice(0,i).some(other=>closeParallel(line,other)))) status.lines='fail'
    const line=(role:string)=>item.lines.find(element=>element.role===role)
    const lower=line('下刀线'),upper=line('上刀线'),leftEdge=line('左边压线'),rightEdge=line('右边压线')
    const divided=variant==='single' || variant==='mixed'
    const middle=line('扣位中间压线') ?? line('贯通盒面压线')
    const lowerSeam=divided ? middle : line('盒面压线下段')
    const upperSeam=divided ? middle : line('盒面压线上段')
    if (pattern.outerScore!==undefined) {
      const scoreLine=middle ?? line('外侧内压线')
      const lowerWall=line('盒面压线下段'),upperWall=line('盒面压线上段')
      const symmetric=(cut:Element,scoreX:number,wallX:number)=>Math.abs(scoreX-(cut.a[0]+cut.b[0]-wallX))<0.001
      if (!lower || !upper || !scoreLine || !lowerWall || !upperWall ||
          !symmetric(lower,scoreLine.a[0],lowerWall.b[0]) || !symmetric(upper,scoreLine.b[0],upperWall.a[0])) status.symmetry='fail'
    }
    if (lower && upper && lowerSeam && upperSeam) {
      const seamAt=(element:Element,y:number)=>{
        const {a,b}=element
        return a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1])
      }
      const sections=[lower,upper].map(({a,b},index)=>{
        const seam=seamAt(index===0 ? lowerSeam : upperSeam,(a[1]+b[1])/2)
        return [seam-Math.min(a[0],b[0]),Math.max(a[0],b[0])-seam]
      })
      if (divided) item.panelWidths={left:sections[0][0],right:sections[0][1]}
      if (variant==='single' && pattern.outerScore!==undefined && fit.material==='F') {
        item.placementNote=linerRules.rectangularStop.singleWidth.fDirectionSource
      }
      const score=pattern.outerScore ?? pattern.split
      if (!near(lower.a[1],lower.b[1]) || !near(upper.a[1],upper.b[1]) ||
          !sections[0].every((value,i)=>value>0 && near(value,sections[1][i])) ||
          (divided && (!near(sections[0][0],score-left) || !near(sections[0][1],right-score)))) status.symmetry='fail'
      if (!near(upper.a[1]-lower.a[1],top-bottom) || upper.a[1]<=lower.a[1] ||
          upper.a[1]-lower.a[1]>heightRule.maxMm+1e-7 || lower.a[1]-bodyBottom<heightRule.bottomClearanceMm-1e-7 ||
          bodyBottom+fit.liner[2]-upper.a[1]<heightRule.topClearanceMm-1e-7) status.stop='fail'
    } else status.symmetry='fail'
    if (!divided) {
      const score=line('外侧内压线'),lowerSeam=line('盒面压线下段'),upperSeam=line('盒面压线上段')
      if (lower && upper && leftEdge && rightEdge && score && lowerSeam && upperSeam) {
        const leftSide=variant==='left'
        const x=({a,b}:Element)=>(a[0]+b[0])/2
        const y=({a,b}:Element)=>(a[1]+b[1])/2
        item.placement={side:variant,bodyBottom,bottom:y(lower),top:y(upper),score:x(score),
          seam:(x(lowerSeam)+x(upperSeam))/2,
          outerFaceEdge:leftSide ? pattern.wallLeft : pattern.wallRight,
          innerFaceEdge:leftSide ? pattern.wallRight : pattern.wallLeft,
          outerStopEdge:x(leftSide ? leftEdge : rightEdge),innerStopEdge:x(leftSide ? rightEdge : leftEdge)}
      }
    }
  }
  if (stops.length>1 && stops.some(stop=>stop.variant!=='single')) {
    const variants=stops.map(stop=>stop.variant)
    const left=inventory.find(stop=>stop.placement?.side==='left')?.placement
    const right=inventory.find(stop=>stop.placement?.side==='right')?.placement
    status.pair=variants.length===2 && left && right && near(left.bottom,right.bottom) && near(left.top,right.top)
      ? status.lines : 'fail'
    if (left && right) {
      positionDelta=Math.abs(Math.abs(left.innerStopEdge-left.seam)-Math.abs(right.innerStopEdge-right.seam))
    }
    status.position=positionDelta!==undefined && positionDelta<=linerRules.rectangularStop.doublePositionToleranceMm+1e-7 ? 'pass' : 'fail'
  }
  return {status,inventory,positionDelta}
}
