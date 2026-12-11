import { mkdirSync, writeFileSync } from 'node:fs'
import { plainLiner } from '../src/styles/plain.ts'
import { halfRoundLiner } from '../src/styles/halfRound.ts'
import { outerCarton } from '../src/styles/outerCarton.ts'
import { generateDielineDXF } from '../src/geometry/dxfExport.ts'

const samples = [
  ['普通款-参考尺寸', plainLiner([97, 77, 147], 20)],
  ['普通款加半圆-参考尺寸', halfRoundLiner([97, 77, 147], 20, 18, 9)],
  ['普通款-改尺寸', plainLiner([100, 62, 152], 20)],
  ['异端插舌外盒-参考尺寸', outerCarton([62, 42, 118])],
] as const
const output = new URL('../samples/', import.meta.url)
mkdirSync(output, { recursive: true })
for (const [name, { layout, arcs }] of samples) {
  const path = new URL(name + '-测试图纸.dxf', output)
  writeFileSync(path, generateDielineDXF(layout, arcs))
}
