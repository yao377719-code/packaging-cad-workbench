import { linerRules } from '../config/linerRules'
import type { FoldLine, Point } from '../geometry/types'
import type { Arc } from './plain'

export interface SeatedOpening {
  hinge:FoldLine
  direction:1|-1
  panelDepth:number
  cut:{arcIndex?:number;pathIndex?:number}
}

export function openingEdgeClearance(panelDepth:number,holeDepth:number) {
  const half=(panelDepth-holeDepth)/2
  return half+1e-7>=linerRules.placement.holeCenterMinSideClearanceMm.value ? half : 0
}

export function flushOpening(x:number,hinge:number,[width,depth]:Point,direction:1|-1,circular:boolean,panelDepth:number) {
  const clearance=openingEdgeClearance(panelDepth,depth)
  const y=hinge+direction*clearance
  const left=x-width/2,right=x+width/2
  const edge=y+direction*depth
  if (circular) {
    const arc:Arc={center:[x,y+direction*depth/2],radius:width/2,start:0,end:360}
    return {arc,clearance}
  }
  const path:Point[]=[[left,y],[right,y],[right,edge],[left,edge],[left,y]]
  return {path,clearance}
}

export function openingHinge(left:number,right:number,x:number,width:number,y:number,split:boolean):FoldLine[] {
  if (!split) return [{a:[left,y],b:[right,y]}]
  // The edge of the rectangular hole supplies this interval of the hinge.
  // Score either side, so a steel rule is never placed over a cut.
  return [{a:[left,y],b:[x-width/2,y]},{a:[x+width/2,y],b:[right,y]}]
}
