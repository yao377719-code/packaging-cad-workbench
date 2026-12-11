import type { Fit } from '../design'
import { linerRules } from '../config/linerRules'
import { selectLinerRules } from '../config/selectLinerRules'
import { plainLiner, type Size } from './plain'
import { addMixedStop, addRectangularStop } from './rectangularStop'
import { stopSpaceWarning, type StopInnerWidths, type StopVariant } from './stopReference'
import { buildIfItFits } from '../geometry/space'
import { semicircleLiner } from './halfRound'
import { drawHeightLiner, heightLiner, plannedHeightLiner, type HeightStyle } from './heightLiner'
import { threePanelLiner } from './threePanel'
import { perforatedDown } from './perforatedDown'
import { shelfLiner, type Bottle, type LinerDrawing } from './shelfLiner'

interface Style {
  id: string
  label: string
  build: (size: Size, notch: number, bottle: Bottle, fit: Fit, diameter?:number, innerWidths?:Partial<StopInnerWidths>) => LinerDrawing
}

function height(id: HeightStyle, label: string): Style {
  return {id, label, build: (size, notch, _, fit) => heightLiner(size, notch, id, fit.gap[2], fit.thickness)}
}

function largeStop(size:Size,notch:number,bottle:Bottle,fit:Fit):LinerDrawing {
  const gap=fit.gap[2]
  // The cover uses the existing inset when the height rule calls for top compensation.
  const cover=gap>=linerRules.downFrom && gap<=linerRules.tallGap.liftAbove
    ? buildIfItFits(()=>drawHeightLiner(size,notch,{top:{offset:gap,reverse:false}})) : undefined
  const drawing:LinerDrawing=cover ?? plainLiner(size,notch)
  if (!addRectangularStop(drawing,fit,bottle)) return {...drawing,shortened:true,stopWarning:stopSpaceWarning}
  return drawing
}

function mixedStop(size:Size,notch:number,bottle:Bottle,fit:Fit):LinerDrawing {
  const drawing:LinerDrawing=plainLiner(size,notch)
  if (!addMixedStop(drawing,fit,bottle)) return {...drawing,shortened:true,stopWarning:stopSpaceWarning}
  return drawing
}

function tabs(id: string, label: string, variants: StopVariant[]): Style {
  return {id,label,build:(size,notch,bottle,fit,_,innerWidths)=>{
    const gap=fit.gap[2]
    const kind=selectLinerRules(fit.gap,bottle.circular).height.plans[0]
    const base=()=>buildIfItFits(()=>plannedHeightLiner(size,notch,kind,gap,fit.thickness))
    const vertical=base()
    const fallback=():LinerDrawing=>({...(base() ?? plainLiner(size,notch)),shortened:true,stopWarning:stopSpaceWarning})
    if (!vertical && kind!=='plain') return fallback()
    const drawing:LinerDrawing=vertical ?? plainLiner(size,notch)
    drawing.stopHeightPlan=kind
    if (!variants.every(variant=>addRectangularStop(drawing,fit,bottle,variant,0,innerWidths))) return fallback()
    return drawing
  }}
}

export const styles = {
  plain: { label: '普通款', build: plainLiner },
  half: {label:'普通款＋半圆', build:(size:Size, notch:number, _bottle:Bottle, _fit:Fit, diameter?:number) =>
    semicircleLiner(size,notch,['C','E'],diameter)},
  oneTab: {label:'大扣位',build:largeStop},
  widthTab: {label:'大扣位',build:largeStop},
  oneTabHalf: {label:'单扣位＋半圆',build:mixedStop},
  adjacent: tabs('adjacent','双扣',['left','right']),
  extraBase: height('extraBase','普通型加底部'),
  extraTop: height('extraTop','普通型加盖子'),
  down: height('down','普通型反折下压'),
  lift: height('lift','普通型反折抬高'),
  threePanel: { label: '三面折', build: (size:Size,notch:number,bottle:Bottle,fit:Fit)=>
    threePanelLiner(size,notch,bottle,fit.thickness,
      fit.gap[2]>=linerRules.downFrom && fit.gap[2]<=linerRules.tallGap.liftAbove ? fit.gap[2] : undefined) },
  shelf: { label: '孔板卡槽', build: (size: Size, notch: number, bottle: Bottle) => shelfLiner(size, notch, bottle) },
  dualReference: {label:'下压＋抬高 · 双孔参考款',build:(size:Size,notch:number,bottle:Bottle,fit:Fit)=>
    perforatedDown(size,notch,bottle,fit.gap[2],fit.thickness,{capHole:true})},
  perforatedDown: { label: '挖孔＋反折下压', build: (size: Size, notch: number, bottle: Bottle, fit: Fit) =>
    perforatedDown(size, notch, bottle, fit.gap[2], fit.thickness) },
  perforatedLift: {label:'挖孔＋反折抬高',build:(size:Size,notch:number,bottle:Bottle,fit:Fit)=>
    perforatedDown(size,notch,bottle,fit.gap[2],fit.thickness,{mode:'lift'})},
} satisfies Record<string, Omit<Style, 'id'> & {id?: string}>

export type StyleId = keyof typeof styles
export const visibleStyles: readonly StyleId[] = [
  'plain','extraTop','extraBase','down','lift','threePanel','perforatedDown','perforatedLift','dualReference','oneTab','oneTabHalf','adjacent',
]
export function fingerNotch([length, width]: Size) {
  return Math.min(length >= 50 ? 20 : 15, length * 0.55, width * 1.2)
}

export function buildLiner(id: StyleId, fit: Fit, bottle: Bottle, diameter?:number, innerWidths?:Partial<StopInnerWidths>): LinerDrawing {
  const style:Pick<Style,'build'>=styles[id]
  return style.build(fit.liner, fingerNotch(fit.liner), bottle, fit, diameter, innerWidths)
}
