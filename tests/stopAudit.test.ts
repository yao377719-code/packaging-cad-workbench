import assert from 'node:assert/strict'
import test from 'node:test'
import { designLiner, designLiners, fitMaterial } from '../src/design.ts'
import { auditStops } from '../src/geometry/auditStops.ts'
import type { Size } from '../src/styles/plain.ts'
import { stopVerticalRange } from '../src/styles/stopReference.ts'

const size:Size=[42,42,99]
const bottle={size,circular:false}
const fit=fitMaterial([65.5,63.5,109],size,'E')
const fixture=(style:'oneTab'|'adjacent'='oneTab')=>designLiner(style,fit,bottle).drawing

test('实样大扣位保留完整贯通压线，双扣中线跟随各自内侧宽度',()=>{
  const large=auditStops(fixture(),fit,bottle)
  assert.deepEqual(large.status,{stop:'pass',lines:'pass',symmetry:'pass',pair:'na',position:'na'})
  const [stop]=large.inventory
  assert.equal(stop.height,45)
  assert.equal(stop.bottomClearance,15)
  assert.deepEqual(stop.footprint,[88,45])
  assert.deepEqual(stop.lines[4],{kind:'压线',role:'贯通盒面压线',a:[128,65.5],b:[128,162.5],deviation:0})

  const pair=auditStops(fixture('adjacent'),fit,bottle)
  assert.deepEqual(pair.status,{stop:'pass',lines:'pass',symmetry:'pass',pair:'pass',position:'pass'})
  assert.equal(pair.positionDelta,2)
  assert.deepEqual(pair.inventory.map(({footprint,lines})=>[footprint,lines[4].a[0],lines[5].b[1],lines[6].a[1]]),
    [[[56.5,45],44,80.5,125.5],[[58.5,45],212,80.5,125.5]])
})

test('实样对账使用 0.2 mm 端点公差，并拒绝额外线或错误线层',()=>{
  for (const [offset,status] of [[0.19,'pass'],[0.2,'pass'],[0.21,'fail']] as const) {
    const drawing=fixture('adjacent')
    const edge=drawing.rectangularStops![0].replacementFolds[2]
    edge.a[0]+=offset
    edge.b[0]+=offset
    assert.equal(auditStops(drawing,fit,bottle).status.lines,status)
  }
  const drawing=fixture()
  const {a:[x,y0],b:[,y1]}=drawing.rectangularStops![0].replacementFolds[1]
  drawing.layout.foldLines.push({a:[x-13,y0],b:[x-13,y1]})
  assert.equal(auditStops(drawing,fit,bottle).status.lines,'fail')
  drawing.layout.foldLines.pop()
  drawing.arcs.push({center:[x-6,y0+12],radius:3,start:0,end:180})
  assert.equal(auditStops(drawing,fit,bottle).status.lines,'fail')
})

test('扣位默认高 60 mm，矮盒顶部留白，按可用高度缩小',()=>{
  assert.deepEqual([55.49,55.5,65.5,70,90,137].map(h=>Number(stopVerticalRange(h).height.toFixed(2))),[25.49,25.5,35.5,40,60,60])
  assert.deepEqual(stopVerticalRange(43),{bottom:15,available:13,height:13})
  assert.equal(stopVerticalRange(80,{bottom:0,top:20}).height,30)
})

test('矮盒扣位缩到 25.5 mm 并保留出口，完全没有位置时提示基础展开',()=>{
  const size:Size=[47,47,55]
  const bottle={size,circular:true}
  for (const style of ['oneTab','adjacent','auto'] as const) {
    const enough=designLiners(style,fitMaterial([75,60,58.5],size,'E'),bottle)
    const lock=enough.find(plan=>plan.audit.stops.length)!
    assert.deepEqual(lock.audit.errors,[])
    assert.equal(lock.audit.stops[0].height,25.5)
    assert.equal(lock.audit.stops[0].bottomClearance,15)
    assert.match(lock.warning!,/已按可用空间缩小/)
    assert.ok(designLiners(style,fitMaterial([75,60,58.49],size,'E'),bottle).length)
    const tiny:Size=[25,25,18]
    const fallback=designLiners(style,fitMaterial([54,50,28],tiny,'E'),{size:tiny,circular:true})
    assert.ok(fallback[0].drawing.layout.cutOutline.length)
    assert.ok(fallback.every(option=>option.audit.stops.length===0))
    if (style!=='auto') assert.match(fallback[0].warning!,/基础展开/)
  }
})

test('双扣可以分别手调，差 2 mm 通过，超过 2 mm 仅提示，检出单扣上下不对称',()=>{
  const make=(right:number)=>designLiners('adjacent',fit,bottle,{stopInnerWidths:{left:17,right}})[0]
  assert.deepEqual(make(19).audit.stops.map(stop=>stop.footprint),[[57,45],[59,45]])
  assert.equal(make(19).audit.manufacturing.position,'pass')
  assert.equal(make(19.01).audit.manufacturing.position,'fail')
  assert.deepEqual(make(19.01).audit.errors,[])
  assert.equal(make(19.01).audit.positionDelta?.toFixed(2),'2.01')
  assert.deepEqual(designLiners('adjacent',fit,bottle,{stopInnerWidths:{left:17}})[0].audit.stops.map(stop=>stop.footprint),
    [[57,45],[58.5,45]])
  const drawing=make(19).drawing
  const top=drawing.layout.cutOutline.find(path=>path[0][1]===125.5 && path[1][1]===125.5)!
  top[1][0]+=0.1
  assert.equal(auditStops(drawing,fit,bottle).status.symmetry,'fail')
})
