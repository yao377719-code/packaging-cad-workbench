import assert from 'node:assert/strict'
import test from 'node:test'
import { designLiners, fitMaterial } from '../src/design.ts'
import { generateDielineDXF } from '../src/geometry/dxfExport.ts'
import { randomCases, specifiedCases } from './automaticCases.ts'

test('六组指定和 50 组固定种子尺寸均生成可下载实体', () => {
  for (const {id, outer, bottle, circular, material} of [...specifiedCases,...randomCases()]) {
    const fit = fitMaterial(outer,bottle,material)
    if (id.startsWith('随机')) assert.ok(fit.gap.every(gap=>gap>=1 && gap<=30), id)
    const plans=designLiners('auto',fit,{size:bottle,circular})
    assert.ok(plans.length>=2 && plans.length<=3,id)
    for (const plan of plans) assert.ok(plan.audit.errors.every(error=>error==='扣位高度、底距与可用范围检查未通过'),id+' '+plan.label)
    const result = plans[0]
    const {layout,arcs} = result.drawing
    assert.ok(layout.cutOutline.length && layout.foldLines.length,id)
    const lines = [...layout.foldLines, ...layout.reverseFolds ?? [],
      ...layout.cutOutline.flatMap(path=>path.slice(1).map((b,i)=>({a:path[i],b})))]
    for (const {a,b} of lines) {
      assert.notDeepEqual(a,b,id)
      for (const [x,y] of [a,b]) assert.ok(Number.isFinite(x+y) &&
        x >= 0 && x <= layout.bounds.width && y >= 0 && y <= layout.bounds.height,id)
    }
    const dxf = generateDielineDXF(layout,arcs)
    assert.match(dxf,/\nLINE\n/,id)
    assert.match(dxf,/\nEOF\s*$/,id)
  }
})

test('手动和自动挖孔的 Ø60 都生成 60.5 mm，且共用实体', () => {
  for (const circular of [false,true]) {
    const outer:[number,number,number] = [100,100,150]
    const size:[number,number,number] = [60,60,134]
    const fit = fitMaterial(outer,size,'auto')
    const auto = designLiners('auto',fit,{size,circular})[0]
    const manual = designLiners('perforatedDown',fit,{size,circular})[0]
    assert.equal(manual.label,'挖孔＋下压条')
    assert.deepEqual(manual.drawing,auto.drawing)
    assert.deepEqual(manual.audit.opening?.map(n=>Number(n.toFixed(5))),[60.5,60.5])
  }
})
