import assert from 'node:assert/strict'
import test from 'node:test'
import { designLiner, fitMaterial } from '../src/design.ts'
import { heightLiner } from '../src/styles/heightLiner.ts'
import type { Size } from '../src/styles/plain.ts'

test('扣减一次，自动坑型正确处理临界、小数、尺寸冲突和特殊高度', () => {
  const outer: Size = [100,80,150]
  assert.equal(fitMaterial(outer,[95,75,145],'auto').material,'E')
  assert.equal(fitMaterial(outer,[95.01,75,145],'auto').material,'F')
  assert.deepEqual(fitMaterial(outer,[95,75,145],'E-special').liner,[97.5,77.5,147])
  assert.deepEqual(fitMaterial(outer,[95,75,145],'E-special',[2.4,2.6,3.4]).liner,[97.6,77.4,146.6])
  assert.throws(()=>fitMaterial(outer,[99,75,145],'auto'),/小于/)
  assert.throws(()=>fitMaterial(outer,[NaN,75,145],'auto'),/有效/)
})
test('同一张刀线可以组合按轴限位和高度折片', () => {
  const outer:Size = [100,90,150]
  const size:Size = [82,81,143]
  const result = designLiner('auto',fitMaterial(outer,size,'E'),{size,circular:false})
  assert.equal(result.label,'大扣位＋加两个底')
  assert.equal(result.drawing.rectangularStops?.[0].variant,'single')
  assert.deepEqual(result.audit.stops[0].panelWidths,{left:84,right:83})
  assert.equal(result.audit.stops[0].height,45)
  assert.equal(result.drawing.layout.reverseFolds?.length,1)
  assert.equal(result.audit.baseCount,2)
  assert.deepEqual(result.audit.errors,[])
})

test('反折长度随瓶高和坑型变化，压线不穿出刀线', () => {
  for (const thickness of [1,2]) for (const gap of [5,8,9.25,12,20]) {
    const lifted = heightLiner([93.5,40,158],20,'lift',21,thickness)
    const [left,front,right] = lifted.layout.reverseFolds!
    const hinge = lifted.layout.foldLines.at(-1)!
    assert.deepEqual([left.a,right.b],[hinge.a,hinge.b])
    assert.deepEqual([left.b,right.a],[front.a,front.b])
    assert.equal(hinge.a[1] - 45,21)
    assert.equal(left.a[1]-left.b[1],38)
    const down = heightLiner([87.5,87.5,146.5],20,'down',gap,thickness)
    const lip = down.layout.reverseFolds![0]
    assert.ok(down.layout.cutOutline.some(path=>path.some(([x,y])=>x===lip.a[0] && y===lip.a[1]+gap-1)))
    assert.equal(down.arcs.length,2)
  }
  const limited=heightLiner([50,20,130],15,'lift',35,2)
  assert.equal(limited.bottleBase,15.5)
  assert.ok(limited.shortened)
  assert.throws(()=>heightLiner([50,4,130],15,'lift',35,2),/空间|支撑边/)
})


test('双扣按实样保留两个不同跨度并对接盒身压线',()=>{
  const outer:Size=[65.5,63.5,109]
  const bottle:Size=[42,42,99]
  const fit=fitMaterial(outer,bottle,'E')
  const result=designLiner('adjacent',fit,{size:bottle,circular:false})
  assert.deepEqual(result.drawing.rectangularStops?.map(stop=>stop.size),[[56.5,45],[58.5,45]])
  assert.deepEqual(result.audit.errors,[])
  assert.deepEqual(result.audit.stops.map(stop=>stop.lines.length),[7,7])
})
