import type { DielineLayout, Point } from '../geometry/types'
import type { Arc } from './plain'
import { plainLiner, type Size } from './plain'

export const defaultSemicircleDiameter = 20
export const semicircleLegLength = 10
export const semicircleEdgeMargin = 5
export const semicircleFaceOrder = ['D','C','E','B'] as const

export function fitSemicircle(diameter:number, maxRadius:number, availableHeight:number) {
  const leg = Math.min(semicircleLegLength, availableHeight/2)
  const radius = Math.min(diameter/2,maxRadius,availableHeight-leg)
  return {radius,leg}
}

interface Tab { face: string; radius: number; leg: number }

export function tabLiner(size: Size, notch: number, tabs: Tab[]) {
  const result = plainLiner(size, notch)
  for (const {face, radius, leg} of tabs) {
    const panel = result.layout.panels.find(panel => panel.id === face)!
    if (!Number.isFinite(radius) || radius <= 0 || 2*radius >= panel.w ||
        !Number.isFinite(leg) || leg <= 0 || Math.max(radius,leg) >= panel.h/2) {
      throw new Error('当前侧面留不出完整的半圆扣位。')
    }
    const x = (panel.min[0] + panel.max[0]) / 2
    // Centre the complete profile on the face, with its hinge toward F.
    const y = (panel.min[1] + panel.max[1] + leg - radius) / 2
    appendHalfRound(result.layout, result.arcs, [x,y], radius, leg)
  }
  return result
}

// Append the two connecting cuts and the hinge to the same blank as the outer contour.
export function appendHalfRound(layout: DielineLayout, arcs: Arc[], [x,y]: Point, radius: number, leg: number, feature?:Arc['feature']) {
  arcs.push({ center: [x,y], radius, start: 0, end: 180, ...(feature ? {feature} : {}) })
  layout.cutOutline.push([[x-radius,y],[x-radius,y-leg]], [[x+radius,y],[x+radius,y-leg]])
  layout.foldLines.push({a:[x-radius,y-leg],b:[x+radius,y-leg]})
}

export function halfRoundLiner(size: Size, notch: number, tabDiameter: number, tabLeg: number) {
  return tabLiner(size, notch, ['C','E'].map(face => ({face,radius:tabDiameter/2,leg:tabLeg})))
}

/** A centre-height crease and straight legs point towards the F edge. */
export function semicircleLiner(size:Size, notch:number, faces:readonly string[], diameter=defaultSemicircleDiameter) {
  const drawing = plainLiner(size,notch)
  for (const face of semicircleFaceOrder.filter(face=>faces.includes(face))) {
    const panel = drawing.layout.panels.find(panel=>panel.id===face)!
    const inset = semicircleEdgeMargin
    const {radius,leg} = fitSemicircle(diameter,panel.w/2-inset,panel.h-2*inset)
    if (radius<=0 || leg<=0) continue
    const hinge = Math.min((panel.min[1]+panel.max[1])/2,panel.max[1]-inset-radius-leg)
    appendHalfRound(drawing.layout,drawing.arcs,
      [(panel.min[0]+panel.max[0])/2,hinge+leg],radius,leg,'semicircleTab')
  }
  return drawing
}

export function actualSemicircleDiameters(arcs:readonly Arc[]) {
  return [...new Set(arcs.filter(arc=>arc.feature==='semicircleTab')
    .map(arc=>Math.round(arc.radius*2000)/1000))].sort((a,b)=>a-b)
}
