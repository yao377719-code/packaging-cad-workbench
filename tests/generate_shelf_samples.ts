import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { calculateFit } from '../src/fit.ts'
import { generateDielineDXF } from '../src/geometry/dxfExport.ts'
import { outerCarton } from '../src/styles/outerCarton.ts'
import type { Size } from '../src/styles/plain.ts'
import { shelfLiner, type Bottle } from '../src/styles/shelfLiner.ts'

const folder = process.argv[2] ?? 'samples/固定卡槽'
mkdirSync(folder, { recursive: true })

function save(name: string, drawing: ReturnType<typeof outerCarton>) {
  writeFileSync(join(folder, name + '.dxf'), generateDielineDXF(drawing.layout, drawing.arcs))
}
function sample(name: string, outer: Size, bottle: Bottle, deduction: number) {
  const fit = calculateFit(outer, bottle.size, [deduction, deduction, deduction])
  if (fit.clashes.length) throw new Error(fit.clashes.join(','))
  const drawing = shelfLiner(fit.liner, 20, bottle)
  save(name, drawing)
  console.log(name, drawing.support)
}
const outer: Size = [74, 74, 144]
sample('圆柱瓶-直径40-高101', outer, { size: [40, 40, 101], circular: true }, 2)
sample('圆柱瓶-直径48-高116', outer, { size: [48, 48, 116], circular: true }, 2)
sample('长方体瓶-50x35x116', outer, { size: [50, 35, 116], circular: false }, 3)
save('普通外盒-74x74x144', outerCarton([74, 74, 141]))

if (process.argv[3]) {
  const original = shelfLiner([67, 67, 116.75], 20, { size: [46, 46, 118], circular: true }, { roundClearance: -0.25 })
  writeFileSync(process.argv[3], generateDielineDXF(original.layout, original.arcs))
}
