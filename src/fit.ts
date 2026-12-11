import type { Size } from './styles/plain'

export const axes = ['长', '宽', '高']

export function calculateFit(outer: Size, bottle: Size, deduction: Size) {
  for (const [values, label, min] of [
    [outer, '外盒尺寸', 0.01], [bottle, '瓶子尺寸', 0.01], [deduction, '尺寸扣减', 0],
  ] as const) {
    if (values.some(value => !Number.isFinite(value) || value < min || value > 5000)) {
      throw new Error(`请填写有效的${label}（${min}–5000 mm）。`)
    }
  }
  const round = (n: number) => Math.round(n * 1e6) / 1e6
  const liner = outer.map((value, i) => round(value - deduction[i])) as Size
  if (liner.some(value => value <= 0)) throw new Error('扣减后内衬尺寸须大于 0。')
  const gap = liner.map((value, i) => round(value - bottle[i])) as Size
  return { liner, gap, clashes: axes.filter((_, i) => gap[i] < 0) }
}
