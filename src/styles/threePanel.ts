import type { DielineLayout, FoldLine, Point } from '../geometry/types'
import { LinerSpaceError } from '../geometry/space'
import type { Arc, Size } from './plain'
import type { Bottle } from './shelfLiner'
import { adjustedDownDepth } from '../config/linerRules'

export function threePanelBaseDepth(width: number) {
  return width + Math.min(16.5,width*0.3)
}

// The supplied blank has an A/F wall, an inner cover and a stepped lower
// assembly. Each hexagonal relief stays centred at its lower wall seam.
export function threePanelLiner([length,width,height]: Size, notch: number, bottle?:Bottle, thickness=2, pressDepth?:number) {
  const b = length
  const c = b+width
  const d = c+length
  const end = d+width
  const base = threePanelBaseDepth(width)
  const top = base+height
  const lid = top+width
  const sideSlack = bottle ? Math.max(0,width-bottle.size[1]) : undefined
  const returnDepth = Math.min(13,width*0.24,sideSlack===undefined ? Infinity : Math.max(3,sideSlack/2+thickness))
  const deck = (base-2*returnDepth)/2
  const upperFold = base-returnDepth
  const deckFold = upperFold-deck
  const footFold = deckFold-returnDepth
  const taper = Math.min(7.5,length/5,width/5,returnDepth*0.8)
  const leftFoot = b+Math.min(6,width*0.16)
  const rightFoot = end-Math.min(4,width*0.12)
  const inset = 1
  if (length<=4 || width<=4) throw new LinerSpaceError('三面折留不出每边 1 mm 的折片刀线。')
  const coverDepth = width-2*inset
  const drop = pressDepth===undefined ? undefined : adjustedDownDepth(pressDepth)
  const coverOffset = drop ?? Math.min(height*0.22,coverDepth*0.24,
    bottle ? Math.max(0,height-bottle.size[2]-thickness) : 6.75)
  const coverHinge = top-coverOffset
  const relief = Math.min(2,height*0.2,coverDepth/8)
  const coverTip = coverHinge+coverDepth
  const coverRadius = Math.min(15,coverDepth/3,(length-2*inset)/3)
  if (pressDepth!==undefined && (coverOffset+coverRadius>=coverDepth || coverHinge-relief<=base)) {
    throw new LinerSpaceError('三面折的下压条超出当前内衬可折范围。')
  }
  const cutOutline: Point[][] = []
  const foldLines: FoldLine[] = []
  const reverseFolds: FoldLine[] = []
  const arcs: Arc[] = []
  const shift = ([x,y]: Point): Point => [x+5,y+5]
  function cut(...points:Point[]) {
    const path=points.map(shift).filter((p,i,shifted)=>!i || Math.hypot(p[0]-shifted[i-1][0],p[1]-shifted[i-1][1])>1e-8)
    if (path.length>1) cutOutline.push(path)
  }
  function fold(a:Point,b:Point,reverse=false) {
    (reverse ? reverseFolds : foldLines).push({a:shift(a),b:shift(b)})
  }

  cut([0,base],[0,top],[0,lid],[b/2-notch/2,lid])
  cut([b/2+notch/2,lid],[b,lid],[b,top],[c+inset,top])
  arcs.push({center:shift([b/2,lid]),radius:notch/2,start:180,end:360})
  fold([0,base],[b,base])
  fold([0,top],[b,top])
  cut([0,base],[0,base-width],[b,base-width],[b,base],[leftFoot,base])
  fold([b,base],[b,top])
  fold([c,base],[c,coverHinge-relief])
  fold([d,base],[d,coverHinge-relief])
  cut([d-inset,top],[end,top],[end,base],[rightFoot,base])
  const coverLeft=c+inset
  const coverLipRight=d-inset-coverRadius
  cut([c,coverHinge-relief],[coverLeft,coverHinge],[coverLeft,top],[coverLeft,coverTip])
  cut([d,coverHinge-relief],[d-inset,coverHinge],[d-inset,top],[d-inset,coverTip-coverRadius])
  fold([coverLeft,coverHinge],[d-inset,coverHinge])
  arcs.push({center:shift([d-inset,coverTip]),radius:coverRadius,start:180,end:270})
  if (drop) {
    cut([coverLeft,coverTip],[coverLeft,coverTip+drop],[coverLipRight,coverTip+drop],[coverLipRight,coverTip])
    fold([coverLeft,coverTip],[coverLipRight,coverTip],true)
  } else cut([coverLeft,coverTip],[coverLipRight,coverTip])

  cut([leftFoot,base],[leftFoot,0],[c,0],[d,0],[rightFoot,0],[rightFoot,base])
  fold([leftFoot,base],[c,base])
  fold([c,base],[d,base])
  fold([d,base],[rightFoot,base])
  for (const [outer,seam,direction] of [[leftFoot,c,1],[rightFoot,d,-1]]) {
    const outside = seam-direction*taper
    const inside = seam+direction*taper
    cut([seam,base],[inside,base-taper],[inside,deckFold],[seam,footFold],
      [outside,footFold+taper],[outside,base-taper],[seam,base])
    fold([outer,upperFold],[outside,upperFold],true)
    fold([outer,deckFold],[outside,deckFold])
    fold([outer,footFold],[seam,footFold],true)
    fold([seam,0],[seam,footFold],true)
  }
  fold([c+taper,base-taper],[d-taper,base-taper])
  fold([c+taper,deckFold],[d-taper,deckFold])
  // Stop the transverse score at both slot edges. In the reference its left end overruns the slot.
  const bridgeInset = taper*(returnDepth-taper)/returnDepth
  fold([c+bridgeInset,deckFold-taper],[d-bridgeInset,deckFold-taper],true)
  const layout: DielineLayout = {
    panels:[],cutOutline,foldLines,reverseFolds,bounds:{width:end+10,height:lid+10},
  }
  return {size:[length,width,height] as Size, layout, arcs, form:'threePanel' as const}
}
