import { linerRules } from './config/linerRules'
import { calculateFit } from './fit'
import { buildLiner, fingerNotch, styles, type StyleId } from './styles/catalog'
import { automaticOptions, perforatedOption, type AutomaticOption, type LinerOption, type LinerAdjustments } from './styles/automaticLiner'
import { auditDualOpening } from './geometry/auditDualOpening'
import { auditManufacturing } from './geometry/auditManufacturing'
import { shelfLiner, type Bottle } from './styles/shelfLiner'
import { buildIfItFits } from './geometry/space'
import type { Size } from './styles/plain'
import { shortStopWarning, stopSpaceWarning } from './styles/stopReference'

export type Material = 'auto' | 'E' | 'E-special' | 'F'
export const materials = [
  { id: 'auto', label: '自动选择材料' }, { id: 'E', label: 'E 坑默认 · 3 mm' },
  { id: 'E-special', label: 'E 坑特殊 · 长宽 2.5 mm' }, { id: 'F', label: 'F 坑 · 2 mm' },
] as const

export function fitMaterial(outer: Size, bottle: Size, selected: Material, special: Size = [2.5,2.5,3]) {
  // Before rounding or deducting, check whether E would leave the ideal 2 mm.
  const material = selected === 'auto'
    ? (outer.some((v, i) => Math.round((v-bottle[i])*1e6) < 5e6) ? 'F' : 'E')
    : selected
  const deduction: Size = material === 'F' ? [2,2,2] : material === 'E-special' ? special : [3,3,3]
  const fit = calculateFit(outer,bottle,deduction)
  if (fit.clashes.length) throw new Error(`内衬的${fit.clashes.join('、')}小于瓶子尺寸，请增大外盒或更换材料。`)
  return {...fit, material, thickness: material === 'F' ? 1 : 2}
}

export type Fit = ReturnType<typeof fitMaterial>
export function designLiners(selection: 'auto' | StyleId, fit: Fit, bottle: Bottle, adjustments:LinerAdjustments={}) {
  const notch = fingerNotch(fit.liner)
  const manualLiftWarning=(selection==='lift' || selection==='perforatedLift') && fit.gap[2]<=linerRules.tallGap.liftAbove
    ? '当前高度间隙 ≤ 20 mm，常规建议下压，请打样确认' : undefined
  let options:(LinerOption & Partial<Pick<AutomaticOption,'applied'>>)[]
  if (selection === 'auto') {
    options = automaticOptions(fit,bottle,notch,adjustments)
  } else if (selection === 'dualReference') {
    const reference=perforatedOption(fit,bottle,notch,'down',adjustments.mount ?? 'D',true)
    if (!reference) throw new Error('双孔参考款的折片空间不足，请调整瓶身或瓶盖尺寸。')
    options=[reference]
  } else if (selection === 'perforatedDown' || selection === 'perforatedLift') {
    const mode=selection==='perforatedLift' || fit.gap[2]>linerRules.tallGap.liftAbove ? 'lift' : 'down'
    const perforated = perforatedOption(fit,bottle,notch,mode,adjustments.mount ?? 'D')
    if (perforated) {
      options = [selection==='perforatedLift' ? {...perforated,label:styles.perforatedLift.label} : perforated]
    } else if (selection==='perforatedLift') {
      throw new Error('当前内衬留不出完整的抬高片和瓶身孔。')
    } else {
      const shelf = buildIfItFits(() => shelfLiner(fit.liner,notch,bottle))
      options = [shelf ? {drawing:shelf,label:'孔板卡槽',nearest:true,status:linerRules.validation.perforated}
        : {...automaticOptions(fit,bottle,notch,adjustments)[0],nearest:true}]
    }
  } else {
    const known:Partial<Record<StyleId,keyof typeof linerRules.validation>> = {
      plain:'plain',extraTop:'cover',extraBase:'base',down:'down',lift:'lift',threePanel:'threePanel',shelf:'perforated',
    }
    const status = linerRules.validation[known[selection] ?? 'sideStops']
    const drawing=buildLiner(selection,fit,bottle,adjustments.semicircleDiameter,adjustments.stopInnerWidths)
    options = [{drawing,label:drawing.stopWarning===stopSpaceWarning ? `${styles[selection].label} · 基础展开` : styles[selection].label,
      nearest:!!drawing.shortened,status:drawing.rectangularStops || drawing.stopWarning ? '待确认' : status,
      warning:drawing.stopWarning}]
  }
  return options.map(option=>{
    const original=auditDualOpening(option.drawing,fit.liner,bottle)
    const expectedSemicircles=option.applied && [option.applied.length,option.applied.width]
      .reduce((total,side)=>total+(side.kind==='semicircle' ? side.count : 0),0)
    const manufacturing=auditManufacturing(option.drawing,fit,bottle,original.opening,
      adjustments.semicircleDiameter,expectedSemicircles,option.drawing.stopHeightPlan ??
      (option.nearest ? undefined : option.applied?.height ?? undefined))
    const shortened=manufacturing.stops.some(stop=>stop.height<linerRules.rectangularStop.height.preferredMinMm-1e-7)
    return {...option,id:selection,warning:manualLiftWarning ?? option.warning ?? (shortened ? shortStopWarning : undefined),
      audit:{...original,errors:[...original.errors,...manufacturing.errors],
      manufacturing:manufacturing.status,stops:manufacturing.stops,downDepth:manufacturing.downDepth,
      baseCount:manufacturing.baseCount,duplicateCount:manufacturing.duplicateCount,positionDelta:manufacturing.positionDelta}}
  })
}

export function designLiner(selection: 'auto' | StyleId, fit: Fit, bottle: Bottle) {
  return designLiners(selection,fit,bottle)[0]
}
